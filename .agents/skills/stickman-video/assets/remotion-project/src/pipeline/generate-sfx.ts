import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const SFX_SAMPLE_RATE = 44100;
const SFX_VERSION = 16;

/**
 * Write a standard 16-bit mono PCM WAV buffer from float samples in [-1, 1].
 */
export function encodeMonoWav(samples: Float32Array, sampleRate = SFX_SAMPLE_RATE): Buffer {
  const numBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + numBytes);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + numBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(numBytes, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function adsr(t: number, dur: number, a: number, d: number, s: number, r: number): number {
  if (t < 0 || t >= dur) return 0;
  const relStart = Math.max(a + d, dur - r);
  let val = s;
  if (t < a) {
    val = t / Math.max(0.0001, a);
  } else if (t < a + d) {
    const dp = (t - a) / Math.max(0.0001, d);
    val = 1 - (1 - s) * dp;
  } else if (t >= relStart) {
    const rp = (t - relStart) / Math.max(0.0001, dur - relStart);
    val = s * Math.max(0, 1 - rp);
  }
  // Micro de-click fade at ends
  const endFade = Math.min(1, t / 0.003, (dur - t) / 0.004);
  return Math.max(0, val * endFade);
}

function synthPhase(
  durationSec: number,
  step: (ctx: { t: number; p: number; dt: number; rand: () => number }) => number,
  seed = 101,
): Float32Array {
  const total = Math.floor(durationSec * SFX_SAMPLE_RATE);
  const out = new Float32Array(total);
  const dt = 1 / SFX_SAMPLE_RATE;
  const rand = createPrng(seed);
  for (let i = 0; i < total; i++) {
    const t = i * dt;
    const raw = step({ t, p: i / total, dt, rand });
    out[i] = Math.tanh(raw);
  }
  return out;
}

/**
 * Multi-tap acoustic room reverb with high-frequency air damping.
 * Transforms dry oscillators into spatial, natural room foley.
 */
function addRoomReverb(dry: Float32Array, wet = 0.32, damp = 0.42, tailPadSec = 0.35): Float32Array {
  const padSamples = Math.floor(tailPadSec * SFX_SAMPLE_RATE);
  const out = new Float32Array(dry.length + padSamples);
  const taps = [
    { delayMs: 11.3, gain: 0.42 },
    { delayMs: 19.7, gain: 0.34 },
    { delayMs: 31.1, gain: 0.27 },
    { delayMs: 47.9, gain: 0.20 },
    { delayMs: 67.3, gain: 0.14 },
    { delayMs: 91.7, gain: 0.09 },
  ];
  const tapBuf = new Float32Array(out.length);
  for (let i = 0; i < dry.length; i++) {
    out[i] += dry[i];
  }
  for (const tap of taps) {
    const d = Math.round((tap.delayMs / 1000) * SFX_SAMPLE_RATE);
    let lp = 0;
    for (let i = d; i < out.length; i++) {
      const s = i - d < dry.length ? dry[i - d] : 0;
      lp += (1 - damp) * (s - lp);
      tapBuf[i] += lp * tap.gain;
    }
  }
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.tanh(out[i] * (1 - wet * 0.25) + tapBuf[i] * wet);
  }
  return out;
}

function makePopBubble(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  return synthPhase(0.18, ({ t, p, dt }) => {
    const freq = 220 + 620 * Math.pow(p, 0.55);
    ph1 += 2 * Math.PI * freq * dt;
    ph2 += 2 * Math.PI * 115 * dt;
    const env = adsr(t, 0.18, 0.004, 0.05, 0.18, 0.08);
    const subEnv = Math.exp(-t * 48);
    return (Math.sin(ph1) * 0.65 + Math.sin(ph1 * 2) * 0.12) * env + Math.sin(ph2) * subEnv * 0.32;
  });
}

function makeWhooshFast(durationSec = 0.30, maxCutoff = 2600): Float32Array {
  let lp = 0;
  let hpPrev = 0;
  let ph = 0;
  return synthPhase(durationSec, ({ p, dt, rand }) => {
    const noise = rand() * 2 - 1;
    const bell = Math.sin(p * Math.PI);
    const cutoff = 180 + maxCutoff * Math.pow(bell, 1.4);
    const alpha = Math.min(0.95, (2 * Math.PI * cutoff * dt) / (1 + 2 * Math.PI * cutoff * dt));
    lp += alpha * (noise - lp);
    const bp = lp - hpPrev * 0.85;
    hpPrev = lp * 0.92 + hpPrev * 0.08;

    ph += 2 * Math.PI * (85 + 140 * bell) * dt;
    const env = Math.pow(bell, 1.15);
    return (bp * 1.45 + Math.sin(ph) * 0.22) * env * 0.6;
  }, 202);
}

function makeWhipPan(): Float32Array {
  return makeWhooshFast(0.22, 4200);
}

function makeSubBoom(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  let lp = 0;
  const dry = synthPhase(0.75, ({ t, dt, rand }) => {
    const freq = 32 + 96 * Math.exp(-t * 11);
    ph1 += 2 * Math.PI * freq * dt;
    ph2 += 2 * Math.PI * (freq * 1.99) * dt;
    const env = adsr(t, 0.75, 0.008, 0.22, 0.25, 0.36);
    const punch = rand() * 2 - 1;
    lp += 0.14 * (punch - lp);
    const body = lp * Math.exp(-t * 42) * 0.55;
    return (Math.sin(ph1) * 0.85 + Math.sin(ph2) * 0.24) * env + body;
  }, 303);
  return addRoomReverb(dry, 0.38, 0.55, 0.35);
}

function makeDingChord(): Float32Array {
  const freqs = [1046.5, 1318.51, 1567.98, 2349.32];
  const phases = [0, 0, 0, 0];
  return synthPhase(0.80, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < freqs.length; i++) {
      phases[i] += 2 * Math.PI * freqs[i] * dt;
      const harmonicDecay = Math.exp(-t * (4.2 + i * 1.1));
      const amp = i === 0 ? 0.42 : i === 1 ? 0.30 : i === 2 ? 0.22 : 0.12;
      sum += Math.sin(phases[i]) * harmonicDecay * amp;
    }
    const attack = Math.min(1, t / 0.006);
    const tail = Math.min(1, (0.80 - t) / 0.05);
    return sum * attack * tail * 0.78;
  });
}

function makeBoingSpring(): Float32Array {
  let ph = 0;
  return synthPhase(0.46, ({ t, p, dt }) => {
    const wobble = Math.sin(p * Math.PI * 7.5) * (1 - p);
    const freq = 200 + 165 * Math.pow(p, 0.4) + 125 * wobble;
    ph += 2 * Math.PI * Math.max(80, freq) * dt;
    const env = adsr(t, 0.46, 0.006, 0.14, 0.45, 0.24);
    return (Math.sin(ph) * 0.75 + Math.sin(ph * 2) * 0.15) * env * 0.68;
  });
}

function makeHuhSlide(): Float32Array {
  let ph = 0;
  return synthPhase(0.32, ({ t, p, dt }) => {
    const glide = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    const freq = 330 + 460 * glide;
    ph += 2 * Math.PI * freq * dt;
    const env = adsr(t, 0.32, 0.015, 0.08, 0.7, 0.09);
    return (Math.sin(ph) * 0.72 + Math.sin(ph * 2) * 0.18) * env * 0.56;
  });
}

function makeChargeUp(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  return synthPhase(0.68, ({ t, p, dt }) => {
    const steps = [329.63, 440, 554.37, 659.25, 880];
    const idx = Math.min(steps.length - 1, Math.floor(p * steps.length));
    const baseFreq = steps[idx] * (0.94 + 0.12 * p);
    ph1 += 2 * Math.PI * baseFreq * dt;
    ph2 += 2 * Math.PI * baseFreq * 1.5 * dt;
    const env = adsr(t, 0.68, 0.015, 0.1, 0.75, 0.16);
    return (Math.sin(ph1) * 0.65 + Math.sin(ph2) * 0.25 + Math.sin(ph1 * 2) * 0.1) * env * 0.55;
  });
}

function makeSparkleChime(): Float32Array {
  const notes = [1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093, 2637.02];
  const phases = notes.map(() => 0);
  return synthPhase(0.88, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const onset = i * 0.055;
      if (t >= onset) {
        const lt = t - onset;
        phases[i] += 2 * Math.PI * notes[i] * dt;
        const env = Math.min(1, lt / 0.005) * Math.exp(-lt * 6.8);
        sum += (Math.sin(phases[i]) * 0.8 + Math.sin(phases[i] * 2) * 0.2) * env * 0.28;
      }
    }
    const endFade = Math.min(1, (0.88 - t) / 0.06);
    return sum * endFade * 0.8;
  });
}

function makeConfettiPop(): Float32Array {
  let ph = 0;
  let lp = 0;
  return synthPhase(0.45, ({ t, dt, rand }) => {
    const popFreq = 140 + 480 * Math.exp(-t * 32);
    ph += 2 * Math.PI * popFreq * dt;
    const popEnv = Math.exp(-t * 28);
    const n = rand() * 2 - 1;
    lp += 0.35 * (n - lp);
    const fizzleEnv = t > 0.03 ? Math.exp(-(t - 0.03) * 9) * (rand() > 0.65 ? 1 : 0.3) : 0;
    const burstEnv = Math.exp(-t * 35);
    return (Math.sin(ph) * popEnv * 0.72 + (n - lp) * burstEnv * 0.6 + (n - lp) * fizzleEnv * 0.28) * 0.72;
  }, 404);
}

function makeClickSnap(): Float32Array {
  let ph = 0;
  return synthPhase(0.08, ({ t, dt, rand }) => {
    ph += 2 * Math.PI * 1650 * dt;
    const env = Math.exp(-t * 85);
    const snap = (rand() * 2 - 1) * Math.exp(-t * 140) * 0.5;
    return (Math.sin(ph) * 0.6 + snap) * env * 0.65;
  }, 505);
}

function makeBubbleFizz(): Float32Array {
  const pops = [
    { start: 0.0, f0: 420, f1: 780 },
    { start: 0.09, f0: 540, f1: 920 },
    { start: 0.18, f0: 480, f1: 860 },
    { start: 0.28, f0: 660, f1: 1120 },
    { start: 0.38, f0: 590, f1: 980 },
    { start: 0.48, f0: 760, f1: 1280 },
  ];
  const phases = pops.map(() => 0);
  return synthPhase(0.66, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < pops.length; i++) {
      const lt = t - pops[i].start;
      if (lt >= 0 && lt < 0.11) {
        const p = lt / 0.11;
        const f = pops[i].f0 + (pops[i].f1 - pops[i].f0) * Math.pow(p, 0.6);
        phases[i] += 2 * Math.PI * f * dt;
        const env = adsr(lt, 0.11, 0.004, 0.03, 0.2, 0.04);
        sum += Math.sin(phases[i]) * env * 0.42;
      }
    }
    return sum;
  });
}

function makeClockTick(): Float32Array {
  // Dual wooden mechanical escapement tick-tock with dark room resonance
  const ticks = [0.0, 0.50];
  const p1 = [0, 0];
  const p2 = [0, 0];
  let lp = 0;
  const dry = synthPhase(0.75, ({ t, dt, rand }) => {
    let sum = 0;
    const n = rand() * 2 - 1;
    lp += 0.35 * (n - lp);
    for (let i = 0; i < ticks.length; i++) {
      const lt = t - ticks[i];
      if (lt >= 0 && lt < 0.09) {
        const fBase = i === 0 ? 1120 : 880;
        p1[i] += 2 * Math.PI * fBase * dt;
        p2[i] += 2 * Math.PI * (fBase * 2.42) * dt;
        const wood = (Math.sin(p1[i]) * 0.55 + Math.sin(p2[i]) * 0.32) * Math.exp(-lt * 65);
        const snap = (n - lp) * Math.exp(-lt * 130) * 0.42;
        sum += (wood + snap) * 0.72;
      }
    }
    return sum;
  }, 606);
  return addRoomReverb(dry, 0.34, 0.48, 0.22);
}

