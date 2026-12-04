"""Procedural 48kHz WAV Foley synthesizer for Blender Cinema episodes ($0, zero external audio assets)."""

import argparse
import os
import wave
import numpy as np

SR = 48000


def write_wav_mono(path, samples, sample_rate=SR):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    peak = float(np.max(np.abs(samples))) if len(samples) else 1.0
    if peak > 0.95:
        samples = samples * (0.92 / peak)
    pcm = np.clip(samples * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())
    return path


def make_morse_clicks(dur=3.5, seed=1880):
    n = int(SR * dur)
    sig = np.zeros(n, dtype=np.float64)
    rng = np.random.default_rng(seed)
    pattern = [
        (0.05, 0.055), (0.15, 0.055), (0.25, 0.145),
        (0.52, 0.055), (0.62, 0.145), (0.82, 0.055),
        (1.02, 0.055), (1.12, 0.055), (1.22, 0.055), (1.35, 0.160),
        (1.68, 0.145), (1.90, 0.055), (2.02, 0.145), (2.25, 0.055),
        (2.45, 0.055), (2.56, 0.055), (2.68, 0.155), (2.92, 0.055), (3.04, 0.140),
    ]
    for start, length in pattern:
        i0 = int(start * SR)
        i1 = min(n, int((start + length) * SR))
        if i1 <= i0:
            continue
        lt = np.arange(i1 - i0) / SR
        env = np.minimum(1.0, lt / 0.004) * np.minimum(1.0, (length - lt) / 0.008)
        tone = 0.55 * np.sin(2 * np.pi * 880.0 * lt) + 0.35 * np.sin(2 * np.pi * 1200.0 * lt)
        click = np.exp(-lt / 0.006) * rng.normal(0.0, 0.45, size=len(lt))
        sig[i0:i1] += env * tone + click * 0.55
    return sig * 0.85


def make_switch_clank(dur=0.8, seed=1881):
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    hit1 = np.exp(-t / 0.035) * (
        0.55 * np.sin(2 * np.pi * 145.0 * t)
        + 0.40 * np.sin(2 * np.pi * 312.0 * t)
        + 0.32 * np.sin(2 * np.pi * 685.0 * t)
        + 0.22 * np.sin(2 * np.pi * 1190.0 * t)
    )
    t2 = np.maximum(0.0, t - 0.11)
    mask2 = (t >= 0.11).astype(np.float64)
    hit2 = mask2 * np.exp(-t2 / 0.065) * (
        0.42 * np.sin(2 * np.pi * 220.0 * t2)
        + 0.36 * np.sin(2 * np.pi * 540.0 * t2)
        + 0.25 * np.sin(2 * np.pi * 1480.0 * t2)
    )
    burst = (np.exp(-t / 0.015) + mask2 * 0.7 * np.exp(-t2 / 0.018)) * rng.normal(0.0, 0.38, size=n)
    fade = np.minimum(1.0, (dur - t) / 0.06)
    return (hit1 + hit2 + burst) * fade * 0.90


def make_steam_hiss(dur=2.2, seed=1882):
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, 1.0, size=n)
    hp1 = np.diff(noise, prepend=noise[0])
    hp2 = np.diff(hp1, prepend=hp1[0])
    steam = 0.55 * hp1 + 0.35 * hp2 + 0.18 * noise
    env = (
        np.minimum(1.0, t / 0.08)
        * (0.85 * np.exp(-t / 0.75) + 0.25 * np.exp(-np.maximum(0.0, t - 0.35) / 0.55))
        * np.minimum(1.0, (dur - t) / 0.18)
    )
    mod = 0.78 + 0.22 * np.sin(2 * np.pi * 5.2 * t)
    return steam * env * mod * 0.42


def make_tunnel_echo_rumble(dur=3.2, seed=1883):
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, 1.0, size=n)
    k = 48
    low = np.convolve(noise, np.ones(k) / k, mode="same")
    low2 = np.convolve(low, np.ones(k) / k, mode="same")
    clack = np.zeros(n, dtype=np.float64)
    for beat in np.arange(0.12, dur - 0.15, 0.22):
        idx = int(beat * SR)
        m = min(n - idx, int(0.09 * SR))
        if m > 0:
            lt = np.arange(m) / SR
            clack[idx:idx + m] += np.exp(-lt / 0.025) * (
                0.4 * np.sin(2 * np.pi * 88.0 * lt) + 0.25 * np.sin(2 * np.pi * 165.0 * lt)
            )
    sub = 0.32 * np.sin(2 * np.pi * 54.0 * t + 0.4 * np.sin(2 * np.pi * 2.1 * t))
    dry = 1.65 * low2 + 0.45 * clack + sub
    wet = dry.copy()
    for delay_s, gain in [(0.065, 0.45), (0.145, 0.30), (0.260, 0.18)]:
        d = int(delay_s * SR)
        if d < n:
            wet[d:] += dry[:n - d] * gain
    env = np.minimum(1.0, t / 0.22) * np.minimum(1.0, (dur - t) / 0.28)
    return wet * env * 0.75


def generate_standard_rail_foley(out_dir):
    files = {
        "morse_clicks.wav": make_morse_clicks(3.5),
        "switch_clank.wav": make_switch_clank(0.8),
        "steam_hiss.wav": make_steam_hiss(2.2),
        "tunnel_echo_rumble.wav": make_tunnel_echo_rumble(3.2),
    }
    written = []
    for name, sig in files.items():
        p = write_wav_mono(os.path.join(out_dir, name), sig)
        written.append(p)
        print(f"FOLEY_SAVED: {p} ({len(sig) / SR:.2f}s)")
    return written


def main():
    parser = argparse.ArgumentParser(description="Generate procedural 48kHz Foley WAV assets.")
    parser.add_argument("--out-dir", required=True, help="Output directory for generated WAV files.")
    args = parser.parse_args()
    generate_standard_rail_foley(args.out_dir)


if __name__ == "__main__":
    main()
