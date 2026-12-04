#!/usr/bin/env python3
"""TTS synthesis backend for stickman-video using Gemini TTS (google-genai) and Edge-TTS.

Supports:
- Primary: Gemini TTS via official `google-genai` SDK (`gemini-2.5-flash-preview-tts` default),
  separated director style prompt, raw PCM -> WAV via `wave`, and FFmpeg standardization
  (44.1kHz, mono, `silenceremove`, `loudnorm`).
- Fallback: Edge-TTS (no API key) with `id-ID-ArdiNeural` (rate +16%, pitch -2Hz) and
  override support for `id-ID-GadisNeural` (rate +14%), standardized via the same FFmpeg chain.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import time
import wave
from pathlib import Path
from typing import Any

DEFAULT_GEMINI_MODEL = "gemini-2.5-flash-preview-tts"
DEFAULT_GEMINI_VOICE = "Puck"
ALLOWED_GEMINI_VOICES = ("Puck", "Charon", "Fenrir", "Kore", "Aoede")

DEFAULT_DIRECTOR_STYLE_ID = (
    "Bacakan teks berikut dalam bahasa Indonesia dengan gaya narator edukasi YouTube Shorts "
    "yang santai, ekspresif, ritme dinamis, dan artikulasi jelas. Hanya ucapkan teks di dalam tanda kutip:"
)
DEFAULT_DIRECTOR_STYLE_EN = (
    "Read the following text in English in the style of a casual, expressive, dynamically paced, "
    "and clearly articulated YouTube Shorts educational narrator. Only speak the text inside the quotation marks:"
)

DEFAULT_EDGE_VOICE = "id-ID-ArdiNeural"
EDGE_VOICE_PRESETS: dict[str, dict[str, str]] = {
    "id-ID-ArdiNeural": {"rate": "+16%", "pitch": "-2Hz"},
    "id-ID-GadisNeural": {"rate": "+14%", "pitch": "+0Hz"},
    "en-US-GuyNeural": {"rate": "+10%", "pitch": "+0Hz"},
    "en-US-JennyNeural": {"rate": "+10%", "pitch": "+0Hz"},
}

TARGET_SAMPLE_RATE = 44100
TARGET_CHANNELS = 1
RAW_GEMINI_SAMPLE_RATE = 24000


class PermanentTTSError(RuntimeError):
    """Raised when a TTS provider fails permanently (auth/quota/invalid request)."""

    def __init__(self, message: str, reason: str = "permanent_error", status_code: int | None = None):
        super().__init__(message)
        self.reason = reason
        self.status_code = status_code


class RetryableTTSError(RuntimeError):
    """Raised when a TTS call fails transiently (e.g., HTTP 429 RPM limit or 5xx)."""

    def __init__(self, message: str, status_code: int | None = None, retry_after_sec: float | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.retry_after_sec = retry_after_sec


def load_env_files(start_dir: Path | None = None) -> None:
    """Load key=value pairs from nearby .env files without overwriting existing env vars."""
    candidates: list[Path] = []
    base = (start_dir or Path(__file__).resolve()).resolve()
    for parent in [base, *base.parents]:
        env_path = parent / ".env"
        if env_path.is_file():
            candidates.append(env_path)
        if (parent / ".git").exists():
            break

    # Apply nearest .env first, without overwriting process env
    for env_path in candidates:
        try:
            for raw_line in env_path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = val
        except OSError:
            continue


def build_director_prompt(narration_text: str, style_prompt: str) -> str:
    """Separate the director style instruction from the quoted narration text."""
    clean = re.sub(r"\s+", " ", narration_text.replace('"', "'")).strip()
    if not clean:
        raise PermanentTTSError("Teks narasi kosong setelah pembersihan.", reason="empty_text")
    style = style_prompt.strip() or DEFAULT_DIRECTOR_STYLE_ID
    return f'{style}\n\n"{clean}"'


def parse_sample_rate_from_mime(mime_type: str | None, default: int = RAW_GEMINI_SAMPLE_RATE) -> int:
    """Extract sample rate from MIME type (e.g., 'audio/L16;codec=pcm;rate=24000')."""
    if not mime_type:
        return default
    match = re.search(r"rate\s*=\s*(\d+)", mime_type, flags=re.IGNORECASE)
    if match:
        rate = int(match.group(1))
        if 8000 <= rate <= 192000:
            return rate
    return default


def wrap_pcm_to_wav(pcm_bytes: bytes, wav_path: str | Path, sample_rate: int = RAW_GEMINI_SAMPLE_RATE) -> Path:
    """Wrap raw 16-bit signed little-endian mono PCM bytes into a valid RIFF WAV via `wave`."""
    out_path = Path(wav_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if len(pcm_bytes) < 2:
        raise RuntimeError("Data PCM kosong atau terlalu pendek untuk dibungkus menjadi WAV.")

    # Ensure integral number of 16-bit frames
    usable_len = len(pcm_bytes) - (len(pcm_bytes) % 2)
    aligned_pcm = pcm_bytes[:usable_len]

    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)  # 16-bit signed little-endian
        wf.setframerate(sample_rate)
        wf.writeframes(aligned_pcm)

    return out_path


def probe_audio_info(file_path: str | Path) -> dict[str, Any]:
    """Probe audio duration, sample rate, channels, and codec using ffprobe."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=codec_name,sample_rate,channels",
        "-show_entries",
        "format=duration",
        "-of",
        "json",
        str(file_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    data = json.loads(proc.stdout or "{}")
    stream = (data.get("streams") or [{}])[0]
    fmt = data.get("format") or {}
    duration = float(fmt.get("duration") or 0.0)
    sample_rate = int(stream.get("sample_rate") or 0)
    channels = int(stream.get("channels") or 0)
    codec = str(stream.get("codec_name") or "")
    return {
        "durationSec": duration,
        "sampleRate": sample_rate,
        "channels": channels,
        "codec": codec,
    }


def standardize_audio_ffmpeg(input_path: str | Path, output_wav_path: str | Path) -> dict[str, Any]:
    """Convert raw audio to pipeline standard: 44.1kHz, mono, pcm_s16le WAV, trimmed & loudnormed."""
    out_path = Path(output_wav_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = out_path.with_suffix(".tmp.wav")

    # Gentle edge-only silence trim (-56dB) + 15ms/35ms micro-fades (zero mid-word chop or hard-cut clicks), warm EQ & -14 LUFS loudnorm.
    full_filter = (
        "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-56dB,"
        "afade=t=in:st=0:d=0.015,"
        "areverse,"
        "silenceremove=start_periods=1:start_duration=0.04:start_threshold=-56dB,"
        "afade=t=in:st=0:d=0.035,"
        "areverse,"
        "highpass=f=80,"
        "equalizer=f=220:width_type=o:width=1.2:g=2.2,"
        "equalizer=f=3100:width_type=o:width=1.3:g=2.0,"
        "loudnorm=I=-14:TP=-1.0:LRA=11,"
        "apad=pad_dur=0.06"
    )
    fallback_filter = "afade=t=in:st=0:d=0.015,areverse,afade=t=in:st=0:d=0.035,areverse,loudnorm=I=-14:TP=-1.0:LRA=11,apad=pad_dur=0.06"

    def run_ffmpeg(af_filter: str) -> None:
        cmd = [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(input_path),
            "-af",
            af_filter,
            "-ar",
            str(TARGET_SAMPLE_RATE),
            "-ac",
            str(TARGET_CHANNELS),
            "-c:a",
            "pcm_s16le",
            str(tmp_out),
        ]
        subprocess.run(cmd, capture_output=True, text=True, check=True)

    try:
        try:
            run_ffmpeg(full_filter)
            info = probe_audio_info(tmp_out)
            if info["durationSec"] < 0.12:
                raise RuntimeError("silenceremove trimmed audio too aggressively")
        except Exception:
            run_ffmpeg(fallback_filter)
            info = probe_audio_info(tmp_out)
            if info["durationSec"] <= 0.0:
                raise RuntimeError("FFmpeg produced empty audio output")

        os.replace(tmp_out, out_path)
        return info
    finally:
        if tmp_out.exists():
            try:
                tmp_out.unlink()
            except OSError:
                pass


def _extract_retry_delay_sec(message: str) -> float | None:
    match = re.search(r"retry(?:\s+in|\s+after)?\s*[:=]?\s*(\d+(?:\.\d+)?)\s*s", message, flags=re.IGNORECASE)
    if match:
        return float(match.group(1))
    return None


def _classify_gemini_exception(exc: Exception) -> PermanentTTSError | RetryableTTSError:
    msg = str(exc)
    status_code: int | None = getattr(exc, "code", None)
    status_text: str = str(getattr(exc, "status", "") or "").upper()
    upper_msg = msg.upper()

    is_rate_limit = status_code == 429 or "RESOURCE_EXHAUSTED" in status_text or "RESOURCE_EXHAUSTED" in upper_msg or "429" in msg
    if is_rate_limit:
        # Daily/zero quota exhaustion cannot recover within short retries
        if "LIMIT: 0" in upper_msg or "PERDAY" in upper_msg or "DAILY" in upper_msg:
            return PermanentTTSError(msg, reason="quota_exhausted", status_code=429)
        return RetryableTTSError(msg, status_code=429, retry_after_sec=_extract_retry_delay_sec(msg))

    if status_code in (400, 401, 403, 404) or "API_KEY_INVALID" in upper_msg or "PERMISSION_DENIED" in upper_msg:
        return PermanentTTSError(msg, reason="auth_or_invalid_request", status_code=status_code)

    if status_code in (500, 502, 503, 504) or isinstance(exc, (TimeoutError, ConnectionError, OSError)):
        return RetryableTTSError(msg, status_code=status_code)

    if "UNAVAILABLE" in upper_msg or "TIMEOUT" in upper_msg or "TIMED OUT" in upper_msg:
        return RetryableTTSError(msg, status_code=status_code)

    return PermanentTTSError(msg, reason="gemini_error", status_code=status_code)


def _extract_audio_blob_from_response(response: Any) -> tuple[bytes, str | None]:
    candidates = getattr(response, "candidates", None) or []
    for cand in candidates:
        content = getattr(cand, "content", None)
        parts = getattr(content, "parts", None) or []
        for part in parts:
            inline = getattr(part, "inline_data", None)
            if inline is not None and getattr(inline, "data", None):
                raw_data = inline.data
                if isinstance(raw_data, str):
                    audio_bytes = base64.b64decode(raw_data)
                else:
                    audio_bytes = bytes(raw_data)
                mime_type = getattr(inline, "mime_type", None)
                return audio_bytes, mime_type
    raise RuntimeError("Respons Gemini TTS tidak mengandung inline_data audio.")


def synthesize_gemini_tts(
    *,
    text: str,
    output_wav_path: str | Path,
    voice: str = DEFAULT_GEMINI_VOICE,
    style_prompt: str = DEFAULT_DIRECTOR_STYLE_ID,
    model: str | None = None,
    api_key: str | None = None,
    max_retries: int = 4,
    base_backoff_sec: float = 2.0,
    client: Any | None = None,
) -> dict[str, Any]:
    """Generate scene narration using official `google-genai` SDK and standardize via FFmpeg."""
    resolved_key = api_key or os.environ.get("GEMINI_API_KEY", "").strip()
    if client is None and not resolved_key:
        raise PermanentTTSError("GEMINI_API_KEY tidak tersedia di environment.", reason="missing_api_key")

    resolved_model = (model or os.environ.get("GEMINI_TTS_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    resolved_voice = voice.strip() if voice and voice.strip() in ALLOWED_GEMINI_VOICES else DEFAULT_GEMINI_VOICE

    from google import genai
    from google.genai import types

    spoken_text = _apply_indonesian_phonetics(text)
    prompt = build_director_prompt(spoken_text, style_prompt)
    active_client = client or genai.Client(
        api_key=resolved_key,
        http_options=types.HttpOptions(api_version="v1beta"),
    )
    config = types.GenerateContentConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(
                    voice_name=resolved_voice,
                )
            )
        ),
    )

    last_exc: Exception | None = None
    response: Any = None
    for attempt in range(1, max_retries + 1):
        try:
            response = active_client.models.generate_content(
                model=resolved_model,
                contents=prompt,
                config=config,
            )
            break
        except Exception as exc:
            classified = _classify_gemini_exception(exc)
            last_exc = classified
            if isinstance(classified, PermanentTTSError):
                raise classified from exc
            if attempt >= max_retries:
                raise PermanentTTSError(
                    f"Gemini TTS gagal setelah {max_retries} percobaan: {classified}",
                    reason="retries_exhausted",
                    status_code=classified.status_code,
                ) from exc
            backoff = base_backoff_sec * (2 ** (attempt - 1)) + random.uniform(0.1, 0.5)
            if classified.retry_after_sec is not None:
                backoff = min(30.0, max(backoff, classified.retry_after_sec))
            print(
                f"[tts-py] Gemini HTTP {classified.status_code or '?'} pada percobaan {attempt}/{max_retries}; "
                f"retry dalam {backoff:.1f}s...",
                file=sys.stderr,
            )
            time.sleep(backoff)

    if response is None:
        raise PermanentTTSError(f"Gemini TTS tidak mengembalikan respons: {last_exc}", reason="no_response")

    raw_bytes, mime_type = _extract_audio_blob_from_response(response)
    sample_rate = parse_sample_rate_from_mime(mime_type, default=RAW_GEMINI_SAMPLE_RATE)

    with tempfile.TemporaryDirectory(prefix="stickman_gemini_") as tmp_dir:
        raw_wav = Path(tmp_dir) / "raw_gemini.wav"
        if raw_bytes[:4] == b"RIFF":
            raw_wav.write_bytes(raw_bytes)
        else:
            wrap_pcm_to_wav(raw_bytes, raw_wav, sample_rate=sample_rate)

        info = standardize_audio_ffmpeg(raw_wav, output_wav_path)

    return {
        "ok": True,
        "provider": "gemini",
        "model": resolved_model,
        "voice": resolved_voice,
        "style": style_prompt,
        "rate": "",
        "pitch": "",
        "rawSampleRate": sample_rate,
        "outputPath": str(Path(output_wav_path).resolve()),
        **info,
    }


async def _edge_tts_to_file(text: str, voice: str, rate: str, pitch: str, out_mp3: Path) -> None:
    import edge_tts

    communicate = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
    await communicate.save(str(out_mp3))


def _apply_indonesian_phonetics(text: str) -> str:
    """Apply subtle phonetic spellings strictly at synthesis time without altering subtitle text."""
    # Case-insensitive literary/domain terms
    ci_replacements = [
        (r"\bearworm\b", "ir-worm"),
        (r"\bKelly\b", "Keli"),
        (r"\bBeaman\b", "Bimen"),
        (r"\bZeigarnik\b", "Zei-gar-nik"),
        (r"\bAndrew\b", "Endru"),
        (r"\bGallup\b", "Gal-lap"),
        (r"\bIvan\b", "I-van"),
        (r"\bNorscia\b", "Nor-sya"),
        (r"\bINMI\b", "I-N-M-I"),
        (r"\bstdio\b", "es-te-di-ai-o"),
        (r"\bReAct\b", "ri-ekt"),
        (r"\bsafetensors\b", "seif-tensors"),
        (r"\btemperature\b", "temperacur"),
        (r"\binference\b", "inferens"),
        (r"\bstateless\b", "steit-les"),
        (r"\bbackpropagation\b", "bek-propa-geisyen"),
        (r"\bcontext\s+window\b", "konteks windo"),
        (r"\bcontext\s+rot\b", "konteks rot"),
        (r"\bfunction\s+calling\b", "fangsyen koling"),
        (r"\bprompt\s+injection\b", "promp injeksyen"),
        (r"\bembedding\b", "embeding"),
        (r"\brefactor\b", "rifektor"),
        (r"\bguardrail\b", "gard-reil"),
        (r"\bsandbox\b", "send-boks"),
        (r"\bhardcode\b", "hard-koud"),
        (r"\bdiscovery\b", "diskaveri"),
        (r"\bstartup\b", "start-ap"),
        (r"\bdeployment\b", "diploi-men"),
        (r"\bdeploy\b", "diploi"),
        (r"\bfill-in-the-middle\b", "fil in de midel"),
    ]
    # Case-sensitive uppercase technical acronyms (avoid false positives on lowercase words)
    cs_replacements = [
        (r"\bREST\s+API\b", "rest ei-pi-ai"),
        (r"\bJSON-RPC\b", "jei-sen er-pi-si"),
        (r"\bUSB-C\b", "yu-es-bi si"),
        (r"\bAI\b", "ei-ai"),
        (r"\bLLM\b", "el-el-em"),
        (r"\bMCP\b", "em-si-pi"),
        (r"\bA2A\b", "ei tu ei"),
        (r"\bAPI\b", "ei-pi-ai"),
        (r"\bRLHF\b", "er-el-ha-ef"),
        (r"\bRAG\b", "reg"),
        (r"\bGPU\b", "ji-pi-yu"),
        (r"\bUI\b", "yu-ai"),
        (r"\bPDF\b", "pe-de-ef"),
        (r"\bPR\b", "pull request"),
        (r"\bGPT\b", "ji-pi-ti"),
        (r"\bQA\b", "kyu-ei"),
        (r"\bDB\b", "database"),
    ]
    out = text
    for pat, rep in cs_replacements:
        out = re.sub(pat, rep, out)
    for pat, rep in ci_replacements:
        out = re.sub(pat, rep, out, flags=re.IGNORECASE)
    return out


def _split_expressive_clauses(text: str) -> list[str]:
    """Split narration into natural prosodic clauses preserving punctuation boundaries."""
    raw_parts = [p.strip() for p in re.findall(r"[^.!?,…]+(?:\.{3}|[.!?,…])?", text) if p.strip()]
    if len(raw_parts) <= 1:
        return raw_parts or [text]

    merged: list[str] = []
    for part in raw_parts:
        words_in_part = part.rstrip(".!?,… ").split()
        # Attach single tiny transition/comma fragment only if not marked by dramatic ellipsis/question/exclamation
        if (
            merged
            and len(words_in_part) <= 2
            and not part.endswith(("?", "!", "..."))
            and not merged[-1].endswith(("?", "!", "...", "."))
        ):
            merged[-1] = f"{merged[-1]} {part}"
        else:
            merged.append(part)
    return merged


def _shift_rate(base_rate: str, delta_pct: int) -> str:
    m = re.match(r"([+-]?\d+)\s*%", base_rate.strip())
    base = int(m.group(1)) if m else 6
    val = max(-25, min(35, base + delta_pct))
    return f"{val:+d}%"


def _shift_pitch(base_pitch: str, delta_hz: int) -> str:
    m = re.match(r"([+-]?\d+)\s*Hz", base_pitch.strip(), flags=re.IGNORECASE)
    base = int(m.group(1)) if m else -2
    val = max(-25, min(25, base + delta_hz))
    return f"{val:+d}Hz"


def _clause_prosody(clause: str, base_rate: str, base_pitch: str) -> tuple[str, str, int]:
    """Determine dynamic pitch, rate, and trailing pause duration (ms) per clause."""
    stripped = clause.strip()
    is_research = bool(re.search(r"\b(riset|psikologi|zeigarnik|pertama|kedua|otak)\b", stripped, flags=re.IGNORECASE))
    if stripped.endswith("..."):
        return _shift_rate(base_rate, -5), _shift_pitch(base_pitch, -2), 230
    if stripped.endswith("?"):
        return _shift_rate(base_rate, +4), _shift_pitch(base_pitch, +7), 200
    if stripped.endswith("!"):
        return _shift_rate(base_rate, +6), _shift_pitch(base_pitch, +8), 185
    if is_research:
        return _shift_rate(base_rate, -2), _shift_pitch(base_pitch, -1), 160
    if stripped.endswith("."):
        return _shift_rate(base_rate, 0), _shift_pitch(base_pitch, +1), 175
    return _shift_rate(base_rate, +1), _shift_pitch(base_pitch, +2), 115


async def _synth_clauses_parallel(
    clauses: list[tuple[str, str, str, Path]],
    voice: str,
) -> None:
    import edge_tts

    await asyncio.gather(
        *(edge_tts.Communicate(txt, voice, rate=r, pitch=p).save(str(path)) for txt, r, p, path in clauses)
    )


def synthesize_edge_tts(
    *,
    text: str,
    output_wav_path: str | Path,
    voice: str = DEFAULT_EDGE_VOICE,
    rate: str | None = None,
    pitch: str | None = None,
    max_retries: int = 3,
    base_backoff_sec: float = 1.2,
) -> dict[str, Any]:
    """Generate expressive multi-clause Edge-TTS narration and standardize via FFmpeg."""
    clean = re.sub(r"\s+", " ", text).strip()
    if not clean:
        raise PermanentTTSError("Teks narasi kosong untuk Edge-TTS.", reason="empty_text")

    resolved_voice = (voice or os.environ.get("EDGE_TTS_VOICE") or DEFAULT_EDGE_VOICE).strip()
    preset = EDGE_VOICE_PRESETS.get(resolved_voice, {"rate": "+16%", "pitch": "-2Hz"})
    resolved_rate = (rate or os.environ.get("EDGE_TTS_RATE") or preset["rate"]).strip()
    resolved_pitch = (pitch or os.environ.get("EDGE_TTS_PITCH") or preset["pitch"]).strip()

    clauses_raw = _split_expressive_clauses(clean)

    with tempfile.TemporaryDirectory(prefix="stickman_edge_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        combined_wav = tmp_path / "combined_edge.wav"

        last_exc: Exception | None = None
        for attempt in range(1, max_retries + 1):
            try:
                tasks: list[tuple[str, str, str, Path]] = []
                pauses_ms: list[int] = []
                for idx, cl in enumerate(clauses_raw):
                    cr, cp, pause_ms = _clause_prosody(cl, resolved_rate, resolved_pitch)
                    spoken = _apply_indonesian_phonetics(cl)
                    # Strip trailing '...' before sending to edge_tts so it never stalls oddly
                    spoken_clean = re.sub(r"\.{3}$", "", spoken).strip() or spoken
                    clip_mp3 = tmp_path / f"cl_{idx}.mp3"
                    tasks.append((spoken_clean, cr, cp, clip_mp3))
                    pauses_ms.append(pause_ms)

                asyncio.run(_synth_clauses_parallel(tasks, resolved_voice))

                # Convert and trim dead air on each clause clip, then concat with calibrated dramatic pauses
                segment_files: list[Path] = []
                for idx, (_, _, _, clip_mp3) in enumerate(tasks):
                    if not clip_mp3.is_file() or clip_mp3.stat().st_size < 128:
                        raise RuntimeError(f"Edge-TTS klausa {idx} kosong.")
                    clip_wav = tmp_path / f"cl_{idx}.wav"
                    subprocess.run(
                        [
                            "ffmpeg",
                            "-y",
                            "-hide_banner",
                            "-loglevel",
                            "error",
                            "-i",
                            str(clip_mp3),
                            "-af",
                            "silenceremove=start_periods=1:start_duration=0.01:start_threshold=-48dB,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-48dB,areverse",
                            "-ar",
                            str(TARGET_SAMPLE_RATE),
                            "-ac",
                            "1",
                            "-c:a",
                            "pcm_s16le",
                            str(clip_wav),
                        ],
                        check=True,
                        capture_output=True,
                    )
                    segment_files.append(clip_wav)
                    if idx < len(tasks) - 1 and pauses_ms[idx] > 0:
                        sil_wav = tmp_path / f"sil_{idx}.wav"
                        subprocess.run(
                            [
                                "ffmpeg",
                                "-y",
                                "-hide_banner",
                                "-loglevel",
                                "error",
                                "-f",
                                "lavfi",
                                "-i",
                                f"anullsrc=r={TARGET_SAMPLE_RATE}:cl=mono",
                                "-t",
                                f"{pauses_ms[idx] / 1000.0:.3f}",
                                "-c:a",
                                "pcm_s16le",
                                str(sil_wav),
                            ],
                            check=True,
                            capture_output=True,
                        )
                        segment_files.append(sil_wav)

                concat_txt = tmp_path / "concat.txt"
                concat_txt.write_text(
                    "\n".join(f"file '{p.as_posix()}'" for p in segment_files),
                    encoding="utf-8",
                )
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-f",
                        "concat",
                        "-safe",
                        "0",
                        "-i",
                        str(concat_txt),
                        "-c",
                        "copy",
                        str(combined_wav),
                    ],
                    check=True,
                    capture_output=True,
                )
                break
            except Exception as exc:
                last_exc = exc
                if attempt >= max_retries:
                    raise RuntimeError(f"Edge-TTS gagal setelah {max_retries} percobaan: {exc}") from exc
                backoff = base_backoff_sec * (2 ** (attempt - 1))
                print(
                    f"[tts-py] Edge-TTS gagal pada percobaan {attempt}/{max_retries}; retry dalam {backoff:.1f}s...",
                    file=sys.stderr,
                )
                time.sleep(backoff)
        else:
            raise RuntimeError(f"Edge-TTS gagal: {last_exc}")

        info = standardize_audio_ffmpeg(combined_wav, output_wav_path)

    return {
        "ok": True,
        "provider": "edge-tts",
        "model": "edge-tts",
        "voice": resolved_voice,
        "style": "",
        "rate": resolved_rate,
        "pitch": resolved_pitch,
        "outputPath": str(Path(output_wav_path).resolve()),
        **info,
    }