function makeFootstepTap(): Float32Array {
  let ph = 0;
  let phClick = 0;
  let lp = 0;
  return synthPhase(0.13, ({ t, dt, rand }) => {
    const freq = 95 + 210 * Math.exp(-t * 58);
    ph += 2 * Math.PI * freq * dt;
    phClick += 2 * Math.PI * 1450 * dt;
    const n = rand() * 2 - 1;
    lp += 0.28 * (n - lp);
    const thump = Math.sin(ph) * Math.exp(-t * 36) * 0.92;
    const sole = (Math.sin(phClick) * 0.35 + lp * 0.55) * Math.exp(-t * 75) * 0.65;
    return (thump + sole) * 1.15;
  }, 606);
}

function makeWindAmbient(): Float32Array {
  let lp = 0;
  return synthPhase(1.8, ({ p, dt, rand }) => {
    const n = rand() * 2 - 1;
    const cutoff = 320 + 180 * Math.sin(p * Math.PI * 2);
    const alpha = Math.min(0.5, (2 * Math.PI * cutoff * dt) / (1 + 2 * Math.PI * cutoff * dt));
    lp += alpha * (n - lp);
    const env = Math.sin(p * Math.PI);
    return lp * env * 0.42;
  }, 707);
}

function makeChuckle(): Float32Array {
  let ph = 0;
  return synthPhase(0.45, ({ p, dt }) => {
    const pulse = Math.max(0, Math.sin(p * Math.PI * 6));
    const freq = 320 + 95 * Math.sin(p * Math.PI * 6);
    ph += 2 * Math.PI * freq * dt;
    return (Math.sin(ph) * 0.75 + Math.sin(ph * 2) * 0.15) * pulse * (1 - p) * 0.42;
  });
}

function makeDoorLatchOpen(): Float32Array {
  let phCreak = 0;
  let phLatch = 0;
  let lp = 0;
  return synthPhase(0.42, ({ t, p, dt, rand }) => {
    // 0.00-0.07s: metallic latch click-clack
    phLatch += 2 * Math.PI * (t < 0.03 ? 1850 : 1420) * dt;
    const latch1 = Math.exp(-t * 110) * Math.sin(phLatch);
    const latch2 = t > 0.045 ? Math.exp(-(t - 0.045) * 95) * Math.sin(phLatch * 0.85) : 0;

    // 0.07-0.38s: subtle short wooden door creak + airy open push
    const creakWin = t > 0.07 && t < 0.34 ? Math.sin(((t - 0.07) / 0.27) * Math.PI) : 0;
    const creakFreq = 260 + 135 * Math.sin(p * 18) + 90 * p;
    phCreak += 2 * Math.PI * creakFreq * dt;
    const creak = (Math.sin(phCreak) * 0.55 + Math.sin(phCreak * 2.1) * 0.25) * creakWin * 0.28;

    const n = rand() * 2 - 1;
    lp += 0.12 * (n - lp);
    const air = lp * creakWin * 0.22;
    return (latch1 * 0.5 + latch2 * 0.4 + creak + air) * 0.78;
  }, 801);
}

function makeBrainBlankDrop(): Float32Array {
  let ph = 0;
  let lp = 0;
  return synthPhase(0.48, ({ t, dt, rand }) => {
    // Fast tape/record pitch drop into hollow subtle shimmer
    const freq = 520 * Math.exp(-t * 9.5) + 68;
    ph += 2 * Math.PI * freq * dt;
    const dropEnv = t < 0.24 ? Math.exp(-t * 8.5) : 0;
    const n = rand() * 2 - 1;
    lp += 0.08 * (n - lp);
    const hollow = t >= 0.14 ? lp * Math.exp(-(t - 0.14) * 5.2) * 0.28 : 0;
    return (Math.sin(ph) * 0.75 + Math.sin(ph * 1.5) * 0.18) * dropEnv * 0.72 + hollow;
  }, 802);
}

function makeDossierFlip(): Float32Array {
  let hpPrev = 0;
  let lp = 0;
  let phTap = 0;
  return synthPhase(0.24, ({ t, p, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.42 * (n - lp);
    const crisp = lp - hpPrev * 0.7;
    hpPrev = lp;
    const flutterEnv = Math.sin(p * Math.PI) * (0.65 + 0.35 * Math.sin(p * Math.PI * 5));
    phTap += 2 * Math.PI * 1280 * dt;
    const tap = t < 0.04 ? Math.sin(phTap) * Math.exp(-t * 90) * 0.32 : 0;
    return crisp * flutterEnv * 0.55 + tap;
  }, 803);
}

function makeDrawerSlamLock(): Float32Array {
  let phThud = 0;
  let phLock = 0;
  let lp = 0;
  return synthPhase(0.38, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.22 * (n - lp);
    // 0.0-0.14s: cabinet rail slide
    const slideEnv = t < 0.15 ? Math.sin((t / 0.15) * Math.PI) : 0;
    const slide = lp * slideEnv * 0.36;
    // 0.14s: solid thud
    const ltThud = Math.max(0, t - 0.13);
    phThud += 2 * Math.PI * (55 + 120 * Math.exp(-ltThud * 35)) * dt;
    const thud = t >= 0.13 ? Math.sin(phThud) * Math.exp(-ltThud * 26) * 0.68 : 0;
    // 0.22s: mechanical lock click
    const ltLock = Math.max(0, t - 0.22);
    phLock += 2 * Math.PI * 2240 * dt;
    const lock = t >= 0.22 ? Math.sin(phLock) * Math.exp(-ltLock * 85) * 0.42 : 0;
    return slide + thud + lock;
  }, 804);
}

function makeFolderOpenShimmer(): Float32Array {
  const notes = [659.25, 880.0, 1174.66];
  const phases = [0, 0, 0];
  let lp = 0;
  return synthPhase(0.44, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.32 * (n - lp);
    const paper = t < 0.16 ? lp * Math.sin((t / 0.16) * Math.PI) * 0.28 : 0;
    let chime = 0;
    for (let i = 0; i < notes.length; i++) {
      const onset = 0.06 + i * 0.05;
      if (t >= onset) {
        const lt = t - onset;
        phases[i] += 2 * Math.PI * notes[i] * dt;
        chime += Math.sin(phases[i]) * Math.exp(-lt * 7.5) * 0.24;
      }
    }
    return paper + chime;
  }, 805);
}

function makeDataRiserHit(): Float32Array {
  let phRise = 0;
  let phHit = 0;
  return synthPhase(0.56, ({ t, dt }) => {
    const riseDur = 0.28;
    let rise = 0;
    if (t < riseDur) {
      const rp = t / riseDur;
      const f = 320 + 640 * rp * rp;
      phRise += 2 * Math.PI * f * dt;
      rise = Math.sin(phRise) * rp * 0.42;
    }
    let hit = 0;
    if (t >= riseDur) {
      const lt = t - riseDur;
      phHit += 2 * Math.PI * (987.77 + 160 * Math.exp(-lt * 35)) * dt;
      hit = (Math.sin(phHit) * 0.65 + Math.sin(phHit * 0.5) * 0.35) * Math.exp(-lt * 8.0) * 0.68;
    }
    return rise + hit;
  });
}

function makeVocalPingAura(): Float32Array {
  const freqs = [587.33, 880.0, 1174.66];
  const phases = [0, 0, 0];
  return synthPhase(0.58, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < freqs.length; i++) {
      const onset = i * 0.09;
      if (t >= onset) {
        const lt = t - onset;
        phases[i] += 2 * Math.PI * freqs[i] * dt;
        const env = Math.min(1, lt / 0.008) * Math.exp(-lt * 5.8);
        sum += (Math.sin(phases[i]) * 0.78 + Math.sin(phases[i] * 2) * 0.14) * env * 0.32;
      }
    }
    return sum;
  });
}

function makeStampThud(): Float32Array {
  let phBody = 0;
  let phSlap = 0;
  let lp = 0;
  return synthPhase(0.32, ({ t, dt, rand }) => {
    phBody += 2 * Math.PI * (52 + 170 * Math.exp(-t * 48)) * dt;
    phSlap += 2 * Math.PI * 1120 * dt;
    const n = rand() * 2 - 1;
    lp += 0.35 * (n - lp);
    const sub = Math.sin(phBody) * Math.exp(-t * 16) * 0.85;
    const slap = (Math.sin(phSlap) * 0.45 + (n - lp) * 0.55) * Math.exp(-t * 58) * 0.65;
    return (sub + slap) * 0.85;
  }, 806);
}

function makeHandSwipe(): Float32Array {
  let lp = 0;
  let hpPrev = 0;
  let ph = 0;
  return synthPhase(0.16, ({ p, dt, rand }) => {
    const n = rand() * 2 - 1;
    const bell = Math.sin(p * Math.PI);
    const cutoff = 500 + 1900 * Math.pow(bell, 1.2);
    const alpha = Math.min(0.92, (2 * Math.PI * cutoff * dt) / (1 + 2 * Math.PI * cutoff * dt));
    lp += alpha * (n - lp);
    const bp = lp - hpPrev * 0.78;
    hpPrev = lp * 0.9 + hpPrev * 0.1;
    ph += 2 * Math.PI * (190 + 170 * p) * dt;
    return (bp * 1.35 + Math.sin(ph) * 0.16) * Math.pow(bell, 1.1) * 0.62;
  }, 807);
}

function makeFootstepTile(): Float32Array {
  let ph = 0;
  let phClick = 0;
  let lp = 0;
  return synthPhase(0.11, ({ t, dt, rand }) => {
    const freq = 175 + 340 * Math.exp(-t * 62);
    ph += 2 * Math.PI * freq * dt;
    phClick += 2 * Math.PI * 2280 * dt;
    const n = rand() * 2 - 1;
    lp += 0.45 * (n - lp);
    const knock = Math.sin(ph) * Math.exp(-t * 44) * 0.88;
    const tile = (Math.sin(phClick) * 0.48 + (n - lp) * 0.62) * Math.exp(-t * 88) * 0.65;
    return (knock + tile) * 1.15;
  }, 808);
}

function makeClothesRustle(): Float32Array {
  let lp = 0;
  let hpPrev = 0;
  return synthPhase(0.22, ({ p, dt, rand }) => {
    const n = rand() * 2 - 1;
    const alpha = Math.min(0.75, (2 * Math.PI * 1650 * dt) / (1 + 2 * Math.PI * 1650 * dt));
    lp += alpha * (n - lp);
    const rustle = lp - hpPrev * 0.82;
    hpPrev = lp * 0.9 + hpPrev * 0.1;
    const env = Math.sin(p * Math.PI) * (0.7 + 0.3 * Math.sin(p * Math.PI * 4));
    return rustle * env * 0.58;
  }, 809);
}

function makeFingerSnap(): Float32Array {
  let ph = 0;
  let lp = 0;
  return synthPhase(0.11, ({ t, dt, rand }) => {
    ph += 2 * Math.PI * (1950 + 850 * Math.exp(-t * 95)) * dt;
    const n = rand() * 2 - 1;
    lp += 0.5 * (n - lp);
    const snap = Math.sin(ph) * Math.exp(-t * 68) * 0.72;
    const crack = (n - lp) * Math.exp(-t * 110) * 0.52;
    return (snap + crack) * 0.82;
  }, 810);
}

function makeBulbPop(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  return synthPhase(0.24, ({ t, p, dt }) => {
    const freq = 660 + 520 * Math.pow(p, 0.45);
    ph1 += 2 * Math.PI * freq * dt;
    ph2 += 2 * Math.PI * 1318.51 * dt;
    const popEnv = adsr(t, 0.14, 0.004, 0.04, 0.25, 0.05);
    const chimeEnv = t > 0.03 ? Math.exp(-(t - 0.03) * 14) : 0;
    return (Math.sin(ph1) * popEnv * 0.62 + Math.sin(ph2) * chimeEnv * 0.42) * 0.78;
  }, 811);
}

function makeClock3amChime(): Float32Array {
  // Grandfather mantel clock bell: hammer transient + inharmonic bronze partials + deep room reverb
  const partials = [
    { ratio: 1.0, amp: 0.52, decay: 2.3 },
    { ratio: 2.0, amp: 0.28, decay: 3.1 },
    { ratio: 2.756, amp: 0.22, decay: 4.5 },
    { ratio: 4.07, amp: 0.14, decay: 6.2 },
    { ratio: 5.404, amp: 0.08, decay: 8.5 },
  ];
  const phases = partials.map(() => 0);
  let lp = 0;
  const dry = synthPhase(1.25, ({ t, dt, rand }) => {
    const base = 293.66; // D4 warm antique chime
    let sum = 0;
    for (let i = 0; i < partials.length; i++) {
      phases[i] += 2 * Math.PI * (base * partials[i].ratio) * dt;
      const env = Math.min(1, t / 0.004) * Math.exp(-t * partials[i].decay);
      sum += Math.sin(phases[i]) * env * partials[i].amp;
    }
    const n = rand() * 2 - 1;
    lp += 0.25 * (n - lp);
    const mallet = lp * Math.exp(-t * 85) * 0.38;
    const endFade = Math.min(1, (1.25 - t) / 0.08);
    return (sum + mallet) * endFade * 0.78;
  }, 812);
  return addRoomReverb(dry, 0.45, 0.46, 0.55);
}

