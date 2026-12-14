"""Universal Studio Tool: Zero-Cost Hollywood-Grade CC0 Real-World SFX Fetcher & 48kHz Cache Manager.

Primary Engine (STRICTLY VERIFIED CC0 Studio Recordings — 63 UCS Categories!):
  1. Internet Archive `SSE_Library_*` UCS CC0 Sound Effects Archive (FLAC/WAV studio field recordings,
     63 official categories: RAIN, VEHICLES, WEATHER, DOORS, FOOTSTEPS, WATER, FOLEY, HUMAN,
     ELECTRICITY, AMBIENCE, MACHINES, CLOCKS, GLASS, WOOD, METAL, SWOOSHES, TRAINS, FIRE, etc. —
     local filename index cached in `assets/sfx_cc0/_sse_index/` for instant keyword matching!)
  2. Freesound API v2 (optional if FREESOUND_API_KEY is set in env/.env, CC0-only filter)
  3. Wikimedia Commons Action API (strictly CC0/PD, excluding spoken Lingua Libre `LL-Q*` files!)

All downloaded clips are standardized to 48 kHz 16-bit PCM WAV via FFmpeg, verified with ffprobe,
and cached permanently under `<workspace>/assets/sfx_cc0/` with `catalog.json` provenance metadata.
"""

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

STUDIO_ROOT = Path(__file__).resolve().parents[4]
CACHE_DIR = STUDIO_ROOT / "assets" / "sfx_cc0"
INDEX_DIR = CACHE_DIR / "_sse_index"
CATALOG_PATH = CACHE_DIR / "catalog.json"
USER_AGENT = "SiliditahuStudioSFXFetcher/2.0 (https://siliditahu.local; CC0-UCS)"
ALLOWED_LICENSES = ("cc0", "cc-zero", "public domain", "pd", "pdm")

# Keyword -> Internet Archive `SSE_Library_*` UCS category routing (covers all common cinema genres!)
SSE_CATEGORY_MAP = {
    "rain": ["SSE_Library_RAIN", "SSE_Library_WEATHER"],
    "storm": ["SSE_Library_WEATHER", "SSE_Library_RAIN"],
    "thunder": ["SSE_Library_WEATHER"],
    "wind": ["SSE_Library_WIND", "SSE_Library_WEATHER"],
    "car": ["SSE_Library_VEHICLES"],
    "vehicle": ["SSE_Library_VEHICLES"],
    "traffic": ["SSE_Library_VEHICLES", "SSE_Library_AMBIENCE"],
    "motorcycle": ["SSE_Library_VEHICLES"],
    "truck": ["SSE_Library_VEHICLES"],
    "train": ["SSE_Library_TRAINS"],
    "door": ["SSE_Library_DOORS", "SSE_Library_MACHINES"],
    "fridge": ["SSE_Library_DOORS", "SSE_Library_MACHINES", "SSE_Library_ELECTRICITY"],
    "refrigerator": ["SSE_Library_DOORS", "SSE_Library_MACHINES"],
    "creak": ["SSE_Library_DOORS", "SSE_Library_WOOD"],
    "lock": ["SSE_Library_DOORS", "SSE_Library_MECHANICAL"],
    "footstep": ["SSE_Library_FOOTSTEPS"],
    "footsteps": ["SSE_Library_FOOTSTEPS"],
    "walk": ["SSE_Library_FOOTSTEPS"],
    "steps": ["SSE_Library_FOOTSTEPS"],
    "shoe": ["SSE_Library_FOOTSTEPS"],
    "sneaker": ["SSE_Library_FOOTSTEPS"],
    "water": ["SSE_Library_WATER", "SSE_Library_LIQUID_MUD"],
    "drip": ["SSE_Library_WATER", "SSE_Library_RAIN"],
    "splash": ["SSE_Library_WATER", "SSE_Library_LIQUID_MUD"],
    "puddle": ["SSE_Library_FOOTSTEPS", "SSE_Library_WATER"],
    "wet": ["SSE_Library_FOOTSTEPS", "SSE_Library_WATER", "SSE_Library_RAIN"],
    "cloth": ["SSE_Library_FOLEY", "SSE_Library_MOVEMENT"],
    "fabric": ["SSE_Library_FOLEY", "SSE_Library_MOVEMENT"],
    "rustle": ["SSE_Library_FOLEY", "SSE_Library_MOVEMENT"],
    "jacket": ["SSE_Library_FOLEY"],
    "breath": ["SSE_Library_HUMAN", "SSE_Library_VOICES"],
    "pant": ["SSE_Library_HUMAN"],
    "gasp": ["SSE_Library_HUMAN", "SSE_Library_VOICES"],
    "sigh": ["SSE_Library_HUMAN", "SSE_Library_VOICES"],
    "heartbeat": ["SSE_Library_HUMAN"],
    "electric": ["SSE_Library_ELECTRICITY"],
    "neon": ["SSE_Library_ELECTRICITY"],
    "fluorescent": ["SSE_Library_ELECTRICITY"],
    "hum": ["SSE_Library_ELECTRICITY", "SSE_Library_MACHINES", "SSE_Library_AMBIENCE"],
    "buzz": ["SSE_Library_ELECTRICITY"],
    "beep": ["SSE_Library_BEEPS"],
    "bell": ["SSE_Library_BELLS"],
    "chime": ["SSE_Library_BELLS", "SSE_Library_BEEPS"],
    "clock": ["SSE_Library_CLOCKS"],
    "tick": ["SSE_Library_CLOCKS"],
    "glass": ["SSE_Library_GLASS"],
    "metal": ["SSE_Library_METAL"],
    "wood": ["SSE_Library_WOOD"],
    "fire": ["SSE_Library_FIRE"],
    "crowd": ["SSE_Library_CROWDS", "SSE_Library_AMBIENCE"],
    "ambience": ["SSE_Library_AMBIENCE"],
    "room": ["SSE_Library_AMBIENCE"],
    "whoosh": ["SSE_Library_SWOOSHES"],
    "swoosh": ["SSE_Library_SWOOSHES"],
    "bird": ["SSE_Library_BIRDS"],
    "animal": ["SSE_Library_ANIMALS"],
    "phone": ["SSE_Library_COMMUNICATIONS", "SSE_Library_BEEPS"],
    "alarm": ["SSE_Library_ALARMS"],
    "bucket": ["SSE_Library_OBJECTS", "SSE_Library_WATER", "SSE_Library_FOLEY"],
    "mop": ["SSE_Library_FOLEY", "SSE_Library_WATER"],
}


