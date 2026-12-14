#!/usr/bin/env python3
"""
Synthesizes an upbeat 120.000 BPM funky disco-pop track (exact 15 frames/beat @ 30fps)
and builds `src/generated/joget-props.json` for `JogetPreviewStage.tsx` (270f = 9.00s).
"""

import json
import math
from pathlib import Path

import numpy as np
from scipy.io import wavfile

WORKSPACE = Path(__file__).resolve().parent.parent
PROJ = WORKSPACE / ".agents" / "skills" / "stickman-video" / "assets" / "remotion-project"


def synth_funk_120bpm(out_wav: Path, duration_sec: float = 9.4, sr: int = 44100) -> None:
    n = int(round(duration_sec * sr))
    t = np.arange(n, dtype=np.float64) / sr
    mix = np.zeros(n, dtype=np.float64)
    rng = np.random.default_rng(42)

    beat_sec = 0.5  # exact 120.000 BPM -> 15.0 frames/beat @ 30fps!
    n_beats = int(duration_sec / beat_sec) + 1

    # 1. Punchy Disco 4-on-the-Floor Kick on every exact beat (0.0, 0.5, 1.0, ...)
    for b in range(n_beats):
        t0 = b * beat_sec
        if t0 >= 8.2:
            break  # clean hit & ring out after F240 (8.00s) finale!
        i0 = int(t0 * sr)
        klen = min(int(0.19 * sr), n - i0)
        if klen <= 0:
            continue
        kt = np.arange(klen) / sr
        freq = 52.0 + 135.0 * np.exp(-kt * 36.0)
        phase = 2.0 * np.pi * np.cumsum(freq) / sr
        env = np.exp(-kt * 16.0) * np.minimum(1.0, kt * 600.0)
        mix[i0:i0 + klen] += 0.58 * np.sin(phase) * env

    # 2. Crisp Handclap / Snare on beats 2 & 4 (0.5, 1.5, 2.5, ...)
    for b in range(1, n_beats, 2):
        t0 = b * beat_sec
        if t0 >= 8.0:
            break
        i0 = int(t0 * sr)
        slen = min(int(0.16 * sr), n - i0)
        if slen <= 0:
            continue
        st = np.arange(slen) / sr
        noise = rng.standard_normal(slen)
        # Multi-burst clap envelope + snare body
        clap_env = (
            np.exp(-st * 26.0)
            + 0.65 * np.exp(-np.maximum(0, st - 0.012) * 32.0) * (st >= 0.012)
            + 0.45 * np.exp(-np.maximum(0, st - 0.024) * 38.0) * (st >= 0.024)
        )
        body = np.sin(2 * np.pi * 210.0 * st) * np.exp(-st * 30.0)
        mix[i0:i0 + slen] += (0.24 * noise * clap_env + 0.16 * body)

    # 3. Shimmering Offbeat Disco Hi-Hat on every 1/8th offbeat (0.25, 0.75, 1.25, ...)
    for b in range(n_beats):
        t0 = b * beat_sec + 0.25
        if t0 >= 8.0:
            break
        i0 = int(t0 * sr)
        hlen = min(int(0.08 * sr), n - i0)
        if hlen <= 0:
            continue
        ht = np.arange(hlen) / sr
        noise = rng.standard_normal(hlen)
        # Simple high-pass via 1st difference
        hp = np.diff(noise, prepend=0.0)
        mix[i0:i0 + hlen] += 0.13 * hp * np.exp(-ht * 48.0)

    # 4. Groovy Funky Slap-Synth Bassline (16th-note pattern in E minor / Dorian)
    # Frequencies: E2=82.41, G2=98.00, A2=110.00, B2=123.47, D3=146.83, E3=164.81
    bass_pattern = [
        (0.00, 82.41, 0.22),
        (0.375, 82.41, 0.11),
        (0.50, 98.00, 0.18),
        (0.75, 110.00, 0.22),
        (1.00, 123.47, 0.22),
        (1.375, 110.00, 0.11),
        (1.50, 146.83, 0.18),
        (1.75, 164.81, 0.20),
    ]
    for bar in range(4):  # 4 bars = 0..8.0s
        for offset, freq, dur in bass_pattern:
            t0 = bar * 2.0 + offset
            i0 = int(t0 * sr)
            blen = min(int(dur * sr), n - i0)
            if blen <= 0:
                continue
            bt = np.arange(blen) / sr
            env = np.minimum(1.0, bt * 220.0) * np.exp(-bt * 7.5)
            wave = 0.65 * np.sin(2 * np.pi * freq * bt) + 0.28 * np.sin(2 * np.pi * freq * 2 * bt) + 0.12 * np.sin(2 * np.pi * freq * 3 * bt)
            mix[i0:i0 + blen] += 0.34 * wave * env

    # 5. Bright Retro Funk Rhodes Chord Stabs (Em7 -> A9 groove!)
    chords = [
        [329.63, 392.00, 493.88, 587.33],  # Em7
        [329.63, 440.00, 554.37, 659.25],  # A7/9
    ]
    stab_offsets = [0.25, 0.75, 1.375, 1.75]
    for bar in range(4):
        chord = chords[bar % 2]
        for off in stab_offsets:
            t0 = bar * 2.0 + off
            i0 = int(t0 * sr)
            clen = min(int(0.22 * sr), n - i0)
            if clen <= 0:
                continue
            ct = np.arange(clen) / sr
            env = np.minimum(1.0, ct * 250.0) * np.exp(-ct * 11.0)
            sig = np.zeros(clen)
            for f in chord:
                sig += np.sin(2 * np.pi * f * ct) + 0.25 * np.sin(2 * np.pi * f * 2 * ct) * np.exp(-ct * 22.0)
            mix[i0:i0 + clen] += 0.085 * sig * env

    # 6. Triumphant Finale Brass Hit + Sparkle Chime on EXACT 8.00s (F240!)
    i_fin = int(8.0 * sr)
    flen = min(int(1.3 * sr), n - i_fin)
    if flen > 0:
        ft = np.arange(flen) / sr
        env = np.minimum(1.0, ft * 180.0) * np.exp(-ft * 2.8)
        fin_chord = [164.81, 329.63, 415.30, 493.88, 659.25, 987.77]  # Bright E Major Finale!
        sig = np.zeros(flen)
        for f in fin_chord:
            sig += np.sin(2 * np.pi * f * ft) + 0.3 * np.sin(2 * np.pi * f * 2 * ft)
        mix[i_fin:i_fin + flen] += 0.14 * sig * env
        # High sparkle chime arpeggio
        for idx, cf in enumerate([1318.5, 1661.2, 1975.5, 2637.0]):
            ci = i_fin + int(idx * 0.055 * sr)
            cl = min(int(0.45 * sr), n - ci)
            if cl > 0:
                ct = np.arange(cl) / sr
                mix[ci:ci + cl] += 0.09 * np.sin(2 * np.pi * cf * ct) * np.exp(-ct * 8.0)

    # Soft limiter & normalize cleanly to -1 dBFS
    mix = np.tanh(mix * 1.15)
    peak = float(np.max(np.abs(mix))) + 1e-9
    pcm = np.int16(np.clip(mix / peak * 0.90, -1.0, 1.0) * 32767)
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(str(out_wav), sr, pcm)
    print(f"[joget] Wrote 120 BPM funk beat -> {out_wav} ({duration_sec:.2f}s)")