function makeBedsheetRustle(): Float32Array {
  let lp = 0;
  let hp = 0;
  let creakPh = 0;
  const dry = synthPhase(0.42, ({ t, p, dt, rand }) => {
    const n = rand() * 2 - 1;
    const alpha = Math.min(0.45, (2 * Math.PI * 820 * dt) / (1 + 2 * Math.PI * 820 * dt));
    lp += alpha * (n - lp);
    const cloth = lp - hp * 0.65;
    hp = lp * 0.85 + hp * 0.15;
    creakPh += 2 * Math.PI * (118 + 38 * p) * dt;
    const springCreak = Math.sin(creakPh) * Math.exp(-Math.pow((p - 0.35) * 5, 2)) * 0.18;
    const env = Math.sin(p * Math.PI) * (0.65 + 0.35 * Math.sin(t * 22));
    return (cloth * 1.15 + springCreak) * env * 0.78;
  }, 813);
  return addRoomReverb(dry, 0.26, 0.52, 0.18);
}

function makeHeartbeatThump(): Float32Array {
  let ph = 0;
  let lp = 0;
  const dry = synthPhase(0.68, ({ t, dt, rand }) => {
    const beat1 = t < 0.25 ? Math.exp(-t * 22) * Math.sin(Math.min(1, t / 0.02) * Math.PI * 0.5) : 0;
    const t2 = t - 0.24;
    const beat2 = t2 >= 0 ? Math.exp(-t2 * 18) * Math.sin(Math.min(1, t2 / 0.025) * Math.PI * 0.5) : 0;
    const freq = t < 0.24 ? 46 + 68 * Math.exp(-t * 32) : 42 + 62 * Math.exp(-Math.max(0, t2) * 28);
    ph += 2 * Math.PI * freq * dt;
    const n = rand() * 2 - 1;
    lp += 0.06 * (n - lp);
    const env = beat1 * 0.85 + beat2 * 0.98;
    return (Math.sin(ph) * 0.88 + lp * 0.45) * env * 0.92;
  }, 814);
  return addRoomReverb(dry, 0.36, 0.65, 0.28);
}

function makeEarwormJingleLoop(): Float32Array {
  // Catchy 4-note marimba/rhodes motif (C5-E5-G5-B4!) left harmonically unresolved (Zeigarnik tension)
  const notes = [
    { start: 0.0, freq: 523.25 },
    { start: 0.19, freq: 659.25 },
    { start: 0.38, freq: 783.99 },
    { start: 0.57, freq: 493.88 },
  ];
  const ph1 = [0, 0, 0, 0];
  const ph2 = [0, 0, 0, 0];
  const dry = synthPhase(0.92, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const nt = t - notes[i].start;
      if (nt >= 0) {
        ph1[i] += 2 * Math.PI * notes[i].freq * dt;
        ph2[i] += 2 * Math.PI * (notes[i].freq * 2) * dt;
        const env = Math.min(1, nt / 0.006) * Math.exp(-nt * 6.5);
        sum += (Math.sin(ph1[i]) * 0.68 + Math.sin(ph2[i]) * 0.22) * env;
      }
    }
    return sum * 0.55;
  }, 901);
  return addRoomReverb(dry, 0.38, 0.44, 0.32);
}

function makeVinylScratchStop(): Float32Array {
  let ph = 0;
  let lp = 0;
  const dry = synthPhase(0.36, ({ t, p, dt, rand }) => {
    const f = 440 * Math.pow(1 - p, 2.2) + 32;
    ph += 2 * Math.PI * f * dt;
    const n = rand() * 2 - 1;
    lp += 0.28 * (n - lp);
    const click = Math.exp(-Math.pow((t - 0.18) / 0.014, 2)) * lp * 0.7;
    const env = adsr(t, 0.36, 0.008, 0.12, 0.4, 0.16);
    return (Math.sin(ph) * 0.52 + click) * env * 0.85;
  }, 902);
  return addRoomReverb(dry, 0.25, 0.50, 0.18);
}

function makeShowerDroplets(): Float32Array {
  const drops = [0.04, 0.17, 0.31, 0.44, 0.59, 0.73];
  const freqs = [880, 1180, 740, 1320, 960, 1090];
  const ph = drops.map(() => 0);
  let steamLp = 0;
  const dry = synthPhase(0.86, ({ t, dt, rand }) => {
    let dSum = 0;
    for (let i = 0; i < drops.length; i++) {
      const lt = t - drops[i];
      if (lt >= 0 && lt < 0.09) {
        const chirp = freqs[i] * (1 + lt * 7.5);
        ph[i] += 2 * Math.PI * chirp * dt;
        dSum += Math.sin(ph[i]) * Math.sin((lt / 0.09) * Math.PI) * 0.32;
      }
    }
    const n = rand() * 2 - 1;
    steamLp += 0.18 * (n - steamLp);
    const airEnv = Math.sin((t / 0.86) * Math.PI) * 0.14;
    return dSum + steamLp * airEnv;
  }, 903);
  return addRoomReverb(dry, 0.52, 0.38, 0.35);
}

function makeChewCrunchRhythm(): Float32Array {
  const bites = [0.02, 0.25, 0.49];
  const ph = bites.map(() => 0);
  let lp = 0;
  const dry = synthPhase(0.72, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.22 * (n - lp);
    let sum = 0;
    for (let i = 0; i < bites.length; i++) {
      const bt = t - bites[i];
      if (bt >= 0 && bt < 0.16) {
        const pitch = 210 - 95 * (bt / 0.16);
        ph[i] += 2 * Math.PI * pitch * dt;
        const env = Math.sin((bt / 0.16) * Math.PI);
        sum += (Math.sin(ph[i]) * 0.45 + lp * 0.55) * env * 0.65;
      }
    }
    return sum;
  }, 904);
  return addRoomReverb(dry, 0.24, 0.52, 0.15);
}

function makeFullChordResolve(): Float32Array {
  // Warm cadence resolving onto full Cmaj9 chord (completes Zeigarnik loop cleanly!)
  const freqs = [261.63, 329.63, 392.0, 493.88, 587.33];
  const ph = freqs.map(() => 0);
  const dry = synthPhase(0.95, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < freqs.length; i++) {
      const stagger = i * 0.032;
      const lt = t - stagger;
      if (lt >= 0) {
        ph[i] += 2 * Math.PI * freqs[i] * dt;
        const env = Math.min(1, lt / 0.015) * Math.exp(-lt * 2.4);
        sum += (Math.sin(ph[i]) * 0.72 + Math.sin(ph[i] * 2) * 0.16) * env * 0.26;
      }
    }
    const endFade = Math.min(1, (0.95 - t) / 0.12);
    return sum * endFade;
  }, 905);
  return addRoomReverb(dry, 0.48, 0.42, 0.52);
}

function makeUiBeepTimer(): Float32Array {
  const pips = [
    { start: 0.0, freq: 880 },
    { start: 0.34, freq: 987.77 },
    { start: 0.68, freq: 1174.66 },
  ];
  const ph = [0, 0, 0];
  const dry = synthPhase(0.96, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < pips.length; i++) {
      const lt = t - pips[i].start;
      if (lt >= 0 && lt < 0.09) {
        ph[i] += 2 * Math.PI * pips[i].freq * dt;
        const env = Math.min(1, lt / 0.004) * Math.exp(-lt * 34);
        sum += (Math.sin(ph[i]) * 0.72 + Math.sin(ph[i] * 2) * 0.14) * env * 0.55;
      }
    }
    return sum;
  }, 1001);
  return addRoomReverb(dry, 0.24, 0.48, 0.18);
}

function makeNoteLeapArpeggio(): Float32Array {
  // Climbing DO-RE-MI-FA wooden blocks followed by high octave bell leap SOL!!
  const notes = [
    { start: 0.0, freq: 523.25, bell: false },
    { start: 0.12, freq: 587.33, bell: false },
    { start: 0.24, freq: 659.25, bell: false },
    { start: 0.36, freq: 698.46, bell: false },
    { start: 0.52, freq: 1567.98, bell: true },
  ];
  const ph = notes.map(() => 0);
  const dry = synthPhase(0.95, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const lt = t - notes[i].start;
      if (lt >= 0) {
        ph[i] += 2 * Math.PI * notes[i].freq * dt;
        const decay = notes[i].bell ? 4.2 : 16;
        const env = Math.min(1, lt / 0.005) * Math.exp(-lt * decay);
        const harm = notes[i].bell ? 0.35 : 0.18;
        sum += (Math.sin(ph[i]) * 0.75 + Math.sin(ph[i] * 2) * harm) * env * (notes[i].bell ? 0.58 : 0.38);
      }
    }
    return sum;
  }, 1002);
  return addRoomReverb(dry, 0.38, 0.42, 0.35);
}

function makeMetronomeFastBeat(): Float32Array {
  const hits = [0.0, 0.26, 0.49, 0.70, 0.88, 1.04];
  const ph = hits.map(() => 0);
  let lp = 0;
  const dry = synthPhase(1.20, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.32 * (n - lp);
    let sum = 0;
    for (let i = 0; i < hits.length; i++) {
      const lt = t - hits[i];
      if (lt >= 0 && lt < 0.06) {
        const f = i % 2 === 0 ? 1120 : 860;
        ph[i] += 2 * Math.PI * f * dt;
        const env = Math.exp(-lt * 65);
        sum += (Math.sin(ph[i]) * 0.65 + (n - lp) * 0.35) * env * 0.6;
      }
    }
    return sum;
  }, 1003);
  return addRoomReverb(dry, 0.28, 0.48, 0.18);
}

function makeTapeRewindWhir(): Float32Array {
  let ph = 0;
  let lp = 0;
  const dry = synthPhase(0.55, ({ t, p, dt, rand }) => {
    const f = 190 + 360 * Math.sin(p * Math.PI * 1.4);
    ph += 2 * Math.PI * f * dt;
    const n = rand() * 2 - 1;
    lp += 0.35 * (n - lp);
    const flutter = 0.7 + 0.3 * Math.sin(t * 95);
    const snap = Math.exp(-Math.pow((t - 0.46) / 0.01, 2)) * 0.8;
    const env = adsr(t, 0.55, 0.02, 0.12, 0.62, 0.10);
    return ((Math.sin(ph) * 0.42 + lp * 0.52) * flutter * env + snap * n) * 0.72;
  }, 1004);
  return addRoomReverb(dry, 0.30, 0.46, 0.20);
}

function makeCompletionChime100(): Float32Array {
  const stepFreqs = [523.25, 659.25, 783.99, 1046.5];
  const ph = stepFreqs.map(() => 0);
  const dry = synthPhase(0.88, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < stepFreqs.length; i++) {
      const lt = t - i * 0.11;
      if (lt >= 0) {
        ph[i] += 2 * Math.PI * stepFreqs[i] * dt;
        const decay = i === 3 ? 3.8 : 11;
        const env = Math.min(1, lt / 0.005) * Math.exp(-lt * decay);
        sum += (Math.sin(ph[i]) * 0.75 + Math.sin(ph[i] * 2) * 0.22) * env * 0.40;
      }
    }
    return sum;
  }, 1005);
  return addRoomReverb(dry, 0.42, 0.40, 0.36);
}

function makeTileClackWord(): Float32Array {
  const hits = [0.0, 0.11, 0.22, 0.33, 0.44];
  const freqs = [620, 680, 740, 790, 880];
  const ph = hits.map(() => 0);
  let lp = 0;
  const dry = synthPhase(0.62, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.35 * (n - lp);
    let sum = 0;
    for (let i = 0; i < hits.length; i++) {
      const lt = t - hits[i];
      if (lt >= 0 && lt < 0.07) {
        ph[i] += 2 * Math.PI * freqs[i] * dt;
        const env = Math.exp(-lt * 52);
        sum += (Math.sin(ph[i]) * 0.58 + (n - lp) * 0.42) * env * 0.55;
      }
    }
    return sum;
  }, 1006);
  return addRoomReverb(dry, 0.26, 0.46, 0.18);
}

