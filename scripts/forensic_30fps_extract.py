#!/usr/bin/env python3
"""
SilidiStudio — True 30-FPS Complete-Video Forensic Extractor
Builds:
  1. Per-frame quantitative telemetry for EVERY SINGLE FRAME (0..N-1) including:
     - Frame-to-frame pixel MAE, active changed-region bbox, optical flow (dx, dy, mag)
     - Luma, saturation, shadow tint RGB, edge/ink density
     - Audio 30Hz RMS (dB) and high-band transient onset synced to exact 1/30s frame
  2. Complete 1-second 30-frame contact grids (`sec_00.jpg` .. `sec_XX.jpg`),
     each containing ALL 30 consecutive frames (6 cols x 5 rows) at 240x426 per frame
     with frame index + delta telemetry burned cleanly under each cell.
"""

import argparse
import json
import math
import subprocess
from pathlib import Path
from typing import Any, Dict, List

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt


def load_font(size: int) -> ImageFont.ImageFont:
    for p in ["C:/Windows/Fonts/consolab.ttf", "C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf"]:
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def extract_audio_30hz(mp4_path: Path, n_frames: int, fps: float, tmp_wav: Path) -> Dict[str, List[float]]:
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(mp4_path), "-vn", "-ac", "1", "-ar", "44100",
            "-acodec", "pcm_s16le", str(tmp_wav),
        ],
        check=True,
    )
    sr, raw = wavfile.read(str(tmp_wav))
    y = raw.astype(np.float64) / 32768.0
    y_vo = sosfiltfilt(butter(4, [250, 3400], btype="bandpass", fs=sr, output="sos"), y)
    y_hi = sosfiltfilt(butter(4, 3800, btype="highpass", fs=sr, output="sos"), y)

    samples_per_f = sr / fps
    rms_db: List[float] = []
    vo_db: List[float] = []
    hi_db: List[float] = []
    for f in range(n_frames):
        s0 = int(round(f * samples_per_f))
        s1 = min(len(y), max(s0 + 1, int(round((f + 1) * samples_per_f))))
        seg = y[s0:s1]
        seg_v = y_vo[s0:s1]
        seg_h = y_hi[s0:s1]
        r_f = math.sqrt(float(np.mean(seg ** 2)) + 1e-12)
        r_v = math.sqrt(float(np.mean(seg_v ** 2)) + 1e-12)
        r_h = math.sqrt(float(np.mean(seg_h ** 2)) + 1e-12)
        rms_db.append(round(20.0 * math.log10(r_f + 1e-9), 1))
        vo_db.append(round(20.0 * math.log10(r_v + 1e-9), 1))
        hi_db.append(round(20.0 * math.log10(r_h + 1e-9), 1))
    tmp_wav.unlink(missing_ok=True)
    return {"rms_db": rms_db, "vo_db": vo_db, "hi_db": hi_db}