def main() -> None:
    bgm_path = PROJ / "public" / "sfx" / "bgm_joget_funk_120bpm.wav"
    synth_funk_120bpm(bgm_path, duration_sec=9.4)

    silent_wav = PROJ / "public" / "audio" / "joget_silent_9s.wav"
    silent_wav.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(str(silent_wav), 44100, np.zeros(int(9.0 * 44100), dtype=np.int16))

    props = {
        "title": "JogetSilidi",
        "language": "id",
        "aspectRatio": "9:16",
        "fps": 30,
        "totalFrames": 270,
        "skin": "rick_3d",
        "captionStyle": "none",
        "captionVariant": "clean_outline",
        "emphasisWords": [],
        "engineMode": "continuous_3d",
        "episodeStage": "joget_silidi_preview",
        "bgm": {
            "publicPath": "sfx/bgm_joget_funk_120bpm.wav",
            "volume": 0.85,
        },
        "scenes": [
            {
                "id": "joget_showcase_120bpm",
                "speaker": "narrator",
                "text": "",
                "cleanText": "",
                "emotionTags": [],
                "durationSec": 9.0,
                "durationInFrames": 270,
                "audioPublicPath": "audio/joget_silent_9s.wav",
                "sfxPublicPaths": [],
                "sfxEvents": [],
                "autoSfxEvents": [],
                "vfx": [],
                "visualCues": [],
                "words": [],
                "background": "office",
                "transitionIn": "none",
                "transitionOut": "none",
                "camera": {"movement": "push_in"},
                "characters": [{"id": "lidi", "position": {"x": 0.5, "y": 0.72}, "actions": ["idle"]}],
                "props": [],
                "voiceRms30Hz": [0] * 270,
            }
        ],
    }

    props_path = PROJ / "src" / "generated" / "joget-props.json"
    props_path.write_text(json.dumps(props, indent=2), encoding="utf-8")
    print(f"[joget] Wrote props -> {props_path}")


if __name__ == "__main__":
    main()