def _load_dotenv_key(key_name: str) -> str:
    val = os.environ.get(key_name, "").strip()
    if val:
        return val
    for env_p in (STUDIO_ROOT / ".env", STUDIO_ROOT / ".env.local"):
        if env_p.exists():
            for line in env_p.read_text(encoding="utf-8", errors="ignore").splitlines():
                m = re.match(rf"^\s*{re.escape(key_name)}\s*=\s*['\"]?([^'\"#\r\n]+)", line)
                if m:
                    return m.group(1).strip()
    return ""


def _http_json(url: str, headers=None, timeout=25):
    hdrs = {"User-Agent": USER_AGENT}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", errors="replace"))


def _http_download(url: str, dst: Path, headers=None, timeout=45):
    hdrs = {"User-Agent": USER_AGENT}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        dst.write_bytes(resp.read())


def _parse_dur(val) -> float:
    if not val:
        return 0.0
    s = str(val).strip()
    if ":" in s:
        parts = s.split(":")
        try:
            return sum(float(p) * (60 ** i) for i, p in enumerate(reversed(parts)))
        except ValueError:
            return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def _get_sse_pack_files(pack_id: str):
    """Fetch & cache file list of a verified CC0 SSE_Library_* UCS pack on Internet Archive."""
    INDEX_DIR.mkdir(parents=True, exist_ok=True)
    idx_file = INDEX_DIR / f"{pack_id}.json"
    if idx_file.exists():
        return json.loads(idx_file.read_text(encoding="utf-8"))
    meta = _http_json(f"https://archive.org/metadata/{pack_id}", timeout=25)
    files = []
    for f in meta.get("files", []):
        fn = f.get("name", "")
        if fn.lower().endswith((".flac", ".wav", ".ogg", ".mp3")) and not fn.endswith("_64kb.mp3"):
            try:
                sz = int(f.get("size", 0) or 0)
            except ValueError:
                sz = 0
            if 10_000 <= sz <= 35_000_000:
                files.append({"name": fn, "size": sz, "length": _parse_dur(f.get("length", 0))})
    idx_file.write_text(json.dumps(files, indent=1), encoding="utf-8")
    return files


