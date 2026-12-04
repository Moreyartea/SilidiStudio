"""Reusable Blender 5.3.0 EEVEE multi-shot storyboard verifier & resumable CFR batch renderer."""

import os
import subprocess
import time
from PIL import Image, ImageDraw
import bpy


def encode_frames_cfr(frames_dir, out_mp4, fps=30, crf=18):
    os.makedirs(os.path.dirname(out_mp4), exist_ok=True)
    cmd = [
        "ffmpeg", "-y",
        "-framerate", str(fps),
        "-i", os.path.join(frames_dir, "f_%04d.png"),
        "-c:v", "libx264", "-preset", "medium", "-crf", str(crf),
        "-pix_fmt", "yuv420p", "-bf", "0", "-g", str(fps),
        "-r", str(fps), "-video_track_timescale", "15360",
        "-movflags", "+faststart",
        out_mp4,
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def build_storyboard_sheet(shot_entries, lookdev_dir, out_jpg, cols=6, thumb_w=270, thumb_h=480, pad=10):
    rows = (len(shot_entries) + cols - 1) // cols
    canvas = Image.new("RGB", (cols * thumb_w + (cols + 1) * pad, rows * thumb_h + (rows + 1) * pad), (18, 20, 24))
    draw = ImageDraw.Draw(canvas)
    for idx, (sid, nf) in enumerate(shot_entries):
        mid = max(1, nf // 2)
        p = os.path.join(lookdev_dir, f"lookdev_{sid}_f{mid:03d}.png")
        if not os.path.exists(p):
            continue
        r, c = divmod(idx, cols)
        x = pad + c * (thumb_w + pad)
        y = pad + r * (thumb_h + pad)
        im = Image.open(p).convert("RGB").resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
        canvas.paste(im, (x, y))
        draw.rectangle((x, y, x + thumb_w, y + 24), fill=(12, 14, 18))
        draw.text((x + 6, y + 5), f"{sid} ({nf}f) @f{mid}", fill=(255, 224, 120))
    os.makedirs(os.path.dirname(out_jpg), exist_ok=True)
    canvas.save(out_jpg, quality=90)
    print(f"STORYBOARD_SAVED: {out_jpg}")


def run_shot_pipeline(
    all_shots,
    act_groups,
    out_dir,
    argv,
    width=1080,
    height=1920,
    fps=30,
    taa_samples=14,
    vol_samples=36,
    lookdev_scale=50,
    storyboard_name="storyboard_contact_sheet.jpg",
):
    """Execute `-- verify <target>` or `-- render <target>` for a multi-shot episode.

    all_shots: dict[str, tuple[int, callable]] mapping shot_id -> (n_frames, builder_fn)
    act_groups: dict[str, list[str]] mapping group names (e.g. 'act1', 'all') -> shot_ids
    """
    frames_root = os.path.join(out_dir, "frames")
    clips_root = os.path.join(out_dir, "clips")
    lookdev_root = os.path.join(out_dir, "lookdev")
    os.makedirs(frames_root, exist_ok=True)
    os.makedirs(clips_root, exist_ok=True)
    os.makedirs(lookdev_root, exist_ok=True)

    args = argv[argv.index("--") + 1:] if "--" in argv else []
    mode = args[0] if len(args) >= 1 else "verify"
    target = args[1] if len(args) >= 2 else "all"

    if target in act_groups:
        shot_list = list(act_groups[target])
    elif target == "all":
        shot_list = list(all_shots.keys())
    else:
        shot_list = [s.strip() for s in target.split(",") if s.strip() in all_shots]

    total_frames = sum(v[0] for v in all_shots.values())
    print(f"TOTAL_CONTRACT_FRAMES={total_frames} across {len(all_shots)} shots")

    for sid in shot_list:
        nf, builder = all_shots[sid]
        clip_path = os.path.join(clips_root, f"{sid}.mp4")

        if mode == "render" and os.path.exists(clip_path) and os.path.getsize(clip_path) > 50_000:
            print(f"[SKIP] {sid} already rendered -> {clip_path}")
            continue

        print(f"=== [{mode.upper()}] BUILDING {sid} ({nf} frames) ===", flush=True)
        t0 = time.time()
        builder(nf)

        sc = bpy.context.scene
        sc.render.fps = fps
        sc.render.resolution_x = width
        sc.render.resolution_y = height
        sc.eevee.taa_render_samples = taa_samples
        sc.eevee.volumetric_samples = vol_samples

        if mode == "verify":
            mid = max(1, nf // 2)
            sc.render.resolution_percentage = lookdev_scale
            sc.frame_set(mid)
            out_png = os.path.join(lookdev_root, f"lookdev_{sid}_f{mid:03d}.png")
            sc.render.filepath = out_png
            bpy.ops.render.render(write_still=True)
            print(f"LOOKDEV_DONE {sid} @f{mid} in {time.time() - t0:.1f}s -> {out_png}", flush=True)
        else:
            sc.render.resolution_percentage = 100
            sh_dir = os.path.join(frames_root, sid)
            os.makedirs(sh_dir, exist_ok=True)
            sc.frame_start = 1
            sc.frame_end = nf
            sc.render.filepath = os.path.join(sh_dir, "f_")
            sc.render.use_file_extension = True
            sc.render.image_settings.file_format = "PNG"
            bpy.ops.render.render(animation=True)
            encode_frames_cfr(sh_dir, clip_path, fps=fps)
            dt = time.time() - t0
            print(f"RENDER_DONE {sid}: {nf}f in {dt:.1f}s ({dt / max(1, nf):.2f}s/f) -> {clip_path}", flush=True)

    if mode == "verify" and target == "all":
        entries = [(sid, all_shots[sid][0]) for sid in shot_list]
        build_storyboard_sheet(entries, lookdev_root, os.path.join(lookdev_root, storyboard_name))

    print(f"ALL_REQUESTED_DONE ({mode}: {shot_list})", flush=True)
