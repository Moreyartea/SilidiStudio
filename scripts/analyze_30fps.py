#!/usr/bin/env python3
"""
SilidiStudio — 30 FPS Quantitative Reverse-Engineering Analyzer (Fase 1)
Extracts native 30 FPS frames & 44.1kHz WAV audio from reference videos in ./Referensi/
and measures frame-to-frame:
  1. Camera & dense optical flow (static vs moving, push-in/pull-out/glide/pan/whip-pan, velocity)
  2. Transitions & shot segmentation (hard cuts, linear short dissolves in exact frames, whip-pan blur)
  3. Character motion (camera-compensated snap vs freeze/hold runs, outline flicker/stability)
  4. Color & lighting (dominant HEX, shadow tint RGB/HEX, highlight tint, luma/sat/warmth, shifts)
  5. Audio (ffmpeg + scipy + numpy: voice RMS envelope, silence gaps ms, SFX transients/sec, LUFS/dB delta)
  6. Subtitle tracking (y=55%-85% bbox tracking across ALL frames, Y %, font px, word duration, sync ms)

Usage:
  python scripts/analyze_30fps.py --index 1
  python scripts/analyze_30fps.py --video "Referensi/The Job Nobody Wants in Japan [1080x1920].mp4" --slug job_nobody_wants_japan
"""

import argparse
import json
import math
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, find_peaks, hilbert, sosfiltfilt

WORKSPACE_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_REF_DIR = WORKSPACE_ROOT / "Referensi"
FALLBACK_REF_DIR = WORKSPACE_ROOT / "refs" / "ricks-clips"
ANALYSIS_DIR = WORKSPACE_ROOT / "analysis"


def run_cmd(cmd: List[str], capture: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


def slugify_filename(name: str) -> str:
    stem = Path(name).stem
    stem = re.sub(r"\[[^\]]*\]", "", stem).strip().lower()
    stem = re.sub(r"[^a-z0-9]+", "_", stem).strip("_")
    return stem or "video"


def resolve_video_path(args: argparse.Namespace) -> Tuple[Path, str]:
    ref_dir = DEFAULT_REF_DIR if DEFAULT_REF_DIR.exists() else FALLBACK_REF_DIR
    if args.video:
        p = Path(args.video)
        if not p.is_absolute():
            p = WORKSPACE_ROOT / p
        if not p.exists():
            raise FileNotFoundError(f"Video not found: {p}")
        slug = args.slug or slugify_filename(p.name)
        return p, slug

    # Try progress.json first for consistent slug mapping
    progress_path = ANALYSIS_DIR / "progress.json"
    if args.index is not None and progress_path.exists():
        prog = json.loads(progress_path.read_text(encoding="utf-8"))
        vids = prog.get("phases", {}).get("phase_1_quantitative_30fps", {}).get("videos", [])
        for v in vids:
            if v.get("index") == args.index:
                p = ref_dir / v["filename"]
                if p.exists():
                    return p, args.slug or v["slug"]

    mp4s = sorted(ref_dir.glob("*.mp4"))
    if not mp4s:
        raise FileNotFoundError(f"No MP4 files found in {ref_dir}")
    idx = (args.index or 1) - 1
    if idx < 0 or idx >= len(mp4s):
        raise IndexError(f"Video index {args.index} out of range (1..{len(mp4s)})")
    p = mp4s[idx]
    return p, args.slug or slugify_filename(p.name)


def probe_video(video_path: Path) -> Dict[str, Any]:
    res = run_cmd([
        "ffprobe", "-v", "error", "-show_entries",
        "stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,nb_frames,duration,sample_rate,channels",
        "-show_entries", "format=duration,bit_rate,size",
        "-of", "json", str(video_path)
    ])
    data = json.loads(res.stdout)
    vstream = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), {})
    astream = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), {})
    r_fps = vstream.get("r_frame_rate", "30/1")
    num, den = (int(x) for x in r_fps.split("/")) if "/" in r_fps else (int(float(r_fps)), 1)
    fps = num / max(1, den)
    return {
        "filename": video_path.name,
        "path": str(video_path),
        "width": int(vstream.get("width", 1080)),
        "height": int(vstream.get("height", 1920)),
        "fps": round(fps, 4),
        "nb_frames_header": int(vstream.get("nb_frames", 0) or 0),
        "duration_sec": round(float(data.get("format", {}).get("duration", 0) or 0), 4),
        "video_codec": vstream.get("codec_name", ""),
        "audio_codec": astream.get("codec_name", ""),
        "audio_sample_rate": int(astream.get("sample_rate", 44100) or 44100),
        "audio_channels": int(astream.get("channels", 2) or 2),
    }


def extract_frames_and_audio(video_path: Path, slug: str, fps: float, force: bool = False) -> Tuple[Path, Path, List[Path]]:
    frames_dir = ANALYSIS_DIR / "frames" / slug
    audio_dir = ANALYSIS_DIR / "audio"
    frames_dir.mkdir(parents=True, exist_ok=True)
    audio_dir.mkdir(parents=True, exist_ok=True)
    wav_path = audio_dir / f"{slug}.wav"

    existing = sorted(frames_dir.glob("frame_*.jpg"))
    if force or len(existing) == 0:
        if force:
            for f in existing:
                f.unlink()
        print(f"[extract] Extracting native {fps} FPS frames -> {frames_dir}")
        res = run_cmd([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(video_path),
            "-fps_mode", "passthrough",
            "-q:v", "2",
            str(frames_dir / "frame_%05d.jpg")
        ])
        if res.returncode != 0:
            raise RuntimeError(f"ffmpeg frame extract failed: {res.stderr}")
        existing = sorted(frames_dir.glob("frame_*.jpg"))
    else:
        print(f"[extract] Reusing {len(existing)} existing frames in {frames_dir}")

    if force or not wav_path.exists():
        print(f"[extract] Extracting 44.1kHz mono WAV -> {wav_path}")
        res = run_cmd([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(video_path),
            "-vn", "-ac", "1", "-ar", "44100", "-acodec", "pcm_s16le",
            str(wav_path)
        ])
        if res.returncode != 0:
            raise RuntimeError(f"ffmpeg audio extract failed: {res.stderr}")
    else:
        print(f"[extract] Reusing existing WAV: {wav_path}")

    return frames_dir, wav_path, existing


def rgb_to_hex(rgb: Tuple[float, float, float]) -> str:
    r, g, b = [max(0, min(255, int(round(c)))) for c in rgb]
    return f"#{r:02x}{g:02x}{b:02x}"


