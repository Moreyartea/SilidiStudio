"""Structured video output mapping with short titles & automatic 2-version rolling retention.

Layout:
    <workspace_root>/output/<Judul Pendek>/<Judul Pendek> - Versi <N>.mp4

Retention rule (default max_keep=2):
    - Render 1 -> keeps [Versi 1]
    - Render 2 -> keeps [Versi 1, Versi 2]
    - Render 3 -> deletes Versi 1 automatically, keeps [Versi 2, Versi 3]
    - Render 4 -> deletes Versi 2 automatically, keeps [Versi 3, Versi 4]
Deletion only runs AFTER the new version is written and verified non-empty.
"""

import argparse
import os
import re
import shutil
from pathlib import Path

MIN_VALID_BYTES = 100_000


def resolve_default_output_root() -> Path:
    env_root = os.environ.get("SILIDI_OUTPUT_ROOT", "").strip()
    if env_root:
        return Path(env_root).resolve()
    # .agents/skills/blender-cinema/lib/output_manager.py -> parents[4] is workspace root
    return Path(__file__).resolve().parents[4] / "output"


def sanitize_short_title(title: str, max_len: int = 48) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]+', " ", title or "").strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    if not cleaned:
        return "Video"
    if len(cleaned) <= max_len:
        return cleaned
    cut = cleaned[:max_len].rsplit(" ", 1)[0].strip()
    return cut or cleaned[:max_len].strip()


def _version_pattern(short_title: str, suffix: str = "") -> re.Pattern:
    label = f"{short_title} {suffix}".strip() if suffix else short_title
    return re.compile(rf"^{re.escape(label)} - Versi (\d+)\.mp4$", re.IGNORECASE)


def list_versions(title_dir: Path, short_title: str, suffix: str = "") -> list[tuple[int, Path]]:
    if not title_dir.exists():
        return []
    pat = _version_pattern(short_title, suffix)
    found: list[tuple[int, Path]] = []
    for entry in title_dir.iterdir():
        if not entry.is_file():
            continue
        m = pat.match(entry.name)
        if m:
            found.append((int(m.group(1)), entry))
    found.sort(key=lambda item: item[0])
    return found


def next_version_path(
    short_title: str,
    output_root: str | Path | None = None,
    suffix: str = "",
) -> tuple[int, Path]:
    safe_title = sanitize_short_title(short_title)
    root = Path(output_root).resolve() if output_root else resolve_default_output_root()
    title_dir = root / safe_title
    title_dir.mkdir(parents=True, exist_ok=True)
    existing = list_versions(title_dir, safe_title, suffix)
    next_ver = (existing[-1][0] + 1) if existing else 1
    label = f"{safe_title} {suffix}".strip() if suffix else safe_title
    return next_ver, title_dir / f"{label} - Versi {next_ver}.mp4"


def _remove_sidecars(mp4_path: Path) -> None:
    stem = str(mp4_path)[:-4] if mp4_path.name.lower().endswith(".mp4") else str(mp4_path)
    for ext in ("_meta.json", "_thumb.jpg", "_thumb.png", "_watch_grid.jpg"):
        sidecar = Path(f"{stem}{ext}")
        if sidecar.exists():
            try:
                sidecar.unlink()
            except OSError:
                pass


def prune_old_versions(
    title_dir: str | Path,
    short_title: str,
    max_keep: int = 2,
    suffix: str = "",
) -> list[Path]:
    safe_title = sanitize_short_title(short_title)
    tdir = Path(title_dir)
    versions = list_versions(tdir, safe_title, suffix)
    if max_keep < 1 or len(versions) <= max_keep:
        return []
    to_delete = versions[:-max_keep]
    removed: list[Path] = []
    for _ver, path in to_delete:
        try:
            path.unlink()
            _remove_sidecars(path)
            removed.append(path)
        except OSError as exc:
            print(f"[output_manager] WARN failed deleting {path}: {exc}")
    return removed


def publish_versioned_video(
    src_mp4: str | Path,
    short_title: str,
    output_root: str | Path | None = None,
    max_keep: int = 2,
    move: bool = False,
    suffix: str = "",
    min_valid_bytes: int = MIN_VALID_BYTES,
) -> dict:
    src = Path(src_mp4).resolve()
    if not src.exists():
        raise FileNotFoundError(f"Source MP4 not found: {src}")
    size = src.stat().st_size
    if size < min_valid_bytes:
        raise ValueError(f"Source MP4 too small ({size} bytes < {min_valid_bytes}); aborting publish & retention.")

    safe_title = sanitize_short_title(short_title)
    ver, dst = next_version_path(safe_title, output_root=output_root, suffix=suffix)
    tmp_dst = dst.with_suffix(".mp4.tmp")

    if move:
        shutil.move(str(src), str(tmp_dst))
    else:
        shutil.copy2(str(src), str(tmp_dst))

    if not tmp_dst.exists() or tmp_dst.stat().st_size < min_valid_bytes:
        raise RuntimeError(f"Published temp file invalid: {tmp_dst}")

    os.replace(str(tmp_dst), str(dst))
    deleted = prune_old_versions(dst.parent, safe_title, max_keep=max_keep, suffix=suffix)
    kept = [p for _, p in list_versions(dst.parent, safe_title, suffix=suffix)]

    result = {
        "short_title": safe_title,
        "version": ver,
        "published_path": str(dst),
        "kept_paths": [str(p) for p in kept],
        "deleted_paths": [str(p) for p in deleted],
    }
    print(f"[output_manager] PUBLISHED: {dst} (kept={len(kept)}, deleted={len(deleted)})")
    for d in deleted:
        print(f"[output_manager] AUTO_DELETED_OLD: {d}")
    return result


def main():
    parser = argparse.ArgumentParser(description="Publish an MP4 into output/<Short Title>/<Short Title> - Versi N.mp4 with 2-version rolling retention.")
    parser.add_argument("--src", required=True, help="Path to finished MP4 file.")
    parser.add_argument("--title", required=True, help="Short human-readable video title (e.g. 'Pencurian Emas').")
    parser.add_argument("--output-root", default="", help="Optional override for output root directory.")
    parser.add_argument("--max-keep", type=int, default=2, help="Maximum versions to retain (default: 2).")
    parser.add_argument("--move", action="store_true", help="Move instead of copy source file.")
    parser.add_argument("--suffix", default="", help="Optional aspect/variant tag (leave empty for default).")
    args = parser.parse_args()

    publish_versioned_video(
        src_mp4=args.src,
        short_title=args.title,
        output_root=args.output_root or None,
        max_keep=args.max_keep,
        move=args.move,
        suffix=args.suffix,
    )


if __name__ == "__main__":
    main()