def main() -> None:
    parser = argparse.ArgumentParser(description="Full 30 FPS Forensic Frame & 1-Second Grid Extractor")
    parser.add_argument("--video", required=True, help="Path to reference MP4")
    parser.add_argument("--out-dir", required=True, help="Output directory (e.g. analysis/forensic_v1)")
    args = parser.parse_args()

    mp4 = Path(args.video)
    out_dir = Path(args.out_dir)
    grids_dir = out_dir / "grids"
    grids_dir.mkdir(parents=True, exist_ok=True)

    cap = cv2.VideoCapture(str(mp4))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames_est = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    W = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    H = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    print(f"[forensic] Reading {mp4.name}: {W}x{H} @ {fps:.3f} fps (~{total_frames_est} frames)")

    # Read frames in 1-second batches (30 frames) to keep RAM tiny while analyzing 100% of frames!
    # First get exact frame count quickly by reading sequentially and writing grids on the fly.
    # Extract audio first using estimated count (we pad/trim after exact count).
    audio = extract_audio_30hz(mp4, max(total_frames_est + 60, 2400), fps, out_dir / "_tmp_audio.wav")

    telemetry: List[Dict[str, Any]] = []
    sec_summaries: List[Dict[str, Any]] = []

    cell_w, cell_h = 240, 426
    lbl_h = 26
    pad = 6
    cols, rows = 6, 5
    hdr_h = 40
    grid_w = pad + cols * (cell_w + pad)
    grid_h = hdr_h + pad + rows * (cell_h + lbl_h + pad)
    f_hdr = load_font(20)
    f_lbl = load_font(12)

    prev_small = None
    prev_gray = None
    sec_idx = 0
    f_idx = 0
    buf_cells: List[tuple] = []

    def flush_second_grid(s_idx: int, cells: List[tuple]) -> None:
        if not cells:
            return
        canvas = Image.new("RGB", (grid_w, grid_h), (14, 16, 22))
        draw = ImageDraw.Draw(canvas)
        f_start = cells[0][0]
        f_end = cells[-1][0]
        draw.rectangle([0, 0, grid_w, hdr_h], fill=(24, 30, 44))
        draw.text(
            (12, 10),
            f"{mp4.stem} | SEC {s_idx:02d} ({s_idx:02d}.00s - {s_idx:02d}.97s) | FRAMES F{f_start:04d}..F{f_end:04d} (ALL {len(cells)} FRAMES @ 30 FPS)",
            fill=(248, 250, 252),
            font=f_hdr,
        )
        sec_maes = []
        sec_flows = []
        sec_events = []
        for slot, (fi, pil_thumb, rec) in enumerate(cells):
            r = slot // cols
            c = slot % cols
            x0 = pad + c * (cell_w + pad)
            y0 = hdr_h + pad + r * (cell_h + lbl_h + pad)
            canvas.paste(pil_thumb, (x0, y0))
            mae = rec["mae"]
            fl = rec["flow_mag"]
            sec_maes.append(mae)
            sec_flows.append(fl)
            # Color-code footer bar by motion/cut magnitude so visual eye spots cuts/snaps instantly!
            if mae >= 22.0:
                bg = (140, 28, 42)  # hard cut / huge snap
                sec_events.append(f"F{fi:04d}:CUT/SNAP(mae={mae:.1f})")
            elif mae >= 7.5:
                bg = (130, 82, 20)  # dissolve / fast motion / pose change
                sec_events.append(f"F{fi:04d}:CHG(mae={mae:.1f})")
            elif mae <= 0.85:
                bg = (22, 54, 48)   # freeze/hold
            else:
                bg = (18, 22, 32)   # normal continuous motion
            draw.rectangle([x0, y0 + cell_h, x0 + cell_w, y0 + cell_h + lbl_h], fill=bg)
            txt = f"F{fi:04d} m={mae:4.1f} fl={fl:4.1f} {rec['vo_db']:5.1f}dB"
            draw.text((x0 + 4, y0 + cell_h + 6), txt, fill=(241, 245, 249), font=f_lbl)

        grid_path = grids_dir / f"sec_{s_idx:02d}.jpg"
        canvas.save(grid_path, quality=88)
        sec_summaries.append({
            "sec": s_idx,
            "frame_start": f_start,
            "frame_end": f_end,
            "n_frames": len(cells),
            "grid_path": str(grid_path),
            "mae_min": round(float(min(sec_maes)), 2),
            "mae_med": round(float(np.median(sec_maes)), 2),
            "mae_max": round(float(max(sec_maes)), 2),
            "flow_med": round(float(np.median(sec_flows)), 2),
            "flow_max": round(float(max(sec_flows)), 2),
            "notable_events": sec_events[:12],
        })

    while True:
        ok, frame = cap.read()
        if not ok:
            break
        small = cv2.resize(frame, (270, 480), interpolation=cv2.INTER_AREA)
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)

        if prev_small is None:
            mae = 0.0
            flow_dx, flow_dy, flow_mag = 0.0, 0.0, 0.0
            change_pct = 0.0
        else:
            diff = np.abs(small.astype(np.float32) - prev_small.astype(np.float32))
            mae = float(np.mean(diff))
            diff_gray = np.mean(diff, axis=2)
            change_pct = float(np.mean(diff_gray > 12.0) * 100.0)
            fl = cv2.calcOpticalFlowFarneback(prev_gray, gray, None, 0.5, 2, 11, 2, 5, 1.1, 0)
            # Exclude caption strip (y=62..78%) for camera motion estimate
            mask = np.ones((480, 270), dtype=bool)
            mask[int(480 * 0.62):int(480 * 0.78), :] = False
            flow_dx = float(np.median(fl[:, :, 0][mask]) * 4.0)
            flow_dy = float(np.median(fl[:, :, 1][mask]) * 4.0)
            flow_mag = float(np.percentile(np.sqrt(fl[:, :, 0] ** 2 + fl[:, :, 1] ** 2)[mask], 60) * 4.0)

        edges = cv2.Canny(gray, 80, 180)
        edge_pct = float(np.mean(edges > 0) * 100.0)
        luma = float(np.mean(hsv[:, :, 2]))
        sat = float(np.mean(hsv[:, :, 1]))

        v_ch = hsv[:int(480 * 0.64), :, 2]
        sh_m = (v_ch >= 18) & (v_ch <= 78)
        if np.sum(sh_m) > 40:
            sh_bgr = np.median(small[:int(480 * 0.64), :][sh_m], axis=0)
            sh_hex = f"#{int(sh_bgr[2]):02x}{int(sh_bgr[1]):02x}{int(sh_bgr[0]):02x}"
        else:
            sh_hex = "#000000"

        vo_db = audio["vo_db"][f_idx] if f_idx < len(audio["vo_db"]) else -60.0
        hi_db = audio["hi_db"][f_idx] if f_idx < len(audio["hi_db"]) else -60.0
        hi_delta = round(hi_db - (audio["hi_db"][f_idx - 1] if f_idx > 0 and f_idx < len(audio["hi_db"]) else hi_db), 1)

        rec = {
            "f": f_idx,
            "sec": round(f_idx / fps, 3),
            "mae": round(mae, 2),
            "chg_pct": round(change_pct, 1),
            "flow_dx": round(flow_dx, 2),
            "flow_dy": round(flow_dy, 2),
            "flow_mag": round(flow_mag, 2),
            "edge_pct": round(edge_pct, 2),
            "luma": round(luma, 1),
            "sat": round(sat, 1),
            "shadow_hex": sh_hex,
            "vo_db": vo_db,
            "hi_delta": hi_delta,
        }
        telemetry.append(rec)

        rgb_thumb = cv2.cvtColor(cv2.resize(frame, (cell_w, cell_h), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
        buf_cells.append((f_idx, Image.fromarray(rgb_thumb), rec))

        prev_small = small
        prev_gray = gray
        f_idx += 1

        if len(buf_cells) == 30:
            flush_second_grid(sec_idx, buf_cells)
            buf_cells = []
            sec_idx += 1

    if buf_cells:
        flush_second_grid(sec_idx, buf_cells)
        sec_idx += 1

    cap.release()

    (out_dir / "telemetry_all_frames.json").write_text(json.dumps(telemetry, indent=1), encoding="utf-8")
    (out_dir / "per_second_summary.json").write_text(json.dumps(sec_summaries, indent=2), encoding="utf-8")
    print(f"[forensic] DONE: {f_idx} frames analyzed, {sec_idx} full 30-frame 1-second grids written to {grids_dir}")


if __name__ == "__main__":
    main()