def fmt_tc(frame_idx: int, fps: float) -> str:
    sec = frame_idx / max(1e-6, fps)
    m = int(sec // 60)
    s = sec - m * 60
    return f"{m:02d}:{s:06.3f}"


def analyze_audio(video_path: Path, wav_path: Path, fps: float, n_frames: int) -> Dict[str, Any]:
    print("[audio] Analyzing loudness, voice RMS envelope, silence gaps, and SFX transients...")
    # 1. FFmpeg loudnorm measurement (LUFS, LRA, True Peak)
    ln_res = run_cmd([
        "ffmpeg", "-hide_banner", "-i", str(video_path),
        "-af", "loudnorm=I=-14:TP=-1.0:LRA=11:print_format=json",
        "-f", "null", "-"
    ])
    loudnorm_stats: Dict[str, Optional[float]] = {
        "integrated_lufs": None,
        "true_peak_dbtp": None,
        "lra_lu": None,
        "threshold_lufs": None,
    }
    m = re.search(r'\{[^{}]*"input_i"[^{}]*\}', ln_res.stderr, re.S)
    if m:
        try:
            d = json.loads(m.group(0))
            loudnorm_stats = {
                "integrated_lufs": round(float(d["input_i"]), 2),
                "true_peak_dbtp": round(float(d["input_tp"]), 2),
                "lra_lu": round(float(d["input_lra"]), 2),
                "threshold_lufs": round(float(d["input_thresh"]), 2),
            }
        except Exception:
            pass

    sr, data = wavfile.read(str(wav_path))
    if data.ndim > 1:
        data = data.mean(axis=1)
    y = data.astype(np.float64) / 32768.0
    duration_sec = len(y) / sr

    # Band-pass filters via Butterworth SOS
    # Voice core band: 250 - 3400 Hz
    sos_voice = butter(4, [250, 3400], btype="bandpass", fs=sr, output="sos")
    y_voice = sosfiltfilt(sos_voice, y)

    # SFX transient high band (>3800 Hz) + sub-bass impact (<180 Hz)
    sos_high = butter(4, 3800, btype="highpass", fs=sr, output="sos")
    sos_sub = butter(4, 180, btype="lowpass", fs=sr, output="sos")
    y_high = sosfiltfilt(sos_high, y)
    y_sub = sosfiltfilt(sos_sub, y)

    # 10 ms windows for fine envelope & silence gap measurement
    hop_ms = 10.0
    hop_samp = int(round(sr * hop_ms / 1000.0))
    win_samp = int(round(sr * 25.0 / 1000.0))
    n_wins = max(1, (len(y) - win_samp) // hop_samp + 1)

    rms_full = np.zeros(n_wins, dtype=np.float64)
    rms_voice = np.zeros(n_wins, dtype=np.float64)
    rms_high = np.zeros(n_wins, dtype=np.float64)
    rms_sub = np.zeros(n_wins, dtype=np.float64)

    for i in range(n_wins):
        s0 = i * hop_samp
        s1 = s0 + win_samp
        rms_full[i] = math.sqrt(float(np.mean(y[s0:s1] ** 2)) + 1e-12)
        rms_voice[i] = math.sqrt(float(np.mean(y_voice[s0:s1] ** 2)) + 1e-12)
        rms_high[i] = math.sqrt(float(np.mean(y_high[s0:s1] ** 2)) + 1e-12)
        rms_sub[i] = math.sqrt(float(np.mean(y_sub[s0:s1] ** 2)) + 1e-12)

    db_full = 20.0 * np.log10(rms_full + 1e-9)
    db_voice = 20.0 * np.log10(rms_voice + 1e-9)
    db_high = 20.0 * np.log10(rms_high + 1e-9)
    db_sub = 20.0 * np.log10(rms_sub + 1e-9)

    # Frame-aligned (30 Hz) voice RMS for subtitle sync & cross-referencing
    frame_voice_db = []
    frame_full_db = []
    samp_per_frame = sr / fps
    for f_idx in range(n_frames):
        s0 = int(f_idx * samp_per_frame)
        s1 = min(len(y), int((f_idx + 1) * samp_per_frame))
        if s1 <= s0:
            frame_voice_db.append(-90.0)
            frame_full_db.append(-90.0)
        else:
            rv = math.sqrt(float(np.mean(y_voice[s0:s1] ** 2)) + 1e-12)
            rf = math.sqrt(float(np.mean(y[s0:s1] ** 2)) + 1e-12)
            frame_voice_db.append(round(float(20.0 * np.log10(rv + 1e-9)), 2))
            frame_full_db.append(round(float(20.0 * np.log10(rf + 1e-9)), 2))

    # Adaptive voice activity threshold: p85 of voice dB minus 18 dB (clamped between -42 and -24 dB)
    voice_p85 = float(np.percentile(db_voice, 85))
    voice_p50 = float(np.percentile(db_voice, 50))
    voice_thresh_db = max(-42.0, min(-22.0, voice_p85 - 18.0))
    is_voice = db_voice >= voice_thresh_db

    # Silence / non-voice gaps (>= 60 ms)
    gaps_ms: List[Dict[str, Any]] = []
    in_gap = False
    gap_start = 0
    for i, active in enumerate(is_voice):
        if not active and not in_gap:
            in_gap = True
            gap_start = i
        elif active and in_gap:
            in_gap = False
            dur_ms = (i - gap_start) * hop_ms
            if dur_ms >= 60.0:
                gaps_ms.append({
                    "start_sec": round(gap_start * hop_ms / 1000.0, 3),
                    "end_sec": round(i * hop_ms / 1000.0, 3),
                    "duration_ms": round(dur_ms, 1),
                    "bg_rms_db": round(float(np.median(db_full[gap_start:i])), 2),
                })
    if in_gap:
        dur_ms = (len(is_voice) - gap_start) * hop_ms
        if dur_ms >= 60.0:
            gaps_ms.append({
                "start_sec": round(gap_start * hop_ms / 1000.0, 3),
                "end_sec": round(len(is_voice) * hop_ms / 1000.0, 3),
                "duration_ms": round(dur_ms, 1),
                "bg_rms_db": round(float(np.median(db_full[gap_start:])), 2),
            })

    gap_durs = [g["duration_ms"] for g in gaps_ms]

    # Voice onset detection (rising edges of voice RMS for syllable/word sync)
    dv = np.diff(db_voice, prepend=db_voice[0])
    onset_peaks, _ = find_peaks(dv, height=3.5, distance=int(110 / hop_ms))
    voice_onset_ms = [round(float(idx * hop_ms), 1) for idx in onset_peaks if db_voice[min(len(db_voice) - 1, idx + 2)] > voice_thresh_db]

    # SFX transient detection:
    # Combine positive derivative of high-band dB and sub-bass dB + full-band sharp energy jumps
    d_high = np.maximum(0.0, np.diff(db_high, prepend=db_high[0]))
    d_sub = np.maximum(0.0, np.diff(db_sub, prepend=db_sub[0]))
    # Normalize transient novelty curve
    sfx_novelty = d_high * (rms_high > np.percentile(rms_high, 55)) + 1.15 * d_sub * (rms_sub > np.percentile(rms_sub, 60))
    # Also flag sub-bass/high spikes where ratio to voice is elevated (clear whoosh/boom/pop)
    sfx_peaks, props = find_peaks(sfx_novelty, height=5.5, distance=int(180 / hop_ms), prominence=3.5)
    sfx_events = []
    for p_idx in sfx_peaks:
        t_sec = round(float(p_idx * hop_ms / 1000.0), 3)
        f_idx = int(round(t_sec * fps))
        # Classify rough type by band energy
        e_sub = float(db_sub[p_idx])
        e_hi = float(db_high[p_idx])
        kind = "sub_impact_or_whoosh" if e_sub > e_hi + 2.0 else ("high_pop_or_click" if e_hi > e_sub + 4.0 else "broadband_sfx")
        sfx_events.append({
            "sec": t_sec,
            "frame": f_idx,
            "tc": fmt_tc(f_idx, fps),
            "novelty": round(float(sfx_novelty[p_idx]), 2),
            "full_db": round(float(db_full[p_idx]), 2),
            "sub_db": round(e_sub, 2),
            "high_db": round(e_hi, 2),
            "kind": kind,
        })

    # Dynamic range & dB deltas
    active_voice_db = db_voice[is_voice]
    non_voice_full_db = db_full[~is_voice]
    voice_median_db = float(np.median(active_voice_db)) if len(active_voice_db) else -60.0
    voice_p90_db = float(np.percentile(active_voice_db, 90)) if len(active_voice_db) else -60.0
    bg_median_db = float(np.median(non_voice_full_db)) if len(non_voice_full_db) else -60.0
    sfx_peak_median_db = float(np.median([e["full_db"] for e in sfx_events])) if sfx_events else -60.0
    sfx_peak_p90_db = float(np.percentile([e["full_db"] for e in sfx_events], 90)) if sfx_events else -60.0

    # Rough syllable/word speaking rate from speech-envelope modulation peaks
    syll_peaks, _ = find_peaks(rms_voice, height=float(np.percentile(rms_voice, 45)), distance=int(130 / hop_ms), prominence=float(np.percentile(rms_voice, 35) * 0.35))
    est_syllables_per_sec = len(syll_peaks) / max(1e-3, duration_sec)

    return {
        "duration_sec": round(duration_sec, 3),
        "sample_rate": sr,
        "loudnorm": loudnorm_stats,
        "voice_activity": {
            "threshold_db": round(voice_thresh_db, 2),
            "active_pct": round(float(np.mean(is_voice) * 100.0), 2),
            "voice_median_db": round(voice_median_db, 2),
            "voice_p90_db": round(voice_p90_db, 2),
            "bg_non_voice_median_db": round(bg_median_db, 2),
            "vocal_over_bg_delta_db": round(voice_median_db - bg_median_db, 2),
            "est_syllables_per_sec": round(est_syllables_per_sec, 2),
            "voice_onset_count": len(voice_onset_ms),
        },
        "silence_gaps": {
            "count_ge_60ms": len(gaps_ms),
            "total_silence_pct": round(float(np.mean(~is_voice) * 100.0), 2),
            "mean_ms": round(float(np.mean(gap_durs)), 1) if gap_durs else 0.0,
            "median_ms": round(float(np.median(gap_durs)), 1) if gap_durs else 0.0,
            "p90_ms": round(float(np.percentile(gap_durs, 90)), 1) if gap_durs else 0.0,
            "max_ms": round(float(np.max(gap_durs)), 1) if gap_durs else 0.0,
            "longest_gaps": sorted(gaps_ms, key=lambda x: -x["duration_ms"])[:10],
        },
        "sfx_transients": {
            "count": len(sfx_events),
            "peaks_per_sec": round(len(sfx_events) / max(1e-3, duration_sec), 3),
            "sfx_peak_median_db": round(sfx_peak_median_db, 2),
            "sfx_peak_p90_db": round(sfx_peak_p90_db, 2),
            "vocal_vs_sfx_peak_delta_db": round(voice_median_db - sfx_peak_median_db, 2),
            "top_events": sorted(sfx_events, key=lambda x: -x["novelty"])[:25],
            "all_event_frames": [e["frame"] for e in sfx_events],
        },
        "voice_onset_ms": voice_onset_ms,
        "frame_voice_db_30hz": frame_voice_db,
        "frame_full_db_30hz": frame_full_db,
    }


def detect_subtitle_on_frame(bgr_full: np.ndarray, y_lo_pct: float = 0.55, y_hi_pct: float = 0.85) -> Dict[str, Any]:
    """
    Detect outlined subtitle text inside y in [y_lo_pct, y_hi_pct] of 1080x1920 frame.
    Works on white or brightly colored (yellow/green/cyan) text with thick dark outline/shadow.
    Returns bbox, Y%, estimated glyph height px, and downsampled binary signature for word-change tracking.
    """
    h, w = bgr_full.shape[:2]
    y0 = int(round(h * y_lo_pct))
    y1 = int(round(h * y_hi_pct))
    x0 = int(round(w * 0.06))
    x1 = int(round(w * 0.94))
    roi = bgr_full[y0:y1, x0:x1]

    # Downscale ROI by 2x for fast, noise-free morphological outline verification (475x288)
    roi_s = cv2.resize(roi, (roi.shape[1] // 2, roi.shape[0] // 2), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(roi_s, cv2.COLOR_BGR2HSV)
    H, S, V = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]

    # Core text pixels: pure bright white OR bright yellow/gold/lime/cyan caption highlight
    white_core = (V >= 225) & (S <= 55)
    yellow_core = (V >= 210) & (S >= 110) & (H >= 15) & (H <= 42)
    green_core = (V >= 195) & (S >= 110) & (H >= 42) & (H <= 85)
    core = (white_core | yellow_core | green_core).astype(np.uint8) * 255

    # Dark outline/drop-shadow ring around captions
    dark_ink = (V <= 52).astype(np.uint8) * 255
    k_ring = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))
    dark_near = cv2.dilate(dark_ink, k_ring, iterations=1)

    # A valid subtitle glyph pixel is bright core surrounded/backed by dark stroke
    outlined = cv2.bitwise_and(core, dark_near)

    # Clean tiny noise and filter connected components by realistic glyph size
    k_open = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
    outlined = cv2.morphologyEx(outlined, cv2.MORPH_OPEN, k_open)

    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(outlined, connectivity=8)
    valid_mask = np.zeros_like(outlined)
    rh, rw = outlined.shape

    for lbl in range(1, num_labels):
        cx, cy, cw, ch, area = stats[lbl]
        # In 2x downscaled space (540x960 equiv), a single letter is roughly height 14..90 px, width 4..120 px
        if ch < 12 or ch > 95 or cw < 3 or cw > rw * 0.85 or area < 35:
            continue
        # Reject huge flat bright blobs (fill ratio > 0.88 and large width)
        fill = area / max(1.0, cw * ch)
        if fill > 0.88 and cw > 45 and ch > 45:
            continue
        # Check dark stroke density immediately around this component's bbox
        bx0 = max(0, cx - 6)
        by0 = max(0, cy - 6)
        bx1 = min(rw, cx + cw + 6)
        by1 = min(rh, cy + ch + 6)
        ring_dark_ratio = float(np.mean(dark_ink[by0:by1, bx0:bx1] > 0))
        if ring_dark_ratio < 0.14:
            continue
        valid_mask[labels == lbl] = 255

    # Group surviving glyph components horizontally to keep main centered subtitle band
    ys, xs = np.where(valid_mask > 0)
    if len(xs) < 120:
        return {"present": False, "mask_small": None}

    # Find dominant horizontal text band via row projection
    row_counts = np.sum(valid_mask > 0, axis=1)
    # Smooth row projection
    row_smooth = np.convolve(row_counts, np.ones(15) / 15.0, mode="same")
    peak_y = int(np.argmax(row_smooth))
    # Keep components within +/- 65 downscaled px (= +/- 130 full px) of peak_y
    band_y0 = max(0, peak_y - 68)
    band_y1 = min(rh, peak_y + 68)
    band_mask = np.zeros_like(valid_mask)
    band_mask[band_y0:band_y1, :] = valid_mask[band_y0:band_y1, :]

    ys, xs = np.where(band_mask > 0)
    if len(xs) < 120:
        return {"present": False, "mask_small": None}

    # Measure individual glyph component heights in the band for accurate font px estimate
    n2, l2, st2, _ = cv2.connectedComponentsWithStats(band_mask, connectivity=8)
    comp_heights = [int(st2[i, cv2.CC_STAT_HEIGHT] * 2) for i in range(1, n2) if st2[i, cv2.CC_STAT_AREA] >= 35]
    if len(comp_heights) < 2:
        return {"present": False, "mask_small": None}

    bx0_s, bx1_s = int(xs.min()), int(xs.max())
    by0_s, by1_s = int(ys.min()), int(ys.max())
    full_x0 = x0 + bx0_s * 2
    full_x1 = x0 + bx1_s * 2
    full_y0 = y0 + by0_s * 2
    full_y1 = y0 + by1_s * 2

    # Require reasonably centered caption box (center X within 20%..80% of frame width)
    center_x_pct = ((full_x0 + full_x1) * 0.5) / w
    if center_x_pct < 0.18 or center_x_pct > 0.82:
        return {"present": False, "mask_small": None}

    # Small binary signature (96x32) for fast IoU comparison between consecutive frames
    sig = cv2.resize(band_mask, (96, 32), interpolation=cv2.INTER_AREA) > 40

    # Detect whether highlighted color (yellow/green) is present in this caption
    band_yellow = float(np.sum((band_mask > 0) & yellow_core)) / max(1, len(xs))
    band_green = float(np.sum((band_mask > 0) & green_core)) / max(1, len(xs))

    return {
        "present": True,
        "bbox": [full_x0, full_y0, full_x1, full_y1],
        "y_top_pct": round(full_y0 / h * 100.0, 2),
        "y_center_pct": round(((full_y0 + full_y1) * 0.5) / h * 100.0, 2),
        "y_bottom_pct": round(full_y1 / h * 100.0, 2),
        "box_height_px": full_y1 - full_y0,
        "box_width_px": full_x1 - full_x0,
        "glyph_height_px": int(round(float(np.percentile(comp_heights, 80)))),
        "yellow_ratio": round(band_yellow, 3),
        "green_ratio": round(band_green, 3),
        "area_px": int(len(xs) * 4),
        "mask_small": sig,
    }


def analyze_video_frames(frame_paths: List[Path], fps: float, audio_data: Dict[str, Any]) -> Dict[str, Any]:
    n = len(frame_paths)
    print(f"[video] Analyzing all {n} frames at native {fps} FPS...")
    t_start = time.time()

    # Downscaled working size for optical flow & shot analysis (270x480 = 1/4 of 1080x1920)
    fw, fh = 270, 480
    # Subtitle exclusion mask in flow coordinates (y = 55%..85%, x = 10%..90%)
    flow_valid_mask = np.ones((fh, fw), dtype=bool)
    flow_valid_mask[int(fh * 0.55):int(fh * 0.85), int(fw * 0.10):int(fw * 0.90)] = False

    # Precompute normalized grid for push-in/pull-out divergence regression
    gy, gx = np.mgrid[0:fh, 0:fw].astype(np.float32)
    rx = (gx - fw * 0.5) / (fw * 0.5)
    ry = (gy - fh * 0.5) / (fh * 0.5)
    r2_mask = (rx[flow_valid_mask] ** 2 + ry[flow_valid_mask] ** 2)
    r2_denom = float(np.sum(r2_mask)) + 1e-6

    # Per-frame arrays
    hist_dists = np.zeros(n, dtype=np.float32)
    mae_diffs = np.zeros(n, dtype=np.float32)
    flow_mag_med = np.zeros(n, dtype=np.float32)
    flow_dx = np.zeros(n, dtype=np.float32)
    flow_dy = np.zeros(n, dtype=np.float32)
    flow_div = np.zeros(n, dtype=np.float32)     # >0 push-in / zoom-in, <0 pull-out
    flow_curl = np.zeros(n, dtype=np.float32)    # rotation
    sharpness = np.zeros(n, dtype=np.float32)    # Laplacian variance
    grad_aniso = np.zeros(n, dtype=np.float32)   # directional blur indicator |gx| vs |gy|
    fg_resid = np.zeros(n, dtype=np.float32)     # camera-compensated foreground change
    outline_flicker = np.zeros(n, dtype=np.float32)

    # Color/lighting per frame
    luma_mean = np.zeros(n, dtype=np.float32)
    sat_mean = np.zeros(n, dtype=np.float32)
    warmth = np.zeros(n, dtype=np.float32)
    shadow_rgb_list: List[np.ndarray] = []
    highlight_rgb_list: List[np.ndarray] = []
    palette_samples: List[np.ndarray] = []

    # Keep lightweight RGB thumbnails (90x160) in memory for exact dissolve linear-blend verification!
    thumbs = np.zeros((n, 160, 90, 3), dtype=np.float32)

    # Subtitle tracking per frame
    sub_records: List[Dict[str, Any]] = []
    prev_sub_mask: Optional[np.ndarray] = None
    sub_changes: List[Dict[str, Any]] = []

    prev_gray: Optional[np.ndarray] = None
    prev_bgr_s: Optional[np.ndarray] = None
    prev_hist: Optional[np.ndarray] = None
    prev_ink: Optional[np.ndarray] = None

    for idx, fpath in enumerate(frame_paths):
        bgr = cv2.imread(str(fpath))
        if bgr is None:
            raise RuntimeError(f"Failed to read frame {fpath}")

        # 1. Subtitle tracking on full resolution frame
        sub = detect_subtitle_on_frame(bgr, 0.55, 0.85)
        mask_small = sub.pop("mask_small")
        sub["frame"] = idx
        if sub["present"]:
            if prev_sub_mask is None:
                sub["change"] = True
                sub["iou_prev"] = 0.0
                sub_changes.append({"frame": idx, "sec": round(idx / fps, 3), "type": "appear", "y_center_pct": sub["y_center_pct"], "glyph_height_px": sub["glyph_height_px"]})
            else:
                inter = float(np.sum(mask_small & prev_sub_mask))
                union = float(np.sum(mask_small | prev_sub_mask)) + 1e-6
                iou = inter / union
                sub["iou_prev"] = round(iou, 3)
                # Word change if IoU drops below 0.62
                if iou < 0.62:
                    sub["change"] = True
                    sub_changes.append({"frame": idx, "sec": round(idx / fps, 3), "type": "word_change", "iou": round(iou, 3), "y_center_pct": sub["y_center_pct"], "glyph_height_px": sub["glyph_height_px"]})
                else:
                    sub["change"] = False
            prev_sub_mask = mask_small
        else:
            sub["change"] = False
            sub["iou_prev"] = 0.0
            prev_sub_mask = None
        sub_records.append(sub)

        # 2. Downscaled buffers
        bgr_s = cv2.resize(bgr, (fw, fh), interpolation=cv2.INTER_AREA)
        gray = cv2.cvtColor(bgr_s, cv2.COLOR_BGR2GRAY)
        hsv_s = cv2.cvtColor(bgr_s, cv2.COLOR_BGR2HSV)
        thumbs[idx] = cv2.resize(bgr_s, (90, 160), interpolation=cv2.INTER_AREA).astype(np.float32)

        # Sharpness & directional gradient anisotropy (on non-subtitle area)
        lap = cv2.Laplacian(gray, cv2.CV_32F)
        sharpness[idx] = float(np.var(lap[flow_valid_mask]))
        gx_img = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
        gy_img = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
        mx = float(np.mean(np.abs(gx_img[flow_valid_mask]))) + 1e-5
        my = float(np.mean(np.abs(gy_img[flow_valid_mask]))) + 1e-5
        # Anisotropy > 1 means vertical edges stronger (vertical blur? actually horizontal motion blur smears vertical edges so |gx| drops while |gy| stays -> my/mx > 1!)
        grad_aniso[idx] = float(max(mx / my, my / mx))

        # Color & lighting metrics (masking out subtitle band)
        valid_bgr = bgr_s[flow_valid_mask]
        valid_hsv = hsv_s[flow_valid_mask]
        luma_mean[idx] = float(np.mean(valid_hsv[:, 2]))
        sat_mean[idx] = float(np.mean(valid_hsv[:, 1]))
        b_m, g_m, r_m = np.mean(valid_bgr, axis=0)
        warmth[idx] = float((r_m - b_m) / (r_m + b_m + 1.0))

        # Shadow tint (luma 18..78, excluding pure black ink strokes) & Highlight tint (luma 185..245)
        v_col = valid_hsv[:, 2]
        sh_mask = (v_col >= 18) & (v_col <= 78)
        hi_mask = (v_col >= 185) & (v_col <= 245)
        if np.sum(sh_mask) > 50:
            sh_bgr = np.median(valid_bgr[sh_mask], axis=0)
            shadow_rgb_list.append(sh_bgr[::-1])  # RGB
        else:
            shadow_rgb_list.append(np.array([r_m, g_m, b_m], dtype=np.float32))
        if np.sum(hi_mask) > 50:
            hi_bgr = np.median(valid_bgr[hi_mask], axis=0)
            highlight_rgb_list.append(hi_bgr[::-1])
        else:
            highlight_rgb_list.append(np.array([r_m, g_m, b_m], dtype=np.float32))

        if idx % 6 == 0:
            # Sample 400 random pixels for dominant palette
            step = max(1, len(valid_bgr) // 400)
            palette_samples.append(valid_bgr[::step, ::-1])  # RGB

        # Histogram for shot cut detection (masking subtitle zone)
        h_mask = (flow_valid_mask.astype(np.uint8) * 255)
        hist = cv2.calcHist([hsv_s], [0, 1], h_mask, [24, 16], [0, 180, 0, 256])
        cv2.normalize(hist, hist, 0, 1, cv2.NORM_MINMAX)

        # Dark ink outline mask (for outline stability)
        edges = cv2.Canny(gray, 70, 170)
        ink_mask = ((gray < 65) & (edges > 0) & flow_valid_mask)

        if prev_gray is not None and prev_bgr_s is not None and prev_hist is not None:
            hist_dists[idx] = float(cv2.compareHist(prev_hist, hist, cv2.HISTCMP_BHATTACHARYYA))
            diff_abs = np.abs(bgr_s.astype(np.float32) - prev_bgr_s.astype(np.float32))
            mae_diffs[idx] = float(np.mean(diff_abs[flow_valid_mask]))

            # Dense optical flow (Farneback)
            flow = cv2.calcOpticalFlowFarneback(
                prev_gray, gray, None,
                pyr_scale=0.5, levels=3, winsize=13, iterations=2, poly_n=5, poly_sigma=1.1, flags=0
            )
            u = flow[:, :, 0][flow_valid_mask]
            v = flow[:, :, 1][flow_valid_mask]
            mag = np.sqrt(u * u + v * v)
            # Scale flow to 1080x1920 pixel units (x4)
            flow_mag_med[idx] = float(np.median(mag) * 4.0)
            med_dx = float(np.median(u))
            med_dy = float(np.median(v))
            flow_dx[idx] = med_dx * 4.0
            flow_dy[idx] = med_dy * 4.0

            # Radial divergence around center after removing global pan
            du = u - med_dx
            dv = v - med_dy
            rx_v = rx[flow_valid_mask]
            ry_v = ry[flow_valid_mask]
            div = float(np.sum(du * rx_v + dv * ry_v) / r2_denom) * 4.0
            curl = float(np.sum(-du * ry_v + dv * rx_v) / r2_denom) * 4.0
            flow_div[idx] = div
            flow_curl[idx] = curl

            # Camera-compensated foreground residual (character zone: y 15%..72%, x 12%..88%)
            M = np.float32([[1, 0, med_dx], [0, 1, med_dy]])
            warped_prev = cv2.warpAffine(prev_bgr_s, M, (fw, fh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            char_mask = np.zeros((fh, fw), dtype=bool)
            char_mask[int(fh * 0.14):int(fh * 0.72), int(fw * 0.12):int(fw * 0.88)] = True
            char_mask &= flow_valid_mask
            comp_diff = np.mean(np.abs(bgr_s.astype(np.float32) - warped_prev.astype(np.float32)), axis=2)
            # Use p92 inside character zone to catch character snap even if character occupies ~15-30% of frame
            fg_resid[idx] = float(np.percentile(comp_diff[char_mask], 92))

            # Outline stability: warp previous ink mask by global shift and measure XOR flicker ratio
            warped_ink = cv2.warpAffine(prev_ink.astype(np.uint8) * 255, M, (fw, fh), flags=cv2.INTER_NEAREST) > 127
            # Dilate by 1px to allow minor subpixel motion without false flicker
            k3 = np.ones((3, 3), np.uint8)
            ink_dil = cv2.dilate(ink_mask.astype(np.uint8), k3) > 0
            wink_dil = cv2.dilate(warped_ink.astype(np.uint8), k3) > 0
            denom_ink = float(np.sum(ink_mask) + np.sum(warped_ink)) + 1e-6
            unmatched = float(np.sum(ink_mask & (~wink_dil)) + np.sum(warped_ink & (~ink_dil)))
            outline_flicker[idx] = unmatched / denom_ink

        prev_gray = gray
        prev_bgr_s = bgr_s
        prev_hist = hist
        prev_ink = ink_mask

        if (idx + 1) % 300 == 0 or idx == n - 1:
            elapsed = time.time() - t_start
            print(f"  processed {idx + 1}/{n} frames ({elapsed:.1f}s)")

    # ------------------------------------------------------------------
    # SHOT & TRANSITION CLASSIFICATION (Hard Cut, Short Dissolve, Whip-Pan)
    # ------------------------------------------------------------------
    print("[video] Detecting shots, hard cuts, short dissolves, and whip-pans...")
    # Combined discontinuity score
    # Hard cut: strong single-frame jump in hist_dist AND mae_diff
    cut_candidates: List[int] = []
    for i in range(1, n):
        score = hist_dists[i] * 1.4 + (mae_diffs[i] / 55.0)
        is_local_peak = (score >= (hist_dists[max(0, i - 1)] * 1.4 + mae_diffs[max(0, i - 1)] / 55.0)) and (
            score >= (hist_dists[min(n - 1, i + 1)] * 1.4 + mae_diffs[min(n - 1, i + 1)] / 55.0)
        )
        if is_local_peak and ((hist_dists[i] > 0.24 and mae_diffs[i] > 14.0) or mae_diffs[i] > 28.0 or hist_dists[i] > 0.36):
            if not cut_candidates or (i - cut_candidates[-1]) >= 8:
                cut_candidates.append(i)

    # Also detect multi-frame whip-pans (high flow magnitude >= 32 px/frame for >=2 frames OR sharp blur drop + flow)
    whip_mask = (flow_mag_med >= 26.0) | ((flow_mag_med >= 16.0) & (sharpness < np.percentile(sharpness, 25)))
    whip_events: List[Dict[str, Any]] = []
    i = 1
    while i < n:
        if whip_mask[i]:
            j = i
            while j < n and whip_mask[j]:
                j += 1
            dur = j - i
            peak_flow = float(np.max(flow_mag_med[i:j]))
            mean_dx = float(np.mean(flow_dx[i:j]))
            mean_dy = float(np.mean(flow_dy[i:j]))
            # Distinguish true whip-pan (fast directional sweep >=2 frames, peak flow >= 28 px/f) from static cut spike
            if dur >= 2 and peak_flow >= 28.0:
                direction = "horizontal" if abs(mean_dx) >= abs(mean_dy) else "vertical"
                whip_events.append({
                    "start_frame": int(i),
                    "end_frame": int(j - 1),
                    "duration_frames": int(dur),
                    "start_tc": fmt_tc(i, fps),
                    "end_tc": fmt_tc(j - 1, fps),
                    "peak_flow_px_per_frame": round(peak_flow, 1),
                    "mean_dx": round(mean_dx, 1),
                    "mean_dy": round(mean_dy, 1),
                    "direction": direction,
                    "min_sharpness": round(float(np.min(sharpness[i:j])), 1),
                    "max_grad_aniso": round(float(np.max(grad_aniso[i:j])), 2),
                })
            i = j
        else:
            i += 1

    # Detect linear short dissolves (2..12 frames where I_t ≈ (1-a)*I_A + a*I_B)
    # Check around every elevated multi-frame diff region AND around cut candidates
    dissolve_events: List[Dict[str, Any]] = []
    used_dissolve_frames = set()

    def test_linear_dissolve(a_idx: int, b_idx: int) -> Optional[Dict[str, Any]]:
        if a_idx < 0 or b_idx >= n or (b_idx - a_idx) < 3 or (b_idx - a_idx) > 14:
            return None
        A = thumbs[a_idx].reshape(-1)
        B = thumbs[b_idx].reshape(-1)
        AB = B - A
        denom = float(np.dot(AB, AB))
        if denom < 1e6:  # endpoints too similar
            return None
        ep_mae = float(np.mean(np.abs(B - A)))
        if ep_mae < 28.0:  # reject slow push-ins / gradual lighting drifts without scene change
            return None
        alphas = []
        r2s = []
        for k in range(a_idx + 1, b_idx):
            X = thumbs[k].reshape(-1)
            alpha = float(np.dot(X - A, AB) / denom)
            pred = A + alpha * AB
            err = float(np.mean((X - pred) ** 2))
            base_var = float(np.mean((X - A) ** 2)) + 1e-6
            # Normalized fit quality relative to endpoint distance
            ep_mse = denom / len(A)
            fit_err_ratio = err / max(1.0, ep_mse)
            alphas.append(alpha)
            r2s.append(1.0 - fit_err_ratio)
        # Check strictly/mostly monotonic alpha between 0.08 and 0.92 and tight linear blend fit
        if len(alphas) >= 2 and all(0.05 < a < 0.95 for a in alphas):
            mono = all(alphas[m + 1] > alphas[m] + 0.04 for m in range(len(alphas) - 1))
            if mono and float(np.mean(r2s)) > 0.84:
                return {
                    "start_frame": int(a_idx + 1),
                    "end_frame": int(b_idx - 1),
                    "blend_frames": int(b_idx - a_idx - 1),
                    "start_tc": fmt_tc(a_idx + 1, fps),
                    "end_tc": fmt_tc(b_idx - 1, fps),
                    "mean_fit_r2": round(float(np.mean(r2s)), 3),
                    "alphas": [round(a, 2) for a in alphas],
                }
        return None

    # Scan frames with moderate hist/mae diff for dissolve windows
    scan_centers = sorted(set(cut_candidates + [i for i in range(2, n - 2) if mae_diffs[i] > 6.5 and hist_dists[i] > 0.07]))
    for c in scan_centers:
        if c in used_dissolve_frames:
            continue
        best_d = None
        for span in range(3, 11):
            for offset in range(1, span):
                a_i = c - offset
                b_i = a_i + span
                res_d = test_linear_dissolve(a_i, b_i)
                if res_d is not None:
                    if best_d is None or (res_d["blend_frames"], res_d["mean_fit_r2"]) > (best_d["blend_frames"], best_d["mean_fit_r2"]):
                        best_d = res_d
        if best_d is not None:
            dissolve_events.append(best_d)
            for ff in range(best_d["start_frame"] - 2, best_d["end_frame"] + 3):
                used_dissolve_frames.add(ff)

    # Classify every boundary (merge cut_candidates, whip_events, dissolve_events)
    transitions: List[Dict[str, Any]] = []
    boundary_frames = set()

    for d in dissolve_events:
        transitions.append({
            "type": "short_dissolve",
            "frame": d["start_frame"],
            "end_frame": d["end_frame"],
            "duration_frames": d["blend_frames"],
            "tc": d["start_tc"],
            "fit_r2": d["mean_fit_r2"],
            "alphas": d["alphas"],
        })
        boundary_frames.add(d["start_frame"])

    for w in whip_events:
        # Don't duplicate if already covered by dissolve
        if any(abs(w["start_frame"] - b) <= 6 for b in boundary_frames):
            continue
        transitions.append({
            "type": "whip_pan",
            "frame": w["start_frame"],
            "end_frame": w["end_frame"],
            "duration_frames": w["duration_frames"],
            "tc": w["start_tc"],
            "direction": w["direction"],
            "peak_flow_px_per_frame": w["peak_flow_px_per_frame"],
            "max_grad_aniso": w["max_grad_aniso"],
        })
        boundary_frames.add(w["start_frame"])

    for c in cut_candidates:
        if any(abs(c - b) <= 6 for b in boundary_frames):
            continue
        transitions.append({
            "type": "hard_cut",
            "frame": int(c),
            "end_frame": int(c),
            "duration_frames": 1,
            "tc": fmt_tc(c, fps),
            "hist_dist": round(float(hist_dists[c]), 3),
            "mae_diff": round(float(mae_diffs[c]), 2),
        })
        boundary_frames.add(c)

    transitions.sort(key=lambda x: x["frame"])

    # Build Shots list
    shot_starts = [0] + [t["frame"] for t in transitions]
    shots: List[Dict[str, Any]] = []
    for s_idx, sf in enumerate(shot_starts):
        ef = (shot_starts[s_idx + 1] - 1) if s_idx + 1 < len(shot_starts) else (n - 1)
        dur_f = ef - sf + 1
        if dur_f < 2:
            continue
        # Exclude 1st frame of shot (cut spike) when measuring intra-shot camera & character motion
        sl = slice(sf + 1, ef + 1) if dur_f > 2 else slice(sf, ef + 1)
        med_f = float(np.median(flow_mag_med[sl]))
        mean_div = float(np.mean(flow_div[sl]))
        mean_dx_s = float(np.mean(flow_dx[sl]))
        mean_dy_s = float(np.mean(flow_dy[sl]))
        if med_f < 0.75:
            cam_move = "static_hold"
        elif abs(mean_div) > max(abs(mean_dx_s), abs(mean_dy_s)) * 0.65 and abs(mean_div) > 0.6:
            cam_move = "slow_push_in" if mean_div > 0 else "pull_out"
        elif abs(mean_dx_s) > abs(mean_dy_s) * 1.4:
            cam_move = "glide_pan_right" if mean_dx_s < 0 else "glide_pan_left"
        elif abs(mean_dy_s) > abs(mean_dx_s) * 1.4:
            cam_move = "tilt_down" if mean_dy_s < 0 else "tilt_up"
        else:
            cam_move = "orbit_or_compound_glide"

        sh_arr = np.array(shadow_rgb_list[sf:ef + 1])
        sh_hex = rgb_to_hex(tuple(np.median(sh_arr, axis=0)))
        shots.append({
            "shot_id": len(shots) + 1,
            "start_frame": int(sf),
            "end_frame": int(ef),
            "duration_frames": int(dur_f),
            "duration_sec": round(dur_f / fps, 3),
            "start_tc": fmt_tc(sf, fps),
            "end_tc": fmt_tc(ef, fps),
            "in_transition": transitions[s_idx - 1]["type"] if s_idx > 0 else "open",
            "camera_move": cam_move,
            "median_flow_px": round(med_f, 2),
            "mean_div": round(mean_div, 2),
            "mean_dx": round(mean_dx_s, 2),
            "mean_dy": round(mean_dy_s, 2),
            "mean_luma": round(float(np.mean(luma_mean[sf:ef + 1])), 1),
            "mean_sat": round(float(np.mean(sat_mean[sf:ef + 1])), 1),
            "warmth": round(float(np.mean(warmth[sf:ef + 1])), 3),
            "shadow_tint_hex": sh_hex,
        })

    # ------------------------------------------------------------------
    # CAMERA MOTION DISTRIBUTION (excluding 1-frame hard cut spikes)
    # ------------------------------------------------------------------
    cut_set = set(t["frame"] for t in transitions if t["type"] == "hard_cut")
    non_cut_idx = [i for i in range(1, n) if i not in cut_set]
    nc_flow = flow_mag_med[non_cut_idx]
    moving_pct = float(np.mean(nc_flow >= 0.75) * 100.0)
    static_pct = 100.0 - moving_pct

    move_counts: Dict[str, int] = {}
    for s in shots:
        move_counts[s["camera_move"]] = move_counts.get(s["camera_move"], 0) + s["duration_frames"]
    move_pct_by_type = {k: round(v / max(1, n) * 100.0, 2) for k, v in sorted(move_counts.items(), key=lambda x: -x[1])}

    # ------------------------------------------------------------------
    # CHARACTER SNAP vs FREEZE/HOLD & OUTLINE STABILITY
    # ------------------------------------------------------------------
    snap_runs: List[int] = []
    hold_runs: List[int] = []
    snap_frames: List[int] = []

    for s in shots:
        if s["duration_frames"] < 6:
            continue
        sf, ef = s["start_frame"] + 1, s["end_frame"]
        seg_fg = fg_resid[sf:ef + 1]
        # Adaptive threshold within shot: snap if fg_resid > max(7.5, p40 * 1.9)
        base = float(np.percentile(seg_fg, 40))
        snap_thr = max(7.5, base * 1.9)
        is_snap = seg_fg >= snap_thr
        # Measure contiguous runs
        cur = bool(is_snap[0])
        run_len = 1
        for k in range(1, len(is_snap)):
            if bool(is_snap[k]) == cur:
                run_len += 1
            else:
                if cur:
                    snap_runs.append(run_len)
                    snap_frames.append(int(sf + k - run_len))
                else:
                    hold_runs.append(run_len)
                cur = bool(is_snap[k])
                run_len = 1
        if cur:
            snap_runs.append(run_len)
        else:
            hold_runs.append(run_len)

    valid_flicker = outline_flicker[non_cut_idx]

    # ------------------------------------------------------------------
    # COLOR PALETTE (K-Means on sampled RGB pixels) & LIGHTING SHIFTS
    # ------------------------------------------------------------------
    all_px = np.vstack(palette_samples).astype(np.float32)
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 25, 1.0)
    K = 8
    _, labels_k, centers_k = cv2.kmeans(all_px, K, None, criteria, 3, cv2.KMEANS_PP_CENTERS)
    counts_k = np.bincount(labels_k.flatten(), minlength=K)
    order_k = np.argsort(-counts_k)
    dominant_palette = [
        {
            "hex": rgb_to_hex(tuple(centers_k[c])),
            "rgb": [int(round(x)) for x in centers_k[c]],
            "share_pct": round(float(counts_k[c] / len(all_px) * 100.0), 2),
        }
        for c in order_k
    ]

    sh_all = np.array(shadow_rgb_list)
    hi_all = np.array(highlight_rgb_list)
    med_shadow_rgb = np.median(sh_all, axis=0)
    med_highlight_rgb = np.median(hi_all, axis=0)

    # Detect lighting shift shots (delta luma > 25 or delta warmth > 0.14 between consecutive shots)
    lighting_shifts = []
    for idx_s in range(1, len(shots)):
        prev_s, cur_s = shots[idx_s - 1], shots[idx_s]
        dl = cur_s["mean_luma"] - prev_s["mean_luma"]
        dw = cur_s["warmth"] - prev_s["warmth"]
        if abs(dl) >= 22.0 or abs(dw) >= 0.14:
            lighting_shifts.append({
                "frame": cur_s["start_frame"],
                "tc": cur_s["start_tc"],
                "from_shot": prev_s["shot_id"],
                "to_shot": cur_s["shot_id"],
                "delta_luma": round(dl, 1),
                "delta_warmth": round(dw, 3),
                "from_shadow_hex": prev_s["shadow_tint_hex"],
                "to_shadow_hex": cur_s["shadow_tint_hex"],
            })

    # ------------------------------------------------------------------
    # SUBTITLE METRICS & AUDIO ONSET SYNC TOLERANCE
    # ------------------------------------------------------------------
    present_subs = [r for r in sub_records if r["present"]]
    sub_y_centers = [r["y_center_pct"] for r in present_subs]
    sub_y_tops = [r["y_top_pct"] for r in present_subs]
    sub_y_bots = [r["y_bottom_pct"] for r in present_subs]
    sub_glyph_h = [r["glyph_height_px"] for r in present_subs]
    sub_box_h = [r["box_height_px"] for r in present_subs]
    sub_yellow_pct = round(float(np.mean([r["yellow_ratio"] > 0.12 for r in present_subs]) * 100.0), 2) if present_subs else 0.0
    sub_green_pct = round(float(np.mean([r["green_ratio"] > 0.12 for r in present_subs]) * 100.0), 2) if present_subs else 0.0

    # Word display durations in frames between consecutive subtitle change events
    word_durs_frames = []
    for i_c in range(len(sub_changes) - 1):
        df = sub_changes[i_c + 1]["frame"] - sub_changes[i_c]["frame"]
        if 2 <= df <= 60:
            word_durs_frames.append(df)

    # Sync offset between each subtitle change and nearest voice onset (ms)
    voice_onsets = np.array(audio_data.get("voice_onset_ms", []), dtype=np.float64)
    sync_offsets_ms = []
    if len(voice_onsets) > 0:
        for ch in sub_changes:
            t_ms = ch["frame"] / fps * 1000.0
            diffs = t_ms - voice_onsets  # positive = subtitle slightly after audio onset
            nearest_idx = int(np.argmin(np.abs(diffs)))
            offset = float(diffs[nearest_idx])
            if abs(offset) <= 250.0:
                sync_offsets_ms.append(offset)

    # ------------------------------------------------------------------
    # PICK 5 CRITICAL MOMENTS FOR PHASE 2 ZOOM-IN SHEETS
    # ------------------------------------------------------------------
    # 1. Hook: 0..3s (frames 0..89)
    # 2. Best transition: prefer strongest whip-pan and/or short dissolve
    # 3. Peak character snap / expression moment (mid-video high fg_resid inside a held shot)
    # 4. Mid-late prop interaction / character-in-3D-set shot (medium duration shot with character motion)
    # 5. Climax / reveal / "You see..." transition (last 35% of video, lighting shift or high-energy shot)
    critical_moments: Dict[str, Any] = {
        "hook_0_3s": {"start_frame": 0, "end_frame": min(n - 1, int(fps * 3) - 1)},
    }
    if whip_events:
        top_w = max(whip_events, key=lambda x: x["peak_flow_px_per_frame"])
        critical_moments["transition_whip_pan"] = {
            "start_frame": max(0, top_w["start_frame"] - 10),
            "end_frame": min(n - 1, top_w["end_frame"] + 10),
            "event": top_w,
        }
    if dissolve_events:
        top_d = max(dissolve_events, key=lambda x: (x["blend_frames"], x["mean_fit_r2"]))
        critical_moments["transition_short_dissolve"] = {
            "start_frame": max(0, top_d["start_frame"] - 8),
            "end_frame": min(n - 1, top_d["end_frame"] + 8),
            "event": top_d,
        }
    # Peak expression/snap moment in 15%..65% of video
    mid_lo, mid_hi = int(n * 0.15), int(n * 0.65)
    mid_fg = fg_resid.copy()
    mid_fg[:mid_lo] = 0
    mid_fg[mid_hi:] = 0
    for c in cut_set:
        mid_fg[max(0, c - 2):min(n, c + 3)] = 0
    peak_snap_f = int(np.argmax(mid_fg))
    critical_moments["expression_snap_peak"] = {
        "start_frame": max(0, peak_snap_f - 12),
        "end_frame": min(n - 1, peak_snap_f + 27),
        "peak_frame": peak_snap_f,
    }
    # Prop interaction candidate: pick longest steady shot in 25%..75% with moderate fg_resid
    mid_shots = [s for s in shots if s["start_frame"] >= int(n * 0.22) and s["end_frame"] <= int(n * 0.78) and s["duration_frames"] >= 35]
    if mid_shots:
        prop_shot = max(mid_shots, key=lambda s: s["duration_frames"])
        pf0 = prop_shot["start_frame"] + max(0, (prop_shot["duration_frames"] - 40) // 2)
        critical_moments["prop_interaction"] = {
            "start_frame": pf0,
            "end_frame": min(prop_shot["end_frame"], pf0 + 39),
            "shot_id": prop_shot["shot_id"],
        }
    else:
        pf0 = int(n * 0.45)
        critical_moments["prop_interaction"] = {"start_frame": pf0, "end_frame": min(n - 1, pf0 + 39)}

    # Climax / reveal in 65%..95%
    late_shifts = [ls for ls in lighting_shifts if ls["frame"] >= int(n * 0.58)]
    if late_shifts:
        cf = late_shifts[-1]["frame"]
    else:
        cf = int(n * 0.75)
    critical_moments["climax_reveal"] = {
        "start_frame": max(0, cf - 12),
        "end_frame": min(n - 1, cf + 27),
        "anchor_frame": cf,
    }

    shot_durs_s = [s["duration_sec"] for s in shots]
    shot_durs_f = [s["duration_frames"] for s in shots]

    return {
        "frame_count": n,
        "camera_and_optical_flow": {
            "moving_frames_pct": round(moving_pct, 2),
            "static_frames_pct": round(static_pct, 2),
            "flow_px_per_frame_1080p": {
                "p25": round(float(np.percentile(nc_flow, 25)), 2),
                "median": round(float(np.median(nc_flow)), 2),
                "mean": round(float(np.mean(nc_flow)), 2),
                "p90": round(float(np.percentile(nc_flow, 90)), 2),
                "p99": round(float(np.percentile(nc_flow, 99)), 2),
                "max": round(float(np.max(nc_flow)), 2),
            },
            "move_type_share_pct": move_pct_by_type,
        },
        "transitions_and_shots": {
            "total_shots": len(shots),
            "shot_length_sec": {
                "mean": round(float(np.mean(shot_durs_s)), 3) if shot_durs_s else 0.0,
                "median": round(float(np.median(shot_durs_s)), 3) if shot_durs_s else 0.0,
                "min": round(float(np.min(shot_durs_s)), 3) if shot_durs_s else 0.0,
                "max": round(float(np.max(shot_durs_s)), 3) if shot_durs_s else 0.0,
                "p25": round(float(np.percentile(shot_durs_s, 25)), 3) if shot_durs_s else 0.0,
                "p75": round(float(np.percentile(shot_durs_s, 75)), 3) if shot_durs_s else 0.0,
            },
            "shot_length_frames": {
                "mean": round(float(np.mean(shot_durs_f)), 1) if shot_durs_f else 0.0,
                "median": round(float(np.median(shot_durs_f)), 1) if shot_durs_f else 0.0,
            },
            "counts_by_type": {
                "hard_cut": sum(1 for t in transitions if t["type"] == "hard_cut"),
                "short_dissolve": sum(1 for t in transitions if t["type"] == "short_dissolve"),
                "whip_pan": sum(1 for t in transitions if t["type"] == "whip_pan"),
            },
            "dissolve_duration_frames": [t["duration_frames"] for t in transitions if t["type"] == "short_dissolve"],
            "whip_pan_duration_frames": [t["duration_frames"] for t in transitions if t["type"] == "whip_pan"],
            "transitions": transitions,
            "shots": shots,
        },
        "character_motion_and_outline": {
            "snap_event_count": len(snap_runs),
            "snap_duration_frames": {
                "mean": round(float(np.mean(snap_runs)), 2) if snap_runs else 0.0,
                "median": round(float(np.median(snap_runs)), 2) if snap_runs else 0.0,
                "p90": round(float(np.percentile(snap_runs, 90)), 2) if snap_runs else 0.0,
            },
            "freeze_hold_duration_frames": {
                "mean": round(float(np.mean(hold_runs)), 2) if hold_runs else 0.0,
                "median": round(float(np.median(hold_runs)), 2) if hold_runs else 0.0,
                "p75": round(float(np.percentile(hold_runs, 75)), 2) if hold_runs else 0.0,
                "max": int(np.max(hold_runs)) if hold_runs else 0,
            },
            "outline_flicker_ratio": {
                "median": round(float(np.median(valid_flicker)), 4),
                "mean": round(float(np.mean(valid_flicker)), 4),
                "p90": round(float(np.percentile(valid_flicker, 90)), 4),
            },
            "sample_snap_frames": snap_frames[:30],
        },
        "color_and_lighting": {
            "dominant_palette_hex": dominant_palette,
            "shadow_tint_rgb": [int(round(x)) for x in med_shadow_rgb],
            "shadow_tint_hex": rgb_to_hex(tuple(med_shadow_rgb)),
            "highlight_tint_rgb": [int(round(x)) for x in med_highlight_rgb],
            "highlight_tint_hex": rgb_to_hex(tuple(med_highlight_rgb)),
            "luma_mean_0_255": round(float(np.mean(luma_mean)), 2),
            "luma_std": round(float(np.std(luma_mean)), 2),
            "saturation_mean_0_255": round(float(np.mean(sat_mean)), 2),
            "warmth_index_mean": round(float(np.mean(warmth)), 4),
            "lighting_shift_points": lighting_shifts,
        },
        "subtitles_tracking_55_85pct": {
            "frames_with_subtitle": len(present_subs),
            "subtitle_coverage_pct": round(len(present_subs) / max(1, n) * 100.0, 2),
            "y_center_pct": {
                "median": round(float(np.median(sub_y_centers)), 2) if sub_y_centers else None,
                "mean": round(float(np.mean(sub_y_centers)), 2) if sub_y_centers else None,
                "p10": round(float(np.percentile(sub_y_centers, 10)), 2) if sub_y_centers else None,
                "p90": round(float(np.percentile(sub_y_centers, 90)), 2) if sub_y_centers else None,
            },
            "y_top_pct_median": round(float(np.median(sub_y_tops)), 2) if sub_y_tops else None,
            "y_bottom_pct_median": round(float(np.median(sub_y_bots)), 2) if sub_y_bots else None,
            "bottom_css_equivalent_pct": round(100.0 - float(np.median(sub_y_bots)), 2) if sub_y_bots else None,
            "glyph_height_px": {
                "median": int(round(float(np.median(sub_glyph_h)))) if sub_glyph_h else None,
                "p25": int(round(float(np.percentile(sub_glyph_h, 25)))) if sub_glyph_h else None,
                "p75": int(round(float(np.percentile(sub_glyph_h, 75)))) if sub_glyph_h else None,
                "max": int(np.max(sub_glyph_h)) if sub_glyph_h else None,
            },
            "box_height_px_median": int(round(float(np.median(sub_box_h)))) if sub_box_h else None,
            "yellow_highlight_frames_pct": sub_yellow_pct,
            "green_highlight_frames_pct": sub_green_pct,
            "detected_word_changes": len(sub_changes),
            "est_word_changes_per_sec": round(len(sub_changes) / max(1e-3, n / fps), 2),
            "frames_per_word_change": {
                "mean": round(float(np.mean(word_durs_frames)), 2) if word_durs_frames else None,
                "median": round(float(np.median(word_durs_frames)), 2) if word_durs_frames else None,
                "p25": round(float(np.percentile(word_durs_frames, 25)), 2) if word_durs_frames else None,
                "p75": round(float(np.percentile(word_durs_frames, 75)), 2) if word_durs_frames else None,
            },
            "audio_onset_sync_offset_ms": {
                "matched_events": len(sync_offsets_ms),
                "median_signed_ms": round(float(np.median(sync_offsets_ms)), 1) if sync_offsets_ms else None,
                "median_abs_ms": round(float(np.median(np.abs(sync_offsets_ms))), 1) if sync_offsets_ms else None,
                "p90_abs_ms": round(float(np.percentile(np.abs(sync_offsets_ms), 90)), 1) if sync_offsets_ms else None,
            },
            "sample_changes": sub_changes[:30],
        },
        "critical_moments_for_phase_2": critical_moments,
        "series_summary": {
            "flow_mag_med_by_frame": [round(float(x), 2) for x in flow_mag_med],
            "fg_resid_by_frame": [round(float(x), 2) for x in fg_resid],
            "luma_by_frame": [round(float(x), 1) for x in luma_mean],
            "sharpness_by_frame": [round(float(x), 1) for x in sharpness],
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="SilidiStudio 30 FPS Reverse-Engineering Analyzer")
    parser.add_argument("--index", type=int, default=None, help="1-based video index in Referensi/ or progress.json")
    parser.add_argument("--video", type=str, default=None, help="Explicit video path")
    parser.add_argument("--slug", type=str, default=None, help="Output slug name")
    parser.add_argument("--force", action="store_true", help="Re-extract frames and WAV even if cached")
    args = parser.parse_args()

    video_path, slug = resolve_video_path(args)
    print(f"=== SilidiStudio 30 FPS Analyzer: {video_path.name} (slug={slug}) ===")
    meta = probe_video(video_path)
    frames_dir, wav_path, frame_paths = extract_frames_and_audio(video_path, slug, meta["fps"], force=args.force)

    audio_metrics = analyze_audio(video_path, wav_path, meta["fps"], len(frame_paths))
    video_metrics = analyze_video_frames(frame_paths, meta["fps"], audio_metrics)

    # Compact audio output (keep 30Hz series inside audio_metrics)
    out = {
        "slug": slug,
        "meta": meta,
        "frames_dir": str(frames_dir.relative_to(WORKSPACE_ROOT)).replace("\\", "/"),
        "wav_path": str(wav_path.relative_to(WORKSPACE_ROOT)).replace("\\", "/"),
        "audio": audio_metrics,
        "video": video_metrics,
    }

    metrics_dir = ANALYSIS_DIR / "metrics"
    metrics_dir.mkdir(parents=True, exist_ok=True)
    out_path = metrics_dir / f"{slug}_metrics.json"
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(f"[done] Saved quantitative metrics -> {out_path}")

    # Print concise CLI summary
    v = video_metrics
    a = audio_metrics
    print("\n--- QUICK SUMMARY ---")
    print(f"Frames: {v['frame_count']} @ {meta['fps']} FPS ({meta['duration_sec']}s)")
    print(f"Camera: moving={v['camera_and_optical_flow']['moving_frames_pct']}%, static={v['camera_and_optical_flow']['static_frames_pct']}%, med_flow={v['camera_and_optical_flow']['flow_px_per_frame_1080p']['median']} px/f")
    print(f"Shots: {v['transitions_and_shots']['total_shots']} | avg={v['transitions_and_shots']['shot_length_sec']['mean']}s, med={v['transitions_and_shots']['shot_length_sec']['median']}s | cuts={v['transitions_and_shots']['counts_by_type']}")
    print(f"Char Snap/Hold: snaps={v['character_motion_and_outline']['snap_event_count']}, med_snap={v['character_motion_and_outline']['snap_duration_frames']['median']}f, med_hold={v['character_motion_and_outline']['freeze_hold_duration_frames']['median']}f, outline_flicker={v['character_motion_and_outline']['outline_flicker_ratio']['median']}")
    print(f"Color/Light: shadow={v['color_and_lighting']['shadow_tint_hex']}, hi={v['color_and_lighting']['highlight_tint_hex']}, luma={v['color_and_lighting']['luma_mean_0_255']}, sat={v['color_and_lighting']['saturation_mean_0_255']}, warmth={v['color_and_lighting']['warmth_index_mean']}")
    print(f"Audio: LUFS={a['loudnorm']['integrated_lufs']}, TP={a['loudnorm']['true_peak_dbtp']}, active={a['voice_activity']['active_pct']}%, gaps_med={a['silence_gaps']['median_ms']}ms, sfx/s={a['sfx_transients']['peaks_per_sec']}, vo-bg={a['voice_activity']['vocal_over_bg_delta_db']}dB, vo-sfx={a['sfx_transients']['vocal_vs_sfx_peak_delta_db']}dB")
    sub = v["subtitles_tracking_55_85pct"]
    print(f"Subtitles (55-85%): cov={sub['subtitle_coverage_pct']}%, y_center={sub['y_center_pct']['median']}%, bottom_css={sub['bottom_css_equivalent_pct']}%, glyph_h={sub['glyph_height_px']['median']}px, changes={sub['detected_word_changes']} ({sub['est_word_changes_per_sec']}/s), med_word_f={sub['frames_per_word_change']['median']}f, sync_abs={sub['audio_onset_sync_offset_ms']['median_abs_ms']}ms")


if __name__ == "__main__":
    main()