function makeBrainwaveHum(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  let ph3 = 0;
  const dry = synthPhase(0.74, ({ t, p, dt }) => {
    const f = 146.83 + 52 * Math.sin(p * Math.PI * 1.5);
    ph1 += 2 * Math.PI * f * dt;
    ph2 += 2 * Math.PI * (f * 1.5) * dt;
    ph3 += 2 * Math.PI * (f * 2.01) * dt;
    const env = adsr(t, 0.74, 0.12, 0.18, 0.55, 0.26);
    return (Math.sin(ph1) * 0.58 + Math.sin(ph2) * 0.26 + Math.sin(ph3) * 0.14) * env * 0.54;
  }, 815);
  return addRoomReverb(dry, 0.42, 0.45, 0.35);
}

function makeHormoneSwitchSnap(): Float32Array {
  // Heavy two-stage mechanical breaker clack-kachunk + brief relay arc buzz
  let phBody = 0;
  let phZap = 0;
  let lp = 0;
  const dry = synthPhase(0.38, ({ t, dt, rand }) => {
    const t2 = t - 0.065;
    phBody += 2 * Math.PI * (t < 0.065 ? 280 : 185 + 240 * Math.exp(-Math.max(0, t2) * 55)) * dt;
    phZap += 2 * Math.PI * (120 + 60 * Math.sin(t * 90)) * dt;
    const n = rand() * 2 - 1;
    lp += 0.38 * (n - lp);
    const clack1 = (Math.sin(phBody) * 0.5 + (n - lp) * 0.5) * Math.exp(-t * 72);
    const kachunk2 = t2 >= 0 ? (Math.sin(phBody) * 0.75 + (n - lp) * 0.45) * Math.exp(-t2 * 48) : 0;
    const arc = t2 >= 0 && t2 < 0.24 ? Math.tanh(Math.sin(phZap) * 2.4) * Math.exp(-t2 * 14) * 0.26 : 0;
    return (clack1 * 0.65 + kachunk2 * 0.95 + arc) * 0.86;
  }, 816);
  return addRoomReverb(dry, 0.34, 0.42, 0.22);
}

function makePhoneScreenPing(): Float32Array {
  // Crisp glass tap + smooth dual-harmonic OLED unlock tone + subtle glow tail
  let phTap = 0;
  let ph1 = 0;
  let ph2 = 0;
  const dry = synthPhase(0.45, ({ t, dt }) => {
    phTap += 2 * Math.PI * 2400 * dt;
    ph1 += 2 * Math.PI * 587.33 * dt;
    ph2 += 2 * Math.PI * 880.0 * dt;
    const tap = Math.sin(phTap) * Math.exp(-t * 140) * 0.42;
    const t1 = Math.max(0, t - 0.015);
    const env1 = Math.min(1, t1 / 0.008) * Math.exp(-t1 * 11);
    const t2 = t - 0.11;
    const env2 = t2 >= 0 ? Math.min(1, t2 / 0.008) * Math.exp(-t2 * 9.5) : 0;
    return (tap + Math.sin(ph1) * env1 * 0.48 + Math.sin(ph2) * env2 * 0.55) * 0.78;
  }, 817);
  return addRoomReverb(dry, 0.38, 0.40, 0.28);
}

function makeAlarmAlertBlip(): Float32Array {
  let ph = 0;
  const dry = synthPhase(0.48, ({ t, dt }) => {
    const cyc = t % 0.15;
    const gate = cyc < 0.09 ? Math.min(1, cyc / 0.006) * Math.exp(-cyc * 12) : 0;
    ph += 2 * Math.PI * (784 + 90 * (cyc / 0.09)) * dt;
    return (Math.sin(ph) * 0.68 + Math.sin(ph * 1.5) * 0.22) * gate * 0.68;
  }, 818);
  return addRoomReverb(dry, 0.32, 0.42, 0.22);
}

function makePageTurnSoft(): Float32Array {
  let lp = 0;
  let hp = 0;
  const dry = synthPhase(0.36, ({ p, dt, rand }) => {
    const n = rand() * 2 - 1;
    const cutoff = 720 + 1850 * Math.sin(p * Math.PI);
    const alpha = Math.min(0.88, (2 * Math.PI * cutoff * dt) / (1 + 2 * Math.PI * cutoff * dt));
    lp += alpha * (n - lp);
    const paper = lp - hp * 0.82;
    hp = lp * 0.88 + hp * 0.12;
    const settle = p > 0.6 ? Math.sin(((p - 0.6) / 0.4) * Math.PI) * 0.45 : 0;
    const env = Math.sin(Math.min(1, p * 1.25) * Math.PI) * 0.85 + settle;
    return paper * env * 0.76;
  }, 819);
  return addRoomReverb(dry, 0.28, 0.48, 0.18);
}

function makeNeonBuzzFlicker(): Float32Array {
  // Fluorescent buzz flickering twice then dying with a filament pop (Scene 04)
  let ph60 = 0;
  let ph180 = 0;
  let phPop = 0;
  let lp = 0;
  const dry = synthPhase(0.68, ({ t, dt, rand }) => {
    ph60 += 2 * Math.PI * 110 * dt;
    ph180 += 2 * Math.PI * 330 * dt;
    phPop += 2 * Math.PI * (420 * Math.exp(-Math.max(0, t - 0.48) * 35)) * dt;
    const n = rand() * 2 - 1;
    lp += 0.25 * (n - lp);
    const flickerA = t < 0.18 ? 0.85 : t < 0.26 ? 0.12 : t < 0.44 ? 0.92 : 0.0;
    const buzz = (Math.tanh(Math.sin(ph60) * 1.8) * 0.4 + Math.sin(ph180) * 0.25 + (n - lp) * 0.22) * flickerA;
    const tPop = t - 0.47;
    const popOut = tPop >= 0 ? (Math.sin(phPop) * 0.7 + (n - lp) * 0.4) * Math.exp(-tPop * 28) : 0;
    return (buzz * 0.48 + popOut * 0.85) * 0.82;
  }, 820);
  return addRoomReverb(dry, 0.40, 0.45, 0.30);
}

function makeFlashlightClick(): Float32Array {
  let ph = 0;
  let lp = 0;
  const dry = synthPhase(0.14, ({ t, dt, rand }) => {
    ph += 2 * Math.PI * (1750 + 950 * Math.exp(-t * 95)) * dt;
    const n = rand() * 2 - 1;
    lp += 0.4 * (n - lp);
    const click = (Math.sin(ph) * 0.55 + (n - lp) * 0.5) * Math.exp(-t * 78);
    return click * 0.85;
  }, 821);
  return addRoomReverb(dry, 0.26, 0.45, 0.15);
}

function makeBgmCuriousSoft(): Float32Array {
  // 16-second gentle loopable marimba/bell + warm pad in C major (low peak ~0.25)
  const duration = 16.0;
  const bpm = 105;
  const beatSec = 60 / bpm;
  // Gentle curious pattern across 28 beats
  const melody = [
    523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 523.25, 392.0,
    440.0, 523.25, 659.25, 523.25, 587.33, 493.88, 392.0, 523.25,
    523.25, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 493.88,
    440.0, 523.25, 659.25, 587.33,
  ];
  const padRoots = [130.81, 174.61, 146.83, 196.0]; // C3, F3, D3, G3
  let melPhase = 0;
  let padPhase1 = 0;
  let padPhase2 = 0;

  return synthPhase(duration, ({ t, dt }) => {
    const beatIdx = Math.floor(t / beatSec);
    const localT = t - beatIdx * beatSec;
    const melFreq = melody[beatIdx % melody.length];
    melPhase += 2 * Math.PI * melFreq * dt;
    const pluckEnv = Math.min(1, localT / 0.008) * Math.exp(-localT * 5.2);
    const melSample = (Math.sin(melPhase) * 0.8 + Math.sin(melPhase * 2) * 0.14) * pluckEnv * 0.18;

    const chordIdx = Math.floor(t / 4.0) % padRoots.length;
    const chordLocalT = t % 4.0;
    const padFreq = padRoots[chordIdx];
    padPhase1 += 2 * Math.PI * padFreq * dt;
    padPhase2 += 2 * Math.PI * (padFreq * 1.5) * dt;
    const padEnv = Math.sin(Math.min(1, chordLocalT / 0.4) * (Math.PI / 2)) * Math.min(1, (4.0 - chordLocalT) / 0.4);
    const padSample = (Math.sin(padPhase1) * 0.6 + Math.sin(padPhase2) * 0.4) * padEnv * 0.08;

    const loopFade = Math.min(1, t / 0.03, (duration - t) / 0.03);
    return (melSample + padSample) * loopFade;
  });
}

function makeBgmUpliftingSoft(): Float32Array {
  const duration = 16.0;
  const beatSec = 60 / 116;
  const melody = [
    523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 659.25,
    698.46, 880.0, 1046.5, 880.0, 783.99, 659.25, 587.33, 783.99,
    523.25, 659.25, 783.99, 1046.5, 1174.66, 1046.5, 880.0, 783.99,
    698.46, 659.25, 587.33, 523.25, 659.25, 783.99, 523.25,
  ];
  let melPhase = 0;
  let bassPhase = 0;
  return synthPhase(duration, ({ t, dt }) => {
    const beatIdx = Math.floor(t / beatSec);
    const localT = t - beatIdx * beatSec;
    const melFreq = melody[beatIdx % melody.length];
    melPhase += 2 * Math.PI * melFreq * dt;
    const pluckEnv = Math.min(1, localT / 0.006) * Math.exp(-localT * 5.8);
    const melSample = (Math.sin(melPhase) * 0.82 + Math.sin(melPhase * 2) * 0.16) * pluckEnv * 0.18;

    const bassRoots = [130.81, 174.61, 196.0, 130.81];
    const bassFreq = bassRoots[Math.floor(t / 4.0) % bassRoots.length];
    bassPhase += 2 * Math.PI * bassFreq * dt;
    const loopFade = Math.min(1, t / 0.03, (duration - t) / 0.03);
    return (melSample + Math.sin(bassPhase) * 0.07) * loopFade;
  });
}

function makeBgmNoirMystery(): Float32Array {
  // 16-second Felt Piano / Warm Rhodes minor-9th progression + woody upright bass + subtle vinyl midnight air
  const duration = 16.0;
  const barSec = 4.0;
  const chords = [
    [261.63, 311.13, 392.0, 466.16, 587.33], // Cm9
    [207.65, 261.63, 311.13, 392.0, 466.16], // Abmaj9
    [174.61, 207.65, 261.63, 311.13, 392.0], // Fm9
    [196.0, 246.94, 311.13, 349.23, 466.16], // G7#5
  ];
  const bassProgression = [
    [65.41, 77.78, 98.0, 77.78], // C2 -> Eb2 -> G2 -> Eb2
    [51.91, 65.41, 77.78, 65.41], // Ab1 -> C2 -> Eb2 -> C2
    [43.65, 51.91, 65.41, 58.27], // F1 -> Ab1 -> C2 -> Bb1
    [49.0, 61.74, 73.42, 61.74], // G1 -> B1 -> D2 -> B1
  ];
  const voicePhases = [0, 0, 0, 0, 0];
  let bassPh = 0;
  let airLp = 0;
  let brushLp = 0;

  const dry = synthPhase(duration, ({ t, dt, rand }) => {
    const barIdx = Math.floor(t / barSec) % chords.length;
    const barLocal = t - Math.floor(t / barSec) * barSec;
    const chord = chords[barIdx];

    // Warm Rhodes / Felt Piano with gentle tine attack & natural decay per 4s bar
    let rhodesSum = 0;
    for (let i = 0; i < chord.length; i++) {
      const f = chord[i];
      const onset = i * 0.045; // subtle rolled jazz voicing!
      if (barLocal >= onset) {
        const lt = barLocal - onset;
        voicePhases[i] += 2 * Math.PI * f * dt;
        const env = Math.min(1, lt / 0.025) * Math.exp(-lt * 0.65);
        const tine = Math.sin(voicePhases[i] * 3) * Math.exp(-lt * 9.0) * 0.08;
        const warm = Math.sin(voicePhases[i]) * 0.72 + Math.sin(voicePhases[i] * 2) * 0.18;
        rhodesSum += (warm + tine) * env * 0.11;
      }
    }

    // Woody Upright Bass pluck every 1.0s
    const beatInBar = Math.floor(barLocal);
    const beatLocal = barLocal - beatInBar;
    const bassFreq = bassProgression[barIdx][beatInBar % 4];
    bassPh += 2 * Math.PI * bassFreq * dt;
    const bassEnv = Math.min(1, beatLocal / 0.015) * Math.exp(-beatLocal * 2.8);
    const fingerThump = Math.sin(bassPh * 2.5) * Math.exp(-beatLocal * 18) * 0.18;
    const bassSample = (Math.sin(bassPh) * 0.78 + fingerThump) * bassEnv * 0.22;

    // Gentle brushed ride cymbal on quarter/eighth swing + soft midnight room air
    const noise = rand() * 2 - 1;
    airLp += 0.08 * (noise - airLp);
    const crackle = rand() > 0.9992 ? (rand() * 2 - 1) * 0.035 : 0;
    const subPulse = beatLocal % 0.5;
    brushLp += 0.45 * (noise - brushLp);
    const brushRide = (noise - brushLp) * Math.exp(-subPulse * 28) * 0.022;

    const loopFade = Math.min(1, t / 0.05, (duration - t) / 0.05);
    return (rhodesSum + bassSample + airLp * 0.028 + crackle + brushRide) * loopFade;
  }, 909);

  return addRoomReverb(dry, 0.30, 0.52, 0.0);
}

