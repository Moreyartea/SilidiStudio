#!/usr/bin/env python3
"""
SilidiStudio — Contact Sheet & 30 FPS Critical-Moment Zoom-In Builder (Fase 2)
Builds:
  1. Master overview 5x8 (40-frame) sheet spanning the entire video for rapid macro inspection.
  2. Numbered 5x8 (40 frames/sheet) Contact Sheets covering the video with frame number & mm:ss.ms timestamp.
  3. Full 30 FPS (step = 1 frame) Zoom-In Contact Sheets for 5 critical moments:
     - Hook (0-3s)
     - Transitions (whip-pan & short dissolve)
     - Expression change & peak meme face
     - Character hand/body interaction with 3D props & shadows
     - Climax / reveal & "You see..." transition
  4. Optional custom frame-range 30 FPS zoom-in sheets and clean 1:1 evidence crops -> ./style-library/evidence/

Usage:
  python scripts/build_sheets.py --slug job_nobody_wants_japan
  python scripts/build_sheets.py --slug job_nobody_wants_japan --custom-moment "meme_face:420:459" --crop 0.15,0.12,0.85,0.68
  python scripts/build_sheets.py --slug job_nobody_wants_japan --save-evidence "v1_japan_hook:24:0,0,1,1"
"""

import argparse
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont

WORKSPACE_ROOT = Path(__file__).resolve().parent.parent
ANALYSIS_DIR = WORKSPACE_ROOT / "analysis"
EVIDENCE_DIR = WORKSPACE_ROOT / "style-library" / "evidence"