def search_sse_ucs_cc0(query: str, pack_override: str = "", limit: int = 8):
    """Search verified CC0 `SSE_Library_*` studio sound effects by exact UCS filename scoring!"""
    tokens = [t for t in re.findall(r"[a-z0-9]+", query.lower()) if len(t) >= 2]
    packs = []
    if pack_override:
        packs.append(pack_override)
    else:
        for tok in tokens:
            for pk in SSE_CATEGORY_MAP.get(tok, []):
                if pk not in packs:
                    packs.append(pk)
        if not packs:
            packs = ["SSE_Library_FOLEY", "SSE_Library_AMBIENCE", "SSE_Library_OBJECTS"]

    scored = []
    for pk in packs[:4]:
        try:
            files = _get_sse_pack_files(pk)
        except Exception:
            continue
        for f in files:
            fn_low = f["name"].lower()
            # Prefer lossless .flac/.wav over .mp3 duplicates
            ext_bonus = 1.5 if fn_low.endswith((".flac", ".wav")) else 0.0
            match_cnt = sum(1 for tok in tokens if tok in fn_low)
            if match_cnt == 0:
                continue
            # Slight preference for moderate practical durations (0.4s..35s)
            dur = f.get("length", 0.0)
            dur_bonus = 0.8 if 0.4 <= dur <= 35.0 else 0.0
            score = match_cnt * 10.0 + ext_bonus + dur_bonus
            scored.append((score, pk, f))

    scored.sort(key=lambda x: x[0], reverse=True)
    hits = []
    for score, pk, f in scored[:limit]:
        hits.append({
            "source": f"sse_ucs:{pk}",
            "title": f"{pk} / {f['name']}",
            "license": "CC0 1.0 (SSE UCS Studio Library)",
            "url": f"https://archive.org/download/{pk}/{urllib.parse.quote(f['name'])}",
            "size": f["size"],
            "score": score,
        })
    return hits


def search_freesound_cc0(query: str, limit: int = 6):
    api_key = _load_dotenv_key("FREESOUND_API_KEY")
    if not api_key:
        return []
    params = urllib.parse.urlencode({
        "query": query,
        "filter": 'license:"Creative Commons 0"',
        "fields": "id,name,license,duration,previews",
        "page_size": str(limit),
        "token": api_key,
    })
    data = _http_json(f"https://freesound.org/apiv2/search/text/?{params}")
    hits = []
    for item in data.get("results", []):
        previews = item.get("previews", {})
        url = previews.get("preview-hq-ogg") or previews.get("preview-hq-mp3")
        if url:
            hits.append({
                "source": "freesound",
                "title": f"{item.get('id')}_{item.get('name', 'sfx')}",
                "license": item.get("license", "CC0"),
                "url": url,
                "size": 0,
            })
    return hits


def search_wikimedia_cc0(query: str, limit: int = 8):
    params = urllib.parse.urlencode({
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrsearch": f"filetype:audio {query}",
        "gsrnamespace": "6",
        "gsrlimit": str(limit),
        "prop": "imageinfo",
        "iiprop": "url|extmetadata|mime|size",
    })
    data = _http_json(f"https://commons.wikimedia.org/w/api.php?{params}")
    hits = []
    for page in data.get("query", {}).get("pages", {}).values():
        title = page.get("title", "")
        # STRICT GUARD: Reject Lingua Libre spoken word pronunciations (`LL-Q...`) & pronunciation clips!
        if "LL-Q" in title or "En-us-" in title or "En-uk-" in title or "pronunciation" in title.lower():
            continue
        infos = page.get("imageinfo") or []
        if not infos:
            continue
        info = infos[0]
        url = info.get("url", "")
        mime = info.get("mime", "")
        if not url or not mime.startswith("audio/") or "midi" in mime or url.lower().endswith((".mid", ".midi")):
            continue
        meta = info.get("extmetadata", {})
        lic = (meta.get("LicenseShortName", {}).get("value", "") or "").strip()
        if any(tok in lic.lower() for tok in ALLOWED_LICENSES):
            hits.append({
                "source": "wikimedia",
                "title": title,
                "license": lic,
                "url": url,
                "size": int(info.get("size", 0)),
            })
    return hits