function makeBgmBrutalGroove(): Float32Array {
  // 16-second snappy pop synth pluck + tight bass groove
  const duration = 16.0;
  const beatSec = 60 / 124;
  const melody = [523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 587.33];
  let melPhase = 0;
  let bassPhase = 0;
  return synthPhase(duration, ({ t, dt }) => {
    const beatIdx = Math.floor(t / beatSec);
    const localT = t - beatIdx * beatSec;
    const f = melody[beatIdx % melody.length];
    melPhase += 2 * Math.PI * f * dt;
    const env = Math.min(1, localT / 0.004) * Math.exp(-localT * 7.2);
    const pluck = (Math.sin(melPhase) * 0.7 + Math.sin(melPhase * 2) * 0.22) * env * 0.16;

    const bassFreq = beatIdx % 4 === 0 ? 130.81 : beatIdx % 4 === 2 ? 164.81 : 196.0;
    bassPhase += 2 * Math.PI * bassFreq * dt;
    const bassEnv = Math.min(1, localT / 0.006) * Math.exp(-localT * 5.0);
    const loopFade = Math.min(1, t / 0.03, (duration - t) / 0.03);
    return (pluck + Math.sin(bassPhase) * bassEnv * 0.1) * loopFade;
  });
}

function makeBgmTechPulse(): Float32Array {
  // 16-second glassy futuristic arpeggio + airy pad
  const duration = 16.0;
  const beatSec = 60 / 112;
  const arp = [587.33, 739.99, 880.0, 1174.66, 880.0, 739.99, 659.25, 880.0];
  let arpPhase = 0;
  let padPhase = 0;
  return synthPhase(duration, ({ t, dt }) => {
    const beatIdx = Math.floor(t / (beatSec * 0.5));
    const localT = t - beatIdx * (beatSec * 0.5);
    const f = arp[beatIdx % arp.length];
    arpPhase += 2 * Math.PI * f * dt;
    const env = Math.min(1, localT / 0.008) * Math.exp(-localT * 6.5);
    const arpSample = Math.sin(arpPhase) * env * 0.13;

    const padRoots = [146.83, 196.0, 164.81, 220.0];
    const padFreq = padRoots[Math.floor(t / 4.0) % padRoots.length];
    padPhase += 2 * Math.PI * padFreq * dt;
    const loopFade = Math.min(1, t / 0.03, (duration - t) / 0.03);
    return (arpSample + Math.sin(padPhase) * 0.07) * loopFade;
  });
}

// ==================== v11: AI & Coding Series SFX (Key of C minor) ====================

function makeKeystrokeBurst(): Float32Array {
  const hits = [0.0, 0.055, 0.105, 0.165, 0.22, 0.27, 0.34, 0.41];
  const pitches = [1380, 1520, 1440, 1610, 1490, 1560, 1680, 1420];
  const ph = hits.map(() => 0);
  let lp = 0;
  const dry = synthPhase(0.52, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.42 * (n - lp);
    let sum = 0;
    for (let i = 0; i < hits.length; i++) {
      const lt = t - hits[i];
      if (lt >= 0 && lt < 0.05) {
        ph[i] += 2 * Math.PI * pitches[i] * dt;
        const env = Math.exp(-lt * 88);
        sum += (Math.sin(ph[i]) * 0.42 + (n - lp) * 0.65) * env * 0.56;
      }
    }
    return sum;
  }, 1101);
  return addRoomReverb(dry, 0.22, 0.5, 0.16);
}

function makeSynapseHit(): Float32Array {
  // C minor resonant sub-impact + Cm9 shimmering neural chord (C4, Eb4, G4, D5)
  const chord = [261.63, 311.13, 392.0, 587.33];
  const chPh = chord.map(() => 0);
  let subPh = 0;
  let lp = 0;
  const dry = synthPhase(0.86, ({ t, dt, rand }) => {
    const subF = 44 + 130 * Math.exp(-t * 18);
    subPh += 2 * Math.PI * subF * dt;
    const subEnv = Math.min(1, t / 0.006) * Math.exp(-t * 5.2);
    const n = rand() * 2 - 1;
    lp += 0.25 * (n - lp);
    const transient = lp * Math.exp(-t * 48) * 0.45;
    let chordSum = 0;
    for (let i = 0; i < chord.length; i++) {
      chPh[i] += 2 * Math.PI * chord[i] * dt;
      const env = Math.min(1, t / 0.012) * Math.exp(-t * (3.6 + i * 0.6));
      chordSum += Math.sin(chPh[i]) * env * (i === 0 ? 0.34 : 0.22);
    }
    return (Math.sin(subPh) * subEnv * 0.68 + chordSum + transient) * 0.85;
  }, 1102);
  return addRoomReverb(dry, 0.44, 0.42, 0.42);
}

function makeKnobsCascade(): Float32Array {
  // Precision rotary detent clicks ascending Cm pentatonic (C5, Eb5, G5, Bb5, C6)
  const notes = [523.25, 622.25, 783.99, 932.33, 1046.5];
  const ph = notes.map(() => 0);
  let lp = 0;
  const dry = synthPhase(0.72, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.45 * (n - lp);
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const lt = t - i * 0.085;
      if (lt >= 0 && lt < 0.22) {
        ph[i] += 2 * Math.PI * notes[i] * dt;
        const click = (n - lp) * Math.exp(-lt * 110) * 0.45;
        const tone = Math.sin(ph[i]) * Math.exp(-lt * (i === 4 ? 10 : 28)) * 0.5;
        sum += (click + tone) * 0.6;
      }
    }
    return sum;
  }, 1103);
  return addRoomReverb(dry, 0.32, 0.44, 0.26);
}

function makeLossTickDown(): Float32Array {
  // Descending C-minor metric ticks (G5 -> F5 -> Eb5 -> D5 -> C5)
  const notes = [783.99, 698.46, 622.25, 587.33, 523.25];
  const ph = notes.map(() => 0);
  const dry = synthPhase(0.68, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const lt = t - i * 0.1;
      if (lt >= 0 && lt < 0.14) {
        ph[i] += 2 * Math.PI * notes[i] * dt;
        const env = Math.min(1, lt / 0.004) * Math.exp(-lt * 26);
        sum += (Math.sin(ph[i]) * 0.72 + Math.sin(ph[i] * 2) * 0.16) * env * 0.5;
      }
    }
    return sum;
  }, 1104);
  return addRoomReverb(dry, 0.28, 0.44, 0.22);
}

function makeFreezeCrystal(): Float32Array {
  // Icy Cm9 crystalline shimmer + crisp lock snap
  const notes = [783.99, 932.33, 1046.5, 1244.51, 1567.98];
  const ph = notes.map(() => 0);
  let lp = 0;
  const dry = synthPhase(0.92, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.2 * (n - lp);
    const frost = (n - lp) * Math.exp(-t * 4.5) * 0.16;
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const lt = t - i * 0.045;
      if (lt >= 0) {
        ph[i] += 2 * Math.PI * notes[i] * dt;
        const env = Math.min(1, lt / 0.004) * Math.exp(-lt * 4.2);
        sum += (Math.sin(ph[i]) * 0.75 + Math.sin(ph[i] * 3) * 0.18) * env * 0.24;
      }
    }
    return sum + frost;
  }, 1105);
  return addRoomReverb(dry, 0.48, 0.36, 0.42);
}

function makeGpuFanLoop(): Float32Array {
  // Smooth low-mid server cluster / GPU fan bed (subtle C2/G2 harmonic hum)
  let ph1 = 0;
  let ph2 = 0;
  let lp = 0;
  return synthPhase(1.6, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.08 * (n - lp);
    ph1 += 2 * Math.PI * 130.81 * dt;
    ph2 += 2 * Math.PI * 196.0 * dt;
    const env = Math.min(1, t / 0.22, (1.6 - t) / 0.25);
    return (lp * 0.45 + Math.sin(ph1) * 0.28 + Math.sin(ph2) * 0.16) * env * 0.42;
  }, 1106);
}

function makeDataHum(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  return synthPhase(1.4, ({ t, p, dt }) => {
    const f = 130.81 + 8 * Math.sin(p * Math.PI * 2);
    ph1 += 2 * Math.PI * f * dt;
    ph2 += 2 * Math.PI * (f * 1.5) * dt;
    const env = Math.min(1, t / 0.18, (1.4 - t) / 0.22);
    return (Math.sin(ph1) * 0.45 + Math.sin(ph2) * 0.22) * env * 0.38;
  }, 1107);
}

function makeCameraShutter(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  let lp = 0;
  const dry = synthPhase(0.22, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.45 * (n - lp);
    ph1 += 2 * Math.PI * 2100 * dt;
    ph2 += 2 * Math.PI * 1640 * dt;
    const snap1 = (Math.sin(ph1) * 0.45 + (n - lp) * 0.65) * Math.exp(-t * 95);
    const t2 = t - 0.055;
    const snap2 = t2 >= 0 ? (Math.sin(ph2) * 0.4 + (n - lp) * 0.55) * Math.exp(-t2 * 85) : 0;
    return (snap1 + snap2 * 0.85) * 0.82;
  }, 1108);
  return addRoomReverb(dry, 0.24, 0.48, 0.15);
}

function makeCodeCompileBeep(): Float32Array {
  // Clean Cm fifth blip (G5 -> C6)
  let ph1 = 0;
  let ph2 = 0;
  const dry = synthPhase(0.28, ({ t, dt }) => {
    ph1 += 2 * Math.PI * 783.99 * dt;
    ph2 += 2 * Math.PI * 1046.5 * dt;
    const env1 = t < 0.08 ? Math.min(1, t / 0.004) * Math.exp(-t * 28) : 0;
    const t2 = t - 0.085;
    const env2 = t2 >= 0 ? Math.min(1, t2 / 0.004) * Math.exp(-t2 * 18) : 0;
    return (Math.sin(ph1) * env1 * 0.55 + Math.sin(ph2) * env2 * 0.65) * 0.78;
  }, 1109);
  return addRoomReverb(dry, 0.26, 0.44, 0.18);
}

function makeTestsPassChime(): Float32Array {
  // Triumphant Eb5 -> G5 -> Bb5 -> C6 chime (fits Cm9 / Eb major brightly)
  const notes = [622.25, 783.99, 932.33, 1046.5];
  const ph = notes.map(() => 0);
  const dry = synthPhase(0.84, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const lt = t - i * 0.085;
      if (lt >= 0) {
        ph[i] += 2 * Math.PI * notes[i] * dt;
        const decay = i === 3 ? 4.0 : 11;
        const env = Math.min(1, lt / 0.005) * Math.exp(-lt * decay);
        sum += (Math.sin(ph[i]) * 0.75 + Math.sin(ph[i] * 2) * 0.2) * env * 0.36;
      }
    }
    return sum;
  }, 1110);
  return addRoomReverb(dry, 0.4, 0.4, 0.34);
}