def fmt_tc(frame_idx: int, fps: float) -> str:
    sec = frame_idx / max(1e-6, fps)
    m = int(sec // 60)
    s = sec - m * 60
    return f"{m:02d}:{s:05.2f}"


def load_font(size: int) -> ImageFont.ImageFont:
    for candidate in [
        "C:/Windows/Fonts/consolab.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/arial.ttf",
    ]:
        if Path(candidate).exists():
            try:
                return ImageFont.truetype(candidate, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def build_grid_sheet(
    frame_paths: List[Path],
    frame_indices: List[int],
    fps: float,
    out_path: Path,
    title: str,
    cols: int = 5,
    rows: int = 8,
    cell_w: int = 270,
    cell_h: int = 480,
    crop_norm: Optional[Tuple[float, float, float, float]] = None,
    annotations: Optional[Dict[int, str]] = None,
) -> None:
    """Render up to cols*rows labeled frames onto a single high-legibility contact sheet."""
    header_h = 54
    pad = 8
    label_h = 26
    tile_h = cell_h + label_h

    actual_rows = min(rows, max(1, math.ceil(len(frame_indices) / cols)))
    sheet_w = pad + cols * (cell_w + pad)
    sheet_h = header_h + pad + actual_rows * (tile_h + pad)

    canvas = Image.new("RGB", (sheet_w, sheet_h), (18, 20, 26))
    draw = ImageDraw.Draw(canvas)
    font_title = load_font(24)
    font_lbl = load_font(16)
    font_tag = load_font(14)

    draw.rectangle([0, 0, sheet_w, header_h], fill=(28, 32, 42))
    draw.text((16, 14), title, fill=(248, 250, 252), font=font_title)

    for slot, f_idx in enumerate(frame_indices[: cols * rows]):
        if f_idx < 0 or f_idx >= len(frame_paths):
            continue
        r = slot // cols
        c = slot % cols
        x0 = pad + c * (cell_w + pad)
        y0 = header_h + pad + r * (tile_h + pad)

        with Image.open(frame_paths[f_idx]) as im:
            im = im.convert("RGB")
            if crop_norm is not None:
                iw, ih = im.size
                cx0 = int(round(iw * crop_norm[0]))
                cy0 = int(round(ih * crop_norm[1]))
                cx1 = int(round(iw * crop_norm[2]))
                cy1 = int(round(ih * crop_norm[3]))
                im = im.crop((max(0, cx0), max(0, cy0), min(iw, cx1), min(ih, cy1)))
            im_resized = im.resize((cell_w, cell_h), Image.Resampling.LANCZOS)
            canvas.paste(im_resized, (x0, y0))

        # Label bar underneath
        draw.rectangle([x0, y0 + cell_h, x0 + cell_w, y0 + tile_h], fill=(12, 14, 18))
        lbl = f"F{f_idx:05d} | {fmt_tc(f_idx, fps)}"
        draw.text((x0 + 6, y0 + cell_h + 4), lbl, fill=(241, 245, 249), font=font_lbl)

        if annotations and f_idx in annotations:
            tag = annotations[f_idx]
            draw.rectangle([x0 + 4, y0 + 4, x0 + min(cell_w - 4, 14 + len(tag) * 9), y0 + 26], fill=(220, 38, 38))
            draw.text((x0 + 8, y0 + 7), tag, fill=(255, 255, 255), font=font_tag)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, quality=90, optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="SilidiStudio Contact Sheet & 30 FPS Zoom-In Builder")
    parser.add_argument("--slug", type=str, required=True, help="Video slug (matches analysis/frames/<slug>)")
    parser.add_argument("--overview-step", type=int, default=3, help="Frame stride for numbered 5x8 overview sheets (default 3 = 10 FPS)")
    parser.add_argument("--custom-moment", action="append", default=[], help="Extra 30 FPS zoom-in: name:start_frame:end_frame")
    parser.add_argument("--crop", type=str, default=None, help="Normalized crop x0,y0,x1,y1 for custom moments")
    parser.add_argument("--save-evidence", action="append", default=[], help="Save 1:1 evidence crop: out_stem:frame_idx:x0,y0,x1,y1")
    parser.add_argument("--only-custom", action="store_true", help="Skip regenerating standard overview sheets")
    args = parser.parse_args()

    slug = args.slug
    metrics_path = ANALYSIS_DIR / "metrics" / f"{slug}_metrics.json"
    frames_dir = ANALYSIS_DIR / "frames" / slug
    sheets_dir = ANALYSIS_DIR / "sheets" / slug
    sheets_dir.mkdir(parents=True, exist_ok=True)

    frame_paths = sorted(frames_dir.glob("frame_*.jpg"))
    if not frame_paths:
        raise FileNotFoundError(f"No frames in {frames_dir}. Run analyze_30fps.py first.")

    metrics = json.loads(metrics_path.read_text(encoding="utf-8")) if metrics_path.exists() else {}
    fps = float(metrics.get("meta", {}).get("fps", 30.0))
    n = len(frame_paths)

    # Build transition annotation map
    trans_map: Dict[int, str] = {}
    for tr in metrics.get("video", {}).get("transitions_and_shots", {}).get("transitions", []):
        f = int(tr["frame"])
        t = tr["type"]
        if t == "hard_cut":
            trans_map[f] = "CUT"
        elif t == "short_dissolve":
            for k in range(f, int(tr["end_frame"]) + 1):
                trans_map[k] = f"DISS({tr['duration_frames']}f)"
        elif t == "whip_pan":
            for k in range(f, int(tr["end_frame"]) + 1):
                trans_map[k] = f"WHIP({tr['duration_frames']}f)"

    # Save direct 1:1 evidence crops if requested
    if args.save_evidence:
        EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
        for spec in args.save_evidence:
            parts = spec.split(":")
            stem = parts[0]
            f_idx = int(parts[1])
            crop_vals = [float(x) for x in parts[2].split(",")] if len(parts) > 2 else [0.0, 0.0, 1.0, 1.0]
            with Image.open(frame_paths[f_idx]) as im:
                im = im.convert("RGB")
                iw, ih = im.size
                box = (
                    int(round(iw * crop_vals[0])),
                    int(round(ih * crop_vals[1])),
                    int(round(iw * crop_vals[2])),
                    int(round(ih * crop_vals[3])),
                )
                cropped = im.crop(box)
                out_ev = EVIDENCE_DIR / f"{stem}.jpg"
                cropped.save(out_ev, quality=94)
                print(f"[evidence] Saved {out_ev} ({cropped.size[0]}x{cropped.size[1]}) from frame {f_idx}")

    crop_norm = tuple(float(x) for x in args.crop.split(",")) if args.crop else None

    # Custom 30 FPS zoom-in sheets
    for cm in args.custom_moment:
        name, s_str, e_str = cm.split(":")
        sf, ef = max(0, int(s_str)), min(n - 1, int(e_str))
        indices = list(range(sf, ef + 1))
        # Chunk into 40-frame sheets if longer than 40 frames
        for chunk_idx in range(0, len(indices), 40):
            sub_idx = indices[chunk_idx: chunk_idx + 40]
            suffix = f"_p{chunk_idx // 40 + 1}" if len(indices) > 40 else ""
            out_p = sheets_dir / f"zoom30fps_{name}{suffix}.jpg"
            cell_w, cell_h = (320, 320) if crop_norm else (270, 480)
            if crop_norm:
                ar = ((crop_norm[3] - crop_norm[1]) * 1920) / max(1.0, (crop_norm[2] - crop_norm[0]) * 1080)
                cell_w = 300
                cell_h = max(140, min(520, int(round(cell_w * ar))))
            build_grid_sheet(
                frame_paths, sub_idx, fps, out_p,
                title=f"{slug} | 30 FPS ZOOM: {name} (F{sub_idx[0]:05d}..F{sub_idx[-1]:05d})",
                cols=5, rows=8, cell_w=cell_w, cell_h=cell_h,
                crop_norm=crop_norm, annotations=trans_map,
            )
            print(f"[sheet] Wrote custom 30 FPS zoom -> {out_p}")

    if args.only_custom:
        return

    # 1. Master 1-sheet overview (40 frames evenly distributed across full video)
    master_indices = [min(n - 1, int(round(i * (n - 1) / 39.0))) for i in range(40)]
    master_path = sheets_dir / "00_master_overview_5x8.jpg"
    build_grid_sheet(
        frame_paths, master_indices, fps, master_path,
        title=f"{slug} | MASTER OVERVIEW (40 frames across 0..{n-1}, {n/fps:.2f}s)",
        cols=5, rows=8, cell_w=240, cell_h=426, annotations=trans_map,
    )
    print(f"[sheet] Wrote master overview -> {master_path}")

    # 2. All-shot keyframe sheet (first, middle, last or 1 frame per shot across all detected shots)
    shots = metrics.get("video", {}).get("transitions_and_shots", {}).get("shots", [])
    if shots:
        shot_mids = [int((s["start_frame"] + s["end_frame"]) // 2) for s in shots]
        shot_tags = {int((s["start_frame"] + s["end_frame"]) // 2): f"S{s['shot_id']:02d} {s['duration_sec']:.1f}s" for s in shots}
        for chunk_idx in range(0, len(shot_mids), 40):
            sub_idx = shot_mids[chunk_idx: chunk_idx + 40]
            out_s = sheets_dir / f"01_shots_catalog_p{chunk_idx // 40 + 1}.jpg"
            build_grid_sheet(
                frame_paths, sub_idx, fps, out_s,
                title=f"{slug} | SHOT CATALOG ({len(shots)} shots, part {chunk_idx // 40 + 1})",
                cols=5, rows=8, cell_w=240, cell_h=426, annotations=shot_tags,
            )
            print(f"[sheet] Wrote shot catalog -> {out_s}")

    # 3. Numbered 5x8 overview contact sheets covering entire video at overview_step
    step = max(1, args.overview_step)
    all_sampled = list(range(0, n, step))
    sheet_num = 1
    for i in range(0, len(all_sampled), 40):
        batch = all_sampled[i: i + 40]
        out_p = sheets_dir / f"sheet_{sheet_num:03d}.jpg"
        build_grid_sheet(
            frame_paths, batch, fps, out_p,
            title=f"{slug} | Contact Sheet #{sheet_num:03d} (step={step}f, F{batch[0]:05d}..F{batch[-1]:05d})",
            cols=5, rows=8, cell_w=220, cell_h=390, annotations=trans_map,
        )
        sheet_num += 1
    print(f"[sheet] Wrote {sheet_num - 1} numbered 5x8 contact sheets (step={step}f) -> {sheets_dir}")

    # 4. Full 30 FPS (every 1 frame!) Zoom-In sheets for the 5 critical moments
    crit = metrics.get("video", {}).get("critical_moments_for_phase_2", {})
    for m_name, m_info in crit.items():
        sf = int(m_info["start_frame"])
        ef = int(m_info["end_frame"])
        indices = list(range(sf, ef + 1))
        for chunk_idx in range(0, len(indices), 40):
            sub_idx = indices[chunk_idx: chunk_idx + 40]
            suffix = f"_p{chunk_idx // 40 + 1}" if len(indices) > 40 else ""
            out_p = sheets_dir / f"zoom30fps_{m_name}{suffix}.jpg"
            build_grid_sheet(
                frame_paths, sub_idx, fps, out_p,
                title=f"{slug} | 30 FPS (1-by-1) CRITICAL: {m_name} (F{sub_idx[0]:05d}..F{sub_idx[-1]:05d})",
                cols=5, rows=8, cell_w=240, cell_h=426, annotations=trans_map,
            )
            print(f"[sheet] Wrote 30 FPS critical zoom -> {out_p}")


if __name__ == "__main__":
    main()
