"""Reusable post-Remotion CFR clean pass (-bf 0), two-pass linear loudnorm (-14 LUFS), and 12-frame QA audit."""

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw

_LIB_DIR = str(Path(__file__).resolve().parent)
if _LIB_DIR not in sys.path:
    sys.path.insert(0, _LIB_DIR)
from output_manager import publish_versioned_video


def measure_loudness(path, target_i=-14.0, target_tp=-1.5, target_lra=11.0):
    p = subprocess.run(
        [
            "ffmpeg", "-i", path,
            "-af", f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True, text=True,
    )
    m = re.search(r"\{[\s\S]*?\}", p.stderr)
    return json.loads(m.group(0)) if m else {}


def finalize_and_audit(
    mp4_path,
    audit_dir,
    timestamps=None,
    fps=30,
    crf=17,
    target_i=-14.0,
    target_tp=-1.5,
    target_lra=11.0,
    sheet_name="final_episode_contact_sheet_1080p.jpg",
    short_title=None,
    output_root=None,
    max_keep=2,
    move_on_publish=False,
):
    os.makedirs(audit_dir, exist_ok=True)
    tmp_mp4 = mp4_path.replace(".mp4", "_cfr_ln.mp4")

    ln1 = measure_loudness(mp4_path, target_i, target_tp, target_lra)
    print("PASS1_LUFS:", ln1.get("input_i"), "TP:", ln1.get("input_tp"))

    if ln1 and ln1.get("input_i") not in (None, "-inf"):
        af = (
            f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}:"
            f"measured_I={ln1['input_i']}:measured_TP={ln1['input_tp']}:"
            f"measured_LRA={ln1['input_lra']}:measured_thresh={ln1['input_thresh']}:"
            f"offset={ln1['target_offset']}:linear=true"
        )
    else:
        af = f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}"

    subprocess.run([
        "ffmpeg", "-y", "-i", mp4_path,
        "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p",
        "-bf", "0", "-g", str(fps), "-r", str(fps), "-video_track_timescale", "15360",
        "-af", af, "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
        "-movflags", "+faststart", tmp_mp4,
    ], check=True, capture_output=True)
    os.replace(tmp_mp4, mp4_path)

    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", mp4_path,
    ]).decode())
    v_s = next(s for s in info["streams"] if s["codec_type"] == "video")
    a_s = next(s for s in info["streams"] if s["codec_type"] == "audio")
    dur = float(info["format"]["duration"])

    pts_raw = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "packet=pts_time", "-of", "csv=p=0", mp4_path,
    ]).decode().splitlines()
    pts = [float(x) for x in pts_raw if x.strip()]
    ooo = sum(1 for i in range(1, len(pts)) if pts[i] <= pts[i - 1])

    blk = subprocess.run(
        ["ffmpeg", "-i", mp4_path, "-vf", "blackdetect=d=0.1:pix_th=0.10", "-an", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    black_hits = len(re.findall(r"black_start:", blk.stderr))
    ln2 = measure_loudness(mp4_path, target_i, target_tp, target_lra)

    report = {
        "file": mp4_path,
        "size_mb": round(os.path.getsize(mp4_path) / (1024 * 1024), 2),
        "width": v_s["width"],
        "height": v_s["height"],
        "fps": v_s["r_frame_rate"],
        "frames": len(pts),
        "duration_sec": round(dur, 2),
        "out_of_order_pts": ooo,
        "black_segments": black_hits,
        "audio_sample_rate": a_s["sample_rate"],
        "final_lufs": ln2.get("input_i"),
        "final_true_peak_dbtp": ln2.get("input_tp"),
    }
    print("FINAL_AUDIT_REPORT:", json.dumps(report, indent=2))

    if not timestamps:
        timestamps = [round(dur * (i + 0.5) / 12.0, 2) for i in range(12)]

    cols = 4
    rows = (len(timestamps) + cols - 1) // cols
    tw, th, pad = 300, 533, 12
    canvas = Image.new("RGB", (cols * tw + (cols + 1) * pad, rows * th + (rows + 1) * pad), (18, 20, 24))
    draw = ImageDraw.Draw(canvas)
    for idx, ts in enumerate(timestamps):
        out_j = os.path.join(audit_dir, f"final_{idx:02d}_{ts:.1f}s.jpg")
        subprocess.run(
            ["ffmpeg", "-y", "-ss", str(ts), "-i", mp4_path, "-frames:v", "1", "-q:v", "2", out_j],
            check=True, capture_output=True,
        )
        r, c = divmod(idx, cols)
        x = pad + c * (tw + pad)
        y = pad + r * (th + pad)
        im = Image.open(out_j).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
        canvas.paste(im, (x, y))
        draw.rectangle((x, y, x + tw, y + 26), fill=(12, 14, 18))
        draw.text((x + 8, y + 6), f"t={ts:.1f}s Final", fill=(255, 224, 120))

    sheet_path = os.path.join(audit_dir, sheet_name)
    canvas.save(sheet_path, quality=92)
    print("CONTACT_SHEET_SAVED:", sheet_path)

    if short_title:
        pub = publish_versioned_video(
            src_mp4=mp4_path,
            short_title=short_title,
            output_root=output_root,
            max_keep=max_keep,
            move=move_on_publish,
        )
        report["published_video"] = pub

    return report, sheet_path


def main():
    parser = argparse.ArgumentParser(description="Apply CFR (-bf 0), two-pass loudnorm, and extract 12-frame audit.")
    parser.add_argument("--input", required=True, help="Path to Remotion rendered MP4.")
    parser.add_argument("--audit-dir", required=True, help="Directory for extracted audit frames and contact sheet.")
    parser.add_argument("--timestamps", default="", help="Optional comma-separated seconds for 12-frame contact sheet.")
    parser.add_argument("--lufs", type=float, default=-14.0, help="Target integrated loudness (LUFS).")
    parser.add_argument("--short-title", default="", help="Optional short title to publish into output/<Title>/<Title> - Versi N.mp4.")
    parser.add_argument("--output-root", default="", help="Optional override for output root directory.")
    parser.add_argument("--max-keep", type=int, default=2, help="Max versions to retain per title (default: 2).")
    args = parser.parse_args()
    ts_list = [float(x.strip()) for x in args.timestamps.split(",") if x.strip()] if args.timestamps else None
    finalize_and_audit(
        args.input,
        args.audit_dir,
        timestamps=ts_list,
        target_i=args.lufs,
        short_title=args.short_title or None,
        output_root=args.output_root or None,
        max_keep=args.max_keep,
    )


if __name__ == "__main__":
    main()