function makeMagnetAttract(): Float32Array {
  // Smooth rising C-minor harmonic pull + subtle snap
  let ph1 = 0;
  let ph2 = 0;
  const dry = synthPhase(0.46, ({ t, p, dt }) => {
    const f = 196.0 + 327.25 * Math.pow(p, 1.6); // G3 -> C5
    ph1 += 2 * Math.PI * f * dt;
    ph2 += 2 * Math.PI * (f * 1.5) * dt;
    const env = adsr(t, 0.46, 0.04, 0.1, 0.72, 0.12);
    return (Math.sin(ph1) * 0.6 + Math.sin(ph2) * 0.24) * env * 0.56;
  }, 1111);
  return addRoomReverb(dry, 0.32, 0.46, 0.22);
}

function makeTerminalBoot(): Float32Array {
  // Crisp terminal boot chirp (C5 -> G5 -> C6) + warm sub lock
  const notes = [523.25, 783.99, 1046.5];
  const ph = notes.map(() => 0);
  let subPh = 0;
  const dry = synthPhase(0.56, ({ t, dt }) => {
    subPh += 2 * Math.PI * 130.81 * dt;
    const sub = Math.sin(subPh) * Math.exp(-t * 8) * 0.38;
    let sum = sub;
    for (let i = 0; i < notes.length; i++) {
      const lt = t - i * 0.075;
      if (lt >= 0) {
        ph[i] += 2 * Math.PI * notes[i] * dt;
        const env = Math.min(1, lt / 0.004) * Math.exp(-lt * (i === 2 ? 7.5 : 18));
        sum += Math.sin(ph[i]) * env * 0.38;
      }
    }
    return sum;
  }, 1112);
  return addRoomReverb(dry, 0.3, 0.45, 0.24);
}

function makeErrorBuzz(): Float32Array {
  // Controlled dark C-minor tension buzz (C3 + F#3 soft pulse, crisp & clear)
  let ph1 = 0;
  let ph2 = 0;
  const dry = synthPhase(0.42, ({ t, dt }) => {
    ph1 += 2 * Math.PI * 130.81 * dt;
    ph2 += 2 * Math.PI * 185.0 * dt;
    const cyc = t % 0.19;
    const gate = cyc < 0.14 ? Math.min(1, cyc / 0.008) * Math.exp(-cyc * 9) : 0;
    const raw = Math.tanh(Math.sin(ph1) * 1.4) * 0.55 + Math.sin(ph2) * 0.32;
    return raw * gate * 0.65;
  }, 1113);
  return addRoomReverb(dry, 0.26, 0.48, 0.18);
}

function makeWarningPulse(): Float32Array {
  // Two urgent radar warning pulses in C minor (G4 + Eb5)
  let ph1 = 0;
  let ph2 = 0;
  const dry = synthPhase(0.58, ({ t, dt }) => {
    ph1 += 2 * Math.PI * 392.0 * dt;
    ph2 += 2 * Math.PI * 622.25 * dt;
    const p1 = t < 0.22 ? Math.min(1, t / 0.008) * Math.exp(-t * 10) : 0;
    const t2 = t - 0.24;
    const p2 = t2 >= 0 ? Math.min(1, t2 / 0.008) * Math.exp(-t2 * 9) : 0;
    return (Math.sin(ph1) * 0.52 + Math.sin(ph2) * 0.36) * (p1 + p2) * 0.72;
  }, 1114);
  return addRoomReverb(dry, 0.34, 0.44, 0.24);
}

function makeUsbPlugClick(): Float32Array {
  // Mechanical USB-C snap + quick C5-G5 confirmation ping
  let phSnap = 0;
  let ph1 = 0;
  let ph2 = 0;
  let lp = 0;
  const dry = synthPhase(0.36, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.4 * (n - lp);
    phSnap += 2 * Math.PI * 1850 * dt;
    const snap = (Math.sin(phSnap) * 0.5 + (n - lp) * 0.55) * Math.exp(-t * 85);
    ph1 += 2 * Math.PI * 523.25 * dt;
    ph2 += 2 * Math.PI * 783.99 * dt;
    const t1 = Math.max(0, t - 0.04);
    const t2 = Math.max(0, t - 0.11);
    const ping1 = t >= 0.04 ? Math.sin(ph1) * Math.exp(-t1 * 18) * 0.42 : 0;
    const ping2 = t >= 0.11 ? Math.sin(ph2) * Math.exp(-t2 * 12) * 0.48 : 0;
    return (snap * 0.7 + ping1 + ping2) * 0.85;
  }, 1115);
  return addRoomReverb(dry, 0.28, 0.44, 0.2);
}

function makeShieldCrack(): Float32Array {
  // Crisp glass/barrier crack + low sub drop
  let phSub = 0;
  let phHigh = 0;
  let lp = 0;
  const dry = synthPhase(0.54, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.35 * (n - lp);
    phSub += 2 * Math.PI * (46 + 150 * Math.exp(-t * 16)) * dt;
    phHigh += 2 * Math.PI * 2450 * dt;
    const crack = ((n - lp) * 0.75 + Math.sin(phHigh) * 0.35) * Math.exp(-t * 28);
    const crack2 = t >= 0.07 ? (n - lp) * Math.exp(-(t - 0.07) * 35) * 0.5 : 0;
    const sub = Math.sin(phSub) * Math.exp(-t * 7.5) * 0.65;
    return (crack + crack2 + sub) * 0.88;
  }, 1116);
  return addRoomReverb(dry, 0.36, 0.45, 0.28);
}

function makeTowerBuildLayer(): Float32Array {
  // Solid architectural block lock thud + Cm harmonic confirm (C4-G4-Eb5)
  let phThud = 0;
  const notes = [261.63, 392.0, 622.25];
  const ph = notes.map(() => 0);
  const dry = synthPhase(0.54, ({ t, dt }) => {
    phThud += 2 * Math.PI * (55 + 140 * Math.exp(-t * 36)) * dt;
    const thud = Math.sin(phThud) * Math.exp(-t * 18) * 0.7;
    let chime = 0;
    for (let i = 0; i < notes.length; i++) {
      const lt = t - (0.04 + i * 0.04);
      if (lt >= 0) {
        ph[i] += 2 * Math.PI * notes[i] * dt;
        chime += Math.sin(ph[i]) * Math.min(1, lt / 0.005) * Math.exp(-lt * 9) * 0.24;
      }
    }
    return (thud + chime) * 0.85;
  }, 1117);
  return addRoomReverb(dry, 0.34, 0.44, 0.26);
}

function makeDeployLaunch(): Float32Array {
  // Upward thruster whoosh + Cm9 digital launch ping
  let lp = 0;
  let hp = 0;
  let ph = 0;
  const dry = synthPhase(0.62, ({ t, p, dt, rand }) => {
    const n = rand() * 2 - 1;
    const cutoff = 280 + 3200 * Math.pow(p, 1.3);
    const alpha = Math.min(0.92, (2 * Math.PI * cutoff * dt) / (1 + 2 * Math.PI * cutoff * dt));
    lp += alpha * (n - lp);
    const sweep = (lp - hp * 0.82) * Math.sin(p * Math.PI) * 1.1;
    hp = lp * 0.9 + hp * 0.1;
    ph += 2 * Math.PI * (261.63 + 784.87 * Math.pow(p, 1.5)) * dt;
    const tone = Math.sin(ph) * adsr(t, 0.62, 0.02, 0.1, 0.65, 0.18) * 0.44;
    return (sweep + tone) * 0.78;
  }, 1118);
  return addRoomReverb(dry, 0.36, 0.44, 0.28);
}

function makeEpicRevealBrass(): Float32Array {
  // Warm Cm9 brassy swell + resonant sub impact (C3, G3, Eb4, G4, D5)
  const freqs = [130.81, 196.0, 311.13, 392.0, 587.33];
  const ph = freqs.map(() => 0);
  const dry = synthPhase(1.05, ({ t, dt }) => {
    const env = adsr(t, 1.05, 0.08, 0.2, 0.62, 0.38);
    let sum = 0;
    for (let i = 0; i < freqs.length; i++) {
      ph[i] += 2 * Math.PI * freqs[i] * dt;
      const warm = Math.sin(ph[i]) * 0.68 + Math.sin(ph[i] * 2) * 0.22 + Math.sin(ph[i] * 3) * 0.08;
      sum += warm * (i === 0 ? 0.3 : 0.18);
    }
    return sum * env * 0.85;
  }, 1119);
  return addRoomReverb(dry, 0.48, 0.42, 0.48);
}

function makeNoirStingResolve(): Float32Array {
  // Signature detective Cm9 felt-piano/bell cadence resolve (C4-Eb4-G4-Bb4-D5)
  const notes = [261.63, 311.13, 392.0, 466.16, 587.33];
  const ph = notes.map(() => 0);
  const dry = synthPhase(1.15, ({ t, dt }) => {
    let sum = 0;
    for (let i = 0; i < notes.length; i++) {
      const lt = t - i * 0.065;
      if (lt >= 0) {
        ph[i] += 2 * Math.PI * notes[i] * dt;
        const env = Math.min(1, lt / 0.012) * Math.exp(-lt * 2.3);
        sum += (Math.sin(ph[i]) * 0.75 + Math.sin(ph[i] * 2) * 0.14) * env * 0.25;
      }
    }
    const endFade = Math.min(1, (1.15 - t) / 0.14);
    return sum * endFade;
  }, 1120);
  return addRoomReverb(dry, 0.48, 0.44, 0.5);
}

function makeYawnSighWave(): Float32Array {
  // Soft warm breathy inhale-exhale swell + descending Cm pitch glide (non-harsh)
  let lp = 0;
  let hp = 0;
  let ph = 0;
  const dry = synthPhase(0.92, ({ t, p, dt, rand }) => {
    const n = rand() * 2 - 1;
    const bell = Math.sin(p * Math.PI);
    const cutoff = 260 + 820 * Math.pow(bell, 1.3);
    const alpha = Math.min(0.85, (2 * Math.PI * cutoff * dt) / (1 + 2 * Math.PI * cutoff * dt));
    lp += alpha * (n - lp);
    const breath = (lp - hp * 0.72) * 0.9;
    hp = lp * 0.88 + hp * 0.12;
    const glideFreq = p < 0.38 ? 196 + 98 * (p / 0.38) : 294 - 130 * ((p - 0.38) / 0.62);
    ph += 2 * Math.PI * glideFreq * dt;
    const voiceHum = Math.sin(ph) * 0.24 + Math.sin(ph * 2) * 0.06;
    const env = adsr(t, 0.92, 0.16, 0.2, 0.65, 0.28);
    return (breath * 0.42 + voiceHum) * env * 0.82;
  }, 1201);
  return addRoomReverb(dry, 0.38, 0.52, 0.3);
}

function makeCoolingBreeze(): Float32Array {
  // Refreshing cool air sweep + crisp high C-minor crystal mist (C6-Eb6-G6)
  let lp = 0;
  let hp = 0;
  const notes = [1046.5, 1244.51, 1567.98];
  const ph = notes.map(() => 0);
  const dry = synthPhase(0.76, ({ t, p, dt, rand }) => {
    const n = rand() * 2 - 1;
    const cutoff = 520 + 2800 * Math.sin(p * Math.PI);
    const alpha = Math.min(0.9, (2 * Math.PI * cutoff * dt) / (1 + 2 * Math.PI * cutoff * dt));
    lp += alpha * (n - lp);
    const air = (lp - hp * 0.84) * Math.sin(p * Math.PI) * 0.78;
    hp = lp * 0.9 + hp * 0.1;
    let chime = 0;
    for (let i = 0; i < notes.length; i++) {
      const lt = t - i * 0.06;
      if (lt >= 0) {
        ph[i] += 2 * Math.PI * notes[i] * dt;
        chime += Math.sin(ph[i]) * Math.min(1, lt / 0.008) * Math.exp(-lt * 6.5) * 0.18;
      }
    }
    return (air + chime) * 0.82;
  }, 1202);
  return addRoomReverb(dry, 0.42, 0.38, 0.32);
}