def main(argv: list[str] | None = None) -> int:
    load_env_files(Path(__file__).resolve().parent)

    parser = argparse.ArgumentParser(description="Synthesize single-scene TTS audio to standardized 44.1kHz mono WAV.")
    parser.add_argument("--provider", choices=["gemini", "edge-tts"], required=True)
    parser.add_argument("--text", help="Plain narration text (without director instruction)")
    parser.add_argument("--text-b64", help="Base64-encoded UTF-8 narration text")
    parser.add_argument("--out", required=True, help="Output WAV path")
    parser.add_argument("--voice", default="", help="Voice name (e.g. Puck, Charon, id-ID-ArdiNeural)")
    parser.add_argument("--model", default="", help="Gemini TTS model override")
    parser.add_argument("--style", default="", help="Gemini director style prompt")
    parser.add_argument("--rate", default="", help="Edge-TTS rate (e.g. +16%%)")
    parser.add_argument("--pitch", default="", help="Edge-TTS pitch (e.g. -2Hz)")
    parser.add_argument("--max-retries", type=int, default=4, help="Max retry attempts on transient errors")
    parser.add_argument("--json-result", action="store_true", help="Emit structured JSON result on stdout")
    # Normalize `--option -2Hz` to `--option=-2Hz` so argparse never misparses negative pitch/rate values.
    raw_args = list(sys.argv[1:] if argv is None else argv)
    normalized_args: list[str] = []
    i = 0
    while i < len(raw_args):
        token = raw_args[i]
        if token in {"--rate", "--pitch", "--style", "--voice", "--model", "--text"} and i + 1 < len(raw_args):
            normalized_args.append(f"{token}={raw_args[i + 1]}")
            i += 2
            continue
        normalized_args.append(token)
        i += 1

    args = parser.parse_args(normalized_args)

    if args.text_b64:
        text = base64.b64decode(args.text_b64).decode("utf-8")
    elif args.text is not None:
        text = args.text
    else:
        text = sys.stdin.read()

    try:
        if args.provider == "gemini":
            result = synthesize_gemini_tts(
                text=text,
                output_wav_path=args.out,
                voice=args.voice or DEFAULT_GEMINI_VOICE,
                style_prompt=args.style or os.environ.get("GEMINI_TTS_STYLE") or DEFAULT_DIRECTOR_STYLE_ID,
                model=args.model or None,
                max_retries=args.max_retries,
            )
        else:
            result = synthesize_edge_tts(
                text=text,
                output_wav_path=args.out,
                voice=args.voice or DEFAULT_EDGE_VOICE,
                rate=args.rate or None,
                pitch=args.pitch or None,
                max_retries=min(args.max_retries, 3),
            )
        if args.json_result:
            print(json.dumps(result, ensure_ascii=False))
        return 0
    except PermanentTTSError as exc:
        payload = {
            "ok": False,
            "permanent": True,
            "reason": exc.reason,
            "statusCode": exc.status_code,
            "error": str(exc),
        }
        if args.json_result:
            print(json.dumps(payload, ensure_ascii=False))
        else:
            print(f"[tts-py] Permanent error ({exc.reason}): {exc}", file=sys.stderr)
        return 2
    except Exception as exc:
        payload = {
            "ok": False,
            "permanent": False,
            "reason": "runtime_error",
            "error": str(exc),
        }
        if args.json_result:
            print(json.dumps(payload, ensure_ascii=False))
        else:
            print(f"[tts-py] Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