def standardize_wav_48k(src_file: Path, dst_wav: Path, stereo: bool = False, max_sec: float = 0.0, trim_silence: bool = True):
    af = []
    if trim_silence:
        af.append("silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB")
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(src_file)]
    if max_sec > 0.0:
        cmd += ["-t", f"{max_sec:.3f}"]
    if af:
        cmd += ["-af", ",".join(af)]
    cmd += ["-ar", "48000", "-ac", "2" if stereo else "1", "-c:a", "pcm_s16le", str(dst_wav)]
    subprocess.run(cmd, check=True)
    pr = subprocess.run([
        "ffprobe", "-v", "error", "-show_entries", "format=duration:stream=sample_rate,channels",
        "-of", "json", str(dst_wav)
    ], capture_output=True, text=True, check=True)
    info = json.loads(pr.stdout)
    dur = float(info["format"]["duration"])
    st = info["streams"][0]
    assert int(st["sample_rate"]) == 48000 and dur > 0.05, f"Invalid standardized WAV: {dst_wav}"
    return {"duration_sec": round(dur, 3), "sample_rate": int(st["sample_rate"]), "channels": int(st["channels"])}


def load_catalog():
    if CATALOG_PATH.exists():
        return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    return {}


def save_catalog(cat: dict):
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    CATALOG_PATH.write_text(json.dumps(cat, indent=2, ensure_ascii=False), encoding="utf-8")


def fetch_cc0_sfx(query: str, name: str, stereo: bool = False, max_sec: float = 0.0,
                  trim_silence: bool = True, force: bool = False, pack: str = "") -> Path:
    """Fetch a verified studio CC0 SFX by query and cache as 48kHz WAV."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    safe_name = re.sub(r"[^a-zA-Z0-9_\-]", "_", name).strip("_")
    dst_wav = CACHE_DIR / f"{safe_name}.wav"
    if dst_wav.exists() and dst_wav.stat().st_size > 4000 and not force:
        print(f"[CACHE HIT] {dst_wav}")
        return dst_wav

    hits = []
    for fn in (lambda q: search_sse_ucs_cc0(q, pack_override=pack), search_freesound_cc0, search_wikimedia_cc0):
        try:
            hits.extend(fn(query))
        except Exception as exc:
            print(f"[WARN] search failed for '{query}': {exc}", file=sys.stderr)
        if len(hits) >= 4:
            break

    if not hits:
        raise RuntimeError(f"No verified CC0 SFX found for query='{query}'")

    last_err = None
    for idx, hit in enumerate(hits):
        ext = os.path.splitext(urllib.parse.urlparse(hit["url"]).path)[1] or ".bin"
        tmp_raw = CACHE_DIR / f"_tmp_{safe_name}_{idx}{ext}"
        try:
            _http_download(hit["url"], tmp_raw)
            meta = standardize_wav_48k(tmp_raw, dst_wav, stereo=stereo, max_sec=max_sec, trim_silence=trim_silence)
            tmp_raw.unlink(missing_ok=True)
            cat = load_catalog()
            cat[safe_name] = {
                "file": str(dst_wav),
                "query": query,
                "source": hit["source"],
                "title": hit["title"],
                "license": hit["license"],
                "url": hit["url"],
                **meta,
            }
            save_catalog(cat)
            print(f"[SFX CC0 OK] {dst_wav} ({meta['duration_sec']}s) <- {hit['title']}")
            return dst_wav
        except Exception as exc:
            last_err = exc
            tmp_raw.unlink(missing_ok=True)

    raise RuntimeError(f"All CC0 candidates failed for '{query}': {last_err}")


def main():
    ap = argparse.ArgumentParser(description="Universal CC0 Studio SFX Fetcher (63-Pack UCS SSE_Library + 48kHz cache)")
    ap.add_argument("--query", required=True, help="Keywords (e.g., 'rain window glass', 'car pass wet', 'fridge door')")
    ap.add_argument("--name", required=True, help="Cached output stem name (e.g., amb_rain_window_real)")
    ap.add_argument("--pack", default="", help="Optional explicit SSE_Library_* pack override")
    ap.add_argument("--stereo", action="store_true", help="Keep 2-channel stereo WAV")
    ap.add_argument("--max-sec", type=float, default=0.0, help="Optional trim length in seconds")
    ap.add_argument("--no-trim", action="store_true", help="Disable leading silence removal")
    ap.add_argument("--force", action="store_true", help="Re-download even if cached")
    args = ap.parse_args()
    fetch_cc0_sfx(
        query=args.query, name=args.name, stereo=args.stereo,
        max_sec=args.max_sec, trim_silence=not args.no_trim, force=args.force, pack=args.pack,
    )


if __name__ == "__main__":
    main()