function makeWaterPourLight(): Float32Array {
  let lp = 0;
  let phBubble = 0;
  const dry = synthPhase(0.85, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.24 * (n - lp);
    const trickleFreq = 680 + 520 * Math.sin(t * 28) + 280 * Math.sin(t * 47);
    phBubble += 2 * Math.PI * trickleFreq * dt;
    const drops = Math.max(0, Math.sin(t * 22)) * Math.sin(phBubble) * 0.22;
    const env = Math.min(1, t / 0.08) * Math.exp(-Math.max(0, t - 0.55) * 6.5);
    return (lp * 0.45 + drops) * env * 0.72;
  }, 1301);
  return addRoomReverb(dry, 0.28, 0.35, 0.2);
}

function makeCctvServoWhir(): Float32Array {
  let phMotor = 0;
  let phClick = 0;
  const dry = synthPhase(0.62, ({ t, dt }) => {
    const sweep = 210 + 135 * Math.sin((t / 0.62) * Math.PI);
    phMotor += 2 * Math.PI * sweep * dt;
    phClick += 2 * Math.PI * 1650 * dt;
    const motorEnv = Math.sin(Math.min(1, t / 0.48) * Math.PI) * 0.42;
    const motor = (Math.sin(phMotor) * 0.6 + Math.sin(phMotor * 2.0) * 0.28) * motorEnv;
    const tc = t - 0.48;
    const endClick = tc >= 0 ? Math.sin(phClick) * Math.exp(-tc * 65) * 0.65 : 0;
    return (motor + endClick) * 0.85;
  }, 1302);
  return addRoomReverb(dry, 0.25, 0.35, 0.16);
}

function makeBucketLidPop(): Float32Array {
  let phPop = 0;
  let lp = 0;
  const dry = synthPhase(0.28, ({ t, dt, rand }) => {
    phPop += 2 * Math.PI * (340 * Math.exp(-t * 14) + 190) * dt;
    const n = rand() * 2 - 1;
    lp += 0.35 * (n - lp);
    const snap = Math.sin(phPop) * Math.exp(-t * 22) * 0.75;
    const plastic = (n - lp) * Math.exp(-t * 48) * 0.45;
    return (snap + plastic) * 0.88;
  }, 1303);
  return addRoomReverb(dry, 0.24, 0.3, 0.16);
}

function makeTrowelScrape(): Float32Array {
  let lp = 0;
  let phMetal = 0;
  const dry = synthPhase(0.42, ({ t, dt, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.32 * (n - lp);
    const grit = (n - lp) * 0.55 + lp * 0.3;
    phMetal += 2 * Math.PI * 1950 * dt;
    const clink = Math.sin(phMetal) * Math.exp(-Math.max(0, t - 0.08) * 28) * 0.22;
    const env = Math.sin(Math.min(1, t / 0.38) * Math.PI);
    return (grit * env + clink) * 0.82;
  }, 1304);
  return addRoomReverb(dry, 0.24, 0.36, 0.16);
}

function makeWhooshFlythrough(): Float32Array {
  return addRoomReverb(makeWhooshFast(0.65, 3400), 0.3, 0.4, 0.28);
}

function makeSawMetalScrape(): Float32Array {
  let ph = 0;
  let lp = 0;
  const dry = synthPhase(0.48, ({ t, dt, rand }) => {
    const stroke = Math.sin(t * Math.PI * 6.2);
    ph += 2 * Math.PI * (640 + Math.abs(stroke) * 260) * dt;
    const grit = rand() * 2 - 1;
    lp += 0.35 * (grit - lp);
    const env = adsr(t, 0.48, 0.015, 0.1, 0.72, 0.09);
    return (Math.sin(ph) * 0.28 + (grit - lp) * 0.65) * Math.abs(stroke) * env;
  }, 1401);
  return addRoomReverb(dry, 0.22, 0.35, 0.18);
}

function makeTrainChugLoop(): Float32Array {
  let lp = 0;
  let phSub = 0;
  return synthPhase(1.6, ({ t, dt, rand }) => {
    const beat = (t * 5.0) % 1;
    const puff = Math.exp(-beat * 9.5);
    const n = rand() * 2 - 1;
    lp += 0.18 * (n - lp);
    phSub += 2 * Math.PI * (52 + puff * 28) * dt;
    return (lp * 0.85 * puff + Math.sin(phSub) * 0.35 * puff) * 0.9;
  }, 1402);
}

function makeTrainWhistle(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  let ph3 = 0;
  const dry = synthPhase(0.85, ({ t, dt }) => {
    const vib = Math.sin(t * 28) * 3.5;
    ph1 += 2 * Math.PI * (311.1 + vib) * dt;
    ph2 += 2 * Math.PI * (392.0 + vib) * dt;
    ph3 += 2 * Math.PI * (466.2 + vib) * dt;
    const env = adsr(t, 0.85, 0.06, 0.12, 0.78, 0.22);
    return (Math.sin(ph1) * 0.42 + Math.sin(ph2) * 0.36 + Math.sin(ph3) * 0.3) * env * 0.72;
  }, 1403);
  return addRoomReverb(dry, 0.38, 0.44, 0.35);
}

function makeSteamHissAnger(): Float32Array {
  let lp = 0;
  let prev = 0;
  const dry = synthPhase(0.55, ({ t, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.55 * (n - lp);
    const hp = lp - prev * 0.75;
    prev = lp;
    const env = adsr(t, 0.55, 0.02, 0.12, 0.65, 0.2);
    return hp * env * 0.85;
  }, 1404);
  return addRoomReverb(dry, 0.2, 0.3, 0.15);
}

function makeNewspaperRustle(): Float32Array {
  let lp = 0;
  let prev = 0;
  const dry = synthPhase(0.32, ({ t, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.42 * (n - lp);
    const hp = lp - prev * 0.82;
    prev = lp;
    const snap = Math.exp(-t * 32) + Math.exp(-Math.max(0, t - 0.12) * 26) * 0.75;
    return hp * snap * 0.9;
  }, 1405);
  return addRoomReverb(dry, 0.18, 0.3, 0.12);
}

function makeCoinClink(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  const dry = synthPhase(0.38, ({ t, dt }) => {
    ph1 += 2 * Math.PI * 2637 * dt;
    ph2 += 2 * Math.PI * 3951 * dt;
    const env = Math.exp(-t * 14);
    return (Math.sin(ph1) * 0.6 + Math.sin(ph2) * 0.42) * env * 0.65;
  }, 1406);
  return addRoomReverb(dry, 0.32, 0.25, 0.25);
}

function makeMetalGroanTension(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  const dry = synthPhase(0.85, ({ t, p, dt }) => {
    const f = 92 + Math.sin(p * Math.PI * 2.5) * 18;
    ph1 += 2 * Math.PI * f * dt;
    ph2 += 2 * Math.PI * (f * 1.49) * dt;
    const env = adsr(t, 0.85, 0.12, 0.2, 0.6, 0.28);
    return (Math.sin(ph1) * 0.55 + Math.sin(ph2) * 0.32) * env * 0.75;
  }, 1407);
  return addRoomReverb(dry, 0.36, 0.42, 0.3);
}

function makeRailSnapBuckle(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  const dry = synthPhase(0.58, ({ t, dt, rand }) => {
    const f = 65 + 420 * Math.exp(-t * 28);
    ph1 += 2 * Math.PI * f * dt;
    ph2 += 2 * Math.PI * 1180 * dt;
    const crack = (rand() * 2 - 1) * Math.exp(-t * 42);
    const body = Math.sin(ph1) * Math.exp(-t * 9) * 0.75 + Math.sin(ph2) * Math.exp(-t * 18) * 0.35;
    return (crack * 0.7 + body) * 0.92;
  }, 1408);
  return addRoomReverb(dry, 0.35, 0.4, 0.28);
}

function makeExplosionFireball(): Float32Array {
  let phSub = 0;
  let lp = 0;
  const dry = synthPhase(1.45, ({ t, dt, rand }) => {
    const subF = 28 + 115 * Math.exp(-t * 12);
    phSub += 2 * Math.PI * subF * dt;
    const n = rand() * 2 - 1;
    lp += (0.04 + 0.35 * Math.exp(-t * 4)) * (n - lp);
    const crackle = (n - lp) * Math.exp(-t * 5.5) * 0.45;
    const env = adsr(t, 1.45, 0.01, 0.35, 0.45, 0.68);
    return (Math.sin(phSub) * Math.exp(-t * 3.8) * 0.85 + lp * 1.1 + crackle) * env;
  }, 1409);
  return addRoomReverb(dry, 0.42, 0.5, 0.45);
}

function makeBgmUpbeatPlayful(): Float32Array {
  // 122 BPM bright adventure loop (8.0s = 16 beats @ 120 BPM cleanly looping)
  const dur = 8.0;
  let phBass = 0;
  let phPluck = 0;
  let phKick = 0;
  let lp = 0;
  const bassNotes = [130.81, 130.81, 164.81, 196.0, 146.83, 146.83, 174.61, 196.0];
  const melodyNotes = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 783.99, 880.0];
  return synthPhase(dur, ({ t, dt, rand }) => {
    const beatPos = t * 2.0; // 2 beats/sec = 120 BPM
    const stepIdx = Math.floor(beatPos) % bassNotes.length;
    const stepFrac = beatPos - Math.floor(beatPos);
    const subStep = (beatPos * 2) % 1;

    // Punchy acoustic kick on beats 0 & 2, light snare/hat on off-beats
    const kickF = 48 + 90 * Math.exp(-stepFrac * 24);
    phKick += 2 * Math.PI * kickF * dt;
    const kick = Math.sin(phKick) * Math.exp(-stepFrac * 14) * 0.28;

    const hatNoise = rand() * 2 - 1;
    lp += 0.55 * (hatNoise - lp);
    const hat = (hatNoise - lp) * Math.exp(-subStep * 32) * 0.08;

    // Bouncy bass
    phBass += 2 * Math.PI * bassNotes[stepIdx] * dt;
    const bassEnv = Math.exp(-stepFrac * 5.2);
    const bass = Math.sin(phBass) * bassEnv * 0.24;

    // Bright marimba pluck
    const melIdx = Math.floor(beatPos * 2) % melodyNotes.length;
    phPluck += 2 * Math.PI * melodyNotes[melIdx] * dt;
    const pluckEnv = Math.exp(-subStep * 9.5);
    const pluck = (Math.sin(phPluck) * 0.7 + Math.sin(phPluck * 2) * 0.15) * pluckEnv * 0.16;

    const fadeEnds = Math.min(1, t / 0.03, (dur - t) / 0.03);
    return (kick + hat + bass + pluck) * fadeEnds * 0.85;
  }, 1501);
}

function makeTunnelEchoRumble(): Float32Array {
  let ph = 0;
  let lp = 0;
  const dry = synthPhase(1.25, ({ t, dt, rand }) => {
    ph += 2 * Math.PI * (52 + Math.sin(t * 7) * 8) * dt;
    const n = rand() * 2 - 1;
    lp += 0.06 * (n - lp);
    const pulse = 0.65 + 0.35 * Math.sin(t * 11);
    const env = adsr(t, 1.25, 0.14, 0.25, 0.68, 0.35);
    return (Math.sin(ph) * 0.55 + lp * 0.95) * pulse * env * 0.8;
  }, 1511);
  return addRoomReverb(dry, 0.52, 0.58, 0.55);
}

function makeRiverRapidsRush(): Float32Array {
  let lp = 0;
  let hp = 0;
  return synthPhase(1.5, ({ t, rand }) => {
    const n = rand() * 2 - 1;
    lp += 0.18 * (n - lp);
    hp = lp - hp * 0.65;
    const swirl = 0.72 + 0.28 * Math.sin(t * 5.2);
    const env = adsr(t, 1.5, 0.18, 0.2, 0.75, 0.42);
    return lp * swirl * env * 0.62;
  }, 1512);
}

function makeStationBellClang(): Float32Array {
  let p1 = 0;
  let p2 = 0;
  let p3 = 0;
  const dry = synthPhase(1.1, ({ t, dt }) => {
    p1 += 2 * Math.PI * 880 * dt;
    p2 += 2 * Math.PI * 1848 * dt;
    p3 += 2 * Math.PI * 2992 * dt;
    const hit = Math.exp(-t * 3.8);
    const bright = Math.exp(-t * 11);
    return (Math.sin(p1) * 0.55 * hit + Math.sin(p2) * 0.28 * hit + Math.sin(p3) * 0.18 * bright) * 0.7;
  }, 1513);
  return addRoomReverb(dry, 0.38, 0.42, 0.35);
}

function makeWindHighAltitude(): Float32Array {
  let lp = 0;
  return synthPhase(1.6, ({ t, p, rand }) => {
    const n = rand() * 2 - 1;
    lp += (0.04 + Math.sin(p * Math.PI) * 0.06) * (n - lp);
    const env = adsr(t, 1.6, 0.25, 0.2, 0.7, 0.45);
    return lp * env * 0.75;
  }, 1514);
}

function makeMorseTelegraphTap(): Float32Array {
  let ph = 0;
  // Crisp Morse rhythm bursts: dot, dash, dot, dot, dash
  const pulses: Array<[number, number]> = [
    [0.02, 0.09],
    [0.16, 0.34],
    [0.42, 0.49],
    [0.56, 0.63],
    [0.72, 0.92],
  ];
  const dry = synthPhase(1.05, ({ t, dt, rand }) => {
    let active = 0;
    let edgeClick = 0;
    for (const [s, e] of pulses) {
      if (t >= s && t <= e) {
        active = 1;
        edgeClick = Math.exp(-(t - s) * 85);
      } else if (t > e && t < e + 0.04) {
        edgeClick = Math.exp(-(t - e) * 95) * 0.65;
      }
    }
    ph += 2 * Math.PI * 1180 * dt;
    const n = (rand() * 2 - 1) * edgeClick * 0.75;
    const tone = Math.sin(ph) * active * 0.42 + n;
    return tone * adsr(t, 1.05, 0.005, 0.05, 0.85, 0.08);
  }, 1601);
  return addRoomReverb(dry, 0.26, 0.35, 0.2);
}

function makeElectricWireZip(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  let lp = 0;
  const dry = synthPhase(0.9, ({ t, p, dt, rand }) => {
    const sweep = 1800 + Math.sin(p * Math.PI) * 2600 - p * 900;
    ph1 += 2 * Math.PI * sweep * dt;
    ph2 += 2 * Math.PI * (sweep * 0.51) * dt;
    const crack = rand() * 2 - 1;
    lp += 0.55 * (crack - lp);
    const spark = (crack - lp) * (0.4 + 0.6 * Math.sin(t * 90));
    const env = adsr(t, 0.9, 0.03, 0.14, 0.65, 0.28);
    return (Math.sin(ph1) * 0.24 + Math.sin(ph2) * 0.18 + spark * 0.48) * env * 0.85;
  }, 1602);
  return addRoomReverb(dry, 0.24, 0.28, 0.18);
}

function makeTrainBrakeScreech(): Float32Array {
  let ph1 = 0;
  let ph2 = 0;
  let lp = 0;
  const dry = synthPhase(1.45, ({ t, p, dt, rand }) => {
    const fBase = 1780 - p * 460 + Math.sin(t * 36) * 45;
    ph1 += 2 * Math.PI * fBase * dt;
    ph2 += 2 * Math.PI * (fBase * 1.43) * dt;
    const n = rand() * 2 - 1;
    lp += 0.38 * (n - lp);
    const screech = (Math.sin(ph1) * 0.34 + Math.sin(ph2) * 0.22) * Math.max(0, 1 - p * 0.55);
    const steam = (n - lp) * (0.45 + p * 0.45);
    const env = adsr(t, 1.45, 0.04, 0.18, 0.72, 0.42);
    return (screech + steam * 0.72) * env * 0.82;
  }, 1603);
  return addRoomReverb(dry, 0.34, 0.42, 0.28);
}

export function ensureBuiltinSfx(projectRoot: string): string[] {
  const sfxDir = join(projectRoot, "public", "sfx");
  if (!existsSync(sfxDir)) {
    mkdirSync(sfxDir, { recursive: true });
  }

  const markerPath = join(sfxDir, ".sfx-version.json");
  let needsUpgrade = true;
  if (existsSync(markerPath)) {
    try {
      const marker = JSON.parse(readFileSync(markerPath, "utf8")) as { version?: number; sampleRate?: number };
      if (marker.version === SFX_VERSION && marker.sampleRate === SFX_SAMPLE_RATE) {
        needsUpgrade = false;
      }
    } catch {
      needsUpgrade = true;
    }
  }

  const generators: Record<string, () => Float32Array> = {
    // 14 core upgraded SFX presets
    "pop_bubble.wav": makePopBubble,
    "whoosh_fast.wav": () => makeWhooshFast(0.30, 2600),
    "whip_pan.wav": makeWhipPan,
    "sub_boom.wav": makeSubBoom,
    "ding_chord.wav": makeDingChord,
    "boing_spring.wav": makeBoingSpring,
    "huh_slide.wav": makeHuhSlide,
    "charge_up.wav": makeChargeUp,
    "sparkle_chime.wav": makeSparkleChime,
    "confetti_pop.wav": makeConfettiPop,
    "click_snap.wav": makeClickSnap,
    "bubble_fizz.wav": makeBubbleFizz,
    "clock_tick.wav": makeClockTick,
    "footstep_tap.wav": makeFootstepTap,
    // Retention & context-synced foley SFX (v4)
    "door_latch_open.wav": makeDoorLatchOpen,
    "brain_blank_drop.wav": makeBrainBlankDrop,
    "dossier_flip.wav": makeDossierFlip,
    "drawer_slam_lock.wav": makeDrawerSlamLock,
    "folder_open_shimmer.wav": makeFolderOpenShimmer,
    "data_riser_hit.wav": makeDataRiserHit,
    "vocal_ping_aura.wav": makeVocalPingAura,
    "stamp_thud.wav": makeStampThud,
    // Gesture, tile footstep, and tactile motion foley (v5)
    "hand_swipe.wav": makeHandSwipe,
    "footstep_tile.wav": makeFootstepTile,
    "clothes_rustle.wav": makeClothesRustle,
    "finger_snap.wav": makeFingerSnap,
    "bulb_pop.wav": makeBulbPop,
    // Sleep & midnight investigation foley (v7)
    "clock_3am_chime.wav": makeClock3amChime,
    "bedsheet_rustle.wav": makeBedsheetRustle,
    "heartbeat_thump.wav": makeHeartbeatThump,
    "brainwave_hum.wav": makeBrainwaveHum,
    "hormone_switch_snap.wav": makeHormoneSwitchSnap,
    "phone_screen_ping.wav": makePhoneScreenPing,
    "alarm_alert_blip.wav": makeAlarmAlertBlip,
    "page_turn_soft.wav": makePageTurnSoft,
    // Acoustic noir extras (v8)
    "neon_buzz_flicker.wav": makeNeonBuzzFlicker,
    "flashlight_click.wav": makeFlashlightClick,
    // Musical & cognitive foley extras (v9 - Earworm #003)
    "earworm_jingle_loop.wav": makeEarwormJingleLoop,
    "vinyl_scratch_stop.wav": makeVinylScratchStop,
    "shower_droplets.wav": makeShowerDroplets,
    "chew_crunch_rhythm.wav": makeChewCrunchRhythm,
    "full_chord_resolve.wav": makeFullChordResolve,
    // Tactile precision UI & musical foley (v10)
    "ui_beep_timer.wav": makeUiBeepTimer,
    "note_leap_arpeggio.wav": makeNoteLeapArpeggio,
    "metronome_fast_beat.wav": makeMetronomeFastBeat,
    "tape_rewind_whir.wav": makeTapeRewindWhir,
    "completion_chime_100.wav": makeCompletionChime100,
    "tile_clack_word.wav": makeTileClackWord,
    // AI & Coding Series SFX in C minor (v11)
    "keystroke_burst.wav": makeKeystrokeBurst,
    "synapse_hit.wav": makeSynapseHit,
    "knobs_cascade.wav": makeKnobsCascade,
    "loss_tick_down.wav": makeLossTickDown,
    "freeze_crystal.wav": makeFreezeCrystal,
    "gpu_fan_loop.wav": makeGpuFanLoop,
    "data_hum.wav": makeDataHum,
    "camera_shutter.wav": makeCameraShutter,
    "code_compile_beep.wav": makeCodeCompileBeep,
    "tests_pass_chime.wav": makeTestsPassChime,
    "magnet_attract.wav": makeMagnetAttract,
    "terminal_boot.wav": makeTerminalBoot,
    "error_buzz.wav": makeErrorBuzz,
    "warning_pulse.wav": makeWarningPulse,
    "usb_plug_click.wav": makeUsbPlugClick,
    "shield_crack.wav": makeShieldCrack,
    "tower_build_layer.wav": makeTowerBuildLayer,
    "deploy_launch.wav": makeDeployLaunch,
    "epic_reveal_brass.wav": makeEpicRevealBrass,
    "noir_sting_resolve.wav": makeNoirStingResolve,
    // Case #004 Contagious Yawning foley (v12)
    "yawn_sigh_wave.wav": makeYawnSighWave,
    "cooling_breeze.wav": makeCoolingBreeze,
    // Case #014 Empty Pot Night Investigation foley (v13)
    "water_pour_light.wav": makeWaterPourLight,
    "cctv_servo_whir.wav": makeCctvServoWhir,
    "bucket_lid_pop.wav": makeBucketLidPop,
    "trowel_scrape.wav": makeTrowelScrape,
    // Cinematic 3D Action & Industrial Foley (v14)
    "whoosh_flythrough.wav": makeWhooshFlythrough,
    "saw_metal_scrape.wav": makeSawMetalScrape,
    "train_chug_loop.wav": makeTrainChugLoop,
    "train_whistle.wav": makeTrainWhistle,
    "steam_hiss_anger.wav": makeSteamHissAnger,
    "newspaper_rustle.wav": makeNewspaperRustle,
    "coin_clink.wav": makeCoinClink,
    "metal_groan_tension.wav": makeMetalGroanTension,
    "rail_snap_buckle.wav": makeRailSnapBuckle,
    "explosion_fireball.wav": makeExplosionFireball,
    // 360 World Tour Environmental Foley (v15)
    "tunnel_echo_rumble.wav": makeTunnelEchoRumble,
    "river_rapids_rush.wav": makeRiverRapidsRush,
    "station_bell_clang.wav": makeStationBellClang,
    "wind_high_altitude.wav": makeWindHighAltitude,
    // Telegraph Chase & Emergency Brake Foley (v16)
    "morse_telegraph_tap.wav": makeMorseTelegraphTap,
    "electric_wire_zip.wav": makeElectricWireZip,
    "train_brake_screech.wav": makeTrainBrakeScreech,
    // Backward-compatible legacy aliases (upgraded to 44.1kHz rich DSP)
    "pop.wav": makePopBubble,
    "whoosh.wav": () => makeWhooshFast(0.30, 2600),
    "ding.wav": makeDingChord,
    "boing.wav": makeBoingSpring,
    "wind_ambient.wav": makeWindAmbient,
    "chuckle.wav": makeChuckle,
    // Soft procedural BGM tracks
    "bgm_curious_soft.wav": makeBgmCuriousSoft,
    "bgm_uplifting_soft.wav": makeBgmUpliftingSoft,
    "bgm_noir_mystery.wav": makeBgmNoirMystery,
    "bgm_brutal_groove.wav": makeBgmBrutalGroove,
    "bgm_tech_pulse.wav": makeBgmTechPulse,
    "bgm_upbeat_playful.wav": makeBgmUpbeatPlayful,
  };

  const workspaceRealSfxDir = resolve(projectRoot, "..", "..", "..", "..", "..", "assets", "sfx_real");
  const written: string[] = [];
  for (const [name, make] of Object.entries(generators)) {
    const filePath = join(sfxDir, name);
    const realOverride = join(workspaceRealSfxDir, name);
    if (existsSync(realOverride)) {
      copyFileSync(realOverride, filePath);
      written.push(`${name} (real_foley)`);
    } else if (needsUpgrade || !existsSync(filePath)) {
      writeFileSync(filePath, encodeMonoWav(make(), SFX_SAMPLE_RATE));
      written.push(name);
    }
  }

  if (needsUpgrade || !existsSync(markerPath)) {
    writeFileSync(
      markerPath,
      JSON.stringify({ version: SFX_VERSION, sampleRate: SFX_SAMPLE_RATE, updatedAt: new Date().toISOString() }, null, 2),
      "utf8",
    );
  }
  return written;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("generate-sfx.ts")) {
  const root = resolve(process.cwd());
  const created = ensureBuiltinSfx(root);
  console.log(created.length > 0 ? `Generated 44.1kHz SFX/BGM: ${created.join(", ")}` : "All 44.1kHz SFX/BGM already up to date.");
}
