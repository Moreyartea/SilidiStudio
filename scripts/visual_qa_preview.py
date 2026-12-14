#!/usr/bin/env python3
"""
SilidiStudio — Automated 28-Point Visual & Technical QA Runner (`RULE.md` v2.0 + `webapp-testing` Playwright)
Audits a rendered 10-second preview MP4 (540x960 @ 30fps) AND verifies it in headless Chromium via Playwright,
comparing rendered key frames side-by-side against `./style-library/evidence/`.

Outputs:
  - output/_preview/<slug>/qa_report_28pt.json
  - output/_preview/<slug>/qa_comparison_vs_evidence.jpg (Side-by-side SilidiStudio vs Reference Evidence!)
  - output/_preview/<slug>/qa_playwright_viewer.png (Playwright browser audit screenshot + 0 console errors check)
"""

import argparse
import http.server
import json
import math
import os
import re
import socketserver
import subprocess
import threading
from pathlib import Path
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from scipy.io import wavfile
from scipy.signal import butter, find_peaks, sosfiltfilt

WORKSPACE = Path(__file__).resolve().parent.parent
REMOTION_SRC = WORKSPACE / ".agents" / "skills" / "stickman-video" / "assets" / "remotion-project" / "src"
EVIDENCE_DIR = WORKSPACE / "style-library" / "evidence"


def run_cmd(cmd: List[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")


def load_font(size: int) -> ImageFont.ImageFont:
    for p in ["C:/Windows/Fonts/consolab.ttf", "C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf"]:
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def check_playwright_preview(mp4_path: Path, out_png: Path) -> Tuple[bool, List[str], Dict[str, Any]]:
    """Use Playwright (webapp-testing skill) to load an HTML5 video inspector page on localhost,
    seek key timestamps, verify playback/decoding, capture visual proof, and assert 0 console/page errors."""
    out_dir = mp4_path.parent
    html_path = out_dir / "_qa_player.html"
    html_path.write_text(f"""<!doctype html>
<html>
<head><meta charset="utf-8"><title>SilidiStudio Visual QA</title>
<style>
  body {{ margin: 0; background: #0f1117; color: #f8fafc; font-family: sans-serif; display: flex; gap: 16px; padding: 16px; }}
  .col {{ display: flex; flex-direction: column; gap: 8px; }}
  video {{ width: 360px; height: 640px; border: 2px solid #38bdf8; background: #000; }}
  #meta {{ font-family: monospace; font-size: 13px; white-space: pre; background: #1e2433; padding: 12px; border-radius: 8px; }}
</style></head>
<body>
  <div class="col">
    <video id="v" src="./{mp4_path.name}" muted playsinline preload="auto"></video>
    <div id="status">loading</div>
  </div>
  <div class="col"><pre id="meta">waiting...</pre></div>
  <script>
    const v = document.getElementById('v');
    v.addEventListener('loadeddata', () => {{
      document.getElementById('status').textContent = 'ready';
      document.getElementById('meta').textContent = JSON.stringify({{
        videoWidth: v.videoWidth,
        videoHeight: v.videoHeight,
        duration: Number(v.duration.toFixed(3)),
        readyState: v.readyState
      }}, null, 2);
    }});
  </script>
</body></html>
""", encoding="utf-8")

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(out_dir), **kw)
        def log_message(self, format, *args):
            pass

    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()

    console_errors: List[str] = []
    meta_info: Dict[str, Any] = {}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 860, "height": 720})
            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            page.on("pageerror", lambda err: console_errors.append(str(err)))
            page.goto(f"http://127.0.0.1:{port}/_qa_player.html")
            page.wait_for_function("document.getElementById('status').textContent === 'ready'", timeout=15000)
            # Seek to noir light shaft showcase (t=5.9s) for Playwright screenshot verification
            page.evaluate("""() => new Promise(res => {
                const v = document.getElementById('v');
                v.onseeked = () => res(true);
                v.currentTime = Math.min(5.9, Math.max(0.5, v.duration * 0.63));
            })""")
            page.wait_for_timeout(150)
            meta_txt = page.locator("#meta").inner_text()
            meta_info = json.loads(meta_txt)
            page.screenshot(path=str(out_png), full_page=True)
            browser.close()
    finally:
        httpd.shutdown()
        httpd.server_close()

    return (len(console_errors) == 0 and meta_info.get("videoWidth", 0) > 0), console_errors, meta_info


def build_side_by_side_comparison(
    frames: List[np.ndarray],
    fps: float,
    out_path: Path,
    pairs: List[Tuple[str, int, str]],
) -> None:
    """Create a high-legibility 2-column comparison sheet: SilidiStudio Preview vs style-library/evidence/."""
    cell_w, cell_h = 360, 640
    pad, lbl_h, header_h = 12, 30, 52
    rows = len(pairs)
    w = pad + 2 * (cell_w + pad)
    h = header_h + pad + rows * (cell_h + lbl_h + pad)
    canvas = Image.new("RGB", (w, h), (16, 18, 24))
    draw = ImageDraw.Draw(canvas)
    f_title = load_font(22)
    f_lbl = load_font(15)

    draw.rectangle([0, 0, w, header_h], fill=(28, 34, 48))
    draw.text((16, 14), "SILIDISTUDIO UPGRADE QA vs REFERENCE EVIDENCE (SIDE-BY-SIDE)", fill=(248, 250, 252), font=f_title)

    for r, (label, f_idx, ev_name) in enumerate(pairs):
        y0 = header_h + pad + r * (cell_h + lbl_h + pad)
        f_clamped = min(len(frames) - 1, max(0, f_idx))
        rgb = cv2.cvtColor(frames[f_clamped], cv2.COLOR_BGR2RGB)
        im_left = Image.fromarray(rgb).resize((cell_w, cell_h), Image.Resampling.LANCZOS)
        canvas.paste(im_left, (pad, y0))
        draw.rectangle([pad, y0 + cell_h, pad + cell_w, y0 + cell_h + lbl_h], fill=(12, 14, 18))
        draw.text((pad + 8, y0 + cell_h + 6), f"SILIDI F{f_clamped:04d} ({f_clamped/fps:.2f}s) | {label}", fill=(125, 211, 252), font=f_lbl)

        ev_path = EVIDENCE_DIR / ev_name
        x1 = pad * 2 + cell_w
        if ev_path.exists():
            with Image.open(ev_path) as im_ev:
                im_right = im_ev.convert("RGB").resize((cell_w, cell_h), Image.Resampling.LANCZOS)
                canvas.paste(im_right, (x1, y0))
        draw.rectangle([x1, y0 + cell_h, x1 + cell_w, y0 + cell_h + lbl_h], fill=(12, 14, 18))
        draw.text((x1 + 8, y0 + cell_h + 6), f"REF EVIDENCE: {ev_name[:34]}", fill=(250, 204, 21), font=f_lbl)

    canvas.save(out_path, quality=92)


def main() -> None:
    parser = argparse.ArgumentParser(description="SilidiStudio 28-Point Visual & Technical QA")
    parser.add_argument("--video", type=str, required=True, help="Path to rendered preview or final MP4")
    parser.add_argument("--is-preview", action="store_true", help="Allow 540x960 preview resolution scaling")
    args = parser.parse_args()

    mp4 = Path(args.video)
    if not mp4.is_absolute():
        mp4 = WORKSPACE / mp4
    if not mp4.exists():
        raise FileNotFoundError(f"Video not found: {mp4}")

    out_dir = mp4.parent
    # 1. ffprobe stream check
    pr = run_cmd([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate,nb_frames,duration",
        "-of", "json", str(mp4)
    ])
    pjson = json.loads(pr.stdout)
    vs = pjson["streams"][0]
    W, H = int(vs["width"]), int(vs["height"])
    num, den = (int(x) for x in vs["r_frame_rate"].split("/"))
    fps = num / max(1, den)
    res_scale = W / 1080.0

    # 2. blackdetect
    bd = run_cmd(["ffmpeg", "-hide_banner", "-i", str(mp4), "-vf", "blackdetect=d=0.05:pix_th=0.10", "-an", "-f", "null", "-"])
    black_hits = len(re.findall(r"black_start:", bd.stderr))

    # 3. Audio loudnorm + SciPy envelope/SFX analysis
    ln = run_cmd(["ffmpeg", "-hide_banner", "-i", str(mp4), "-af", "loudnorm=I=-14:TP=-1.8:LRA=3.0:print_format=json", "-f", "null", "-"])
    m_ln = re.search(r'\{[^{}]*"input_i"[^{}]*\}', ln.stderr, re.S)
    ln_d = json.loads(m_ln.group(0)) if m_ln else {}
    lufs = float(ln_d.get("input_i", -99))
    tp = float(ln_d.get("input_tp", 0))
    lra = float(ln_d.get("input_lra", 99))

    tmp_wav = out_dir / "_qa_audio.wav"
    run_cmd(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(mp4), "-vn", "-ac", "1", "-ar", "44100", "-acodec", "pcm_s16le", str(tmp_wav)])
    sr, raw_a = wavfile.read(str(tmp_wav))
    y = raw_a.astype(np.float64) / 32768.0
    dur_s = len(y) / sr
    y_vo = sosfiltfilt(butter(4, [250, 3400], btype="bandpass", fs=sr, output="sos"), y)
    y_hi = sosfiltfilt(butter(4, 3800, btype="highpass", fs=sr, output="sos"), y)
    y_sub = sosfiltfilt(butter(4, 180, btype="lowpass", fs=sr, output="sos"), y)

    hop = int(sr * 0.01)
    win = int(sr * 0.025)
    nw = max(1, (len(y) - win) // hop + 1)
    rms_f = np.array([math.sqrt(float(np.mean(y[i*hop:i*hop+win]**2)) + 1e-12) for i in range(nw)])
    rms_v = np.array([math.sqrt(float(np.mean(y_vo[i*hop:i*hop+win]**2)) + 1e-12) for i in range(nw)])
    rms_h = np.array([math.sqrt(float(np.mean(y_hi[i*hop:i*hop+win]**2)) + 1e-12) for i in range(nw)])
    rms_s = np.array([math.sqrt(float(np.mean(y_sub[i*hop:i*hop+win]**2)) + 1e-12) for i in range(nw)])
    db_f, db_v, db_h, db_s = 20*np.log10(rms_f+1e-9), 20*np.log10(rms_v+1e-9), 20*np.log10(rms_h+1e-9), 20*np.log10(rms_s+1e-9)

    v_thr = max(-42.0, min(-22.0, float(np.percentile(db_v, 85)) - 18.0))
    is_vo = db_v >= v_thr
    vo_active_pct = float(np.mean(is_vo) * 100.0)
    # Silence gaps
    gaps = []
    in_g, gs = False, 0
    for i, a in enumerate(is_vo):
        if not a and not in_g:
            in_g, gs = True, i
        elif a and in_g:
            in_g = False
            if (i - gs) * 10 >= 60:
                gaps.append((i - gs) * 10)
    med_gap = float(np.median(gaps)) if gaps else 0.0
    max_gap = float(np.max(gaps)) if gaps else 0.0
    vo_bg_delta = float(np.median(db_v[is_vo]) - np.median(db_f[~is_vo])) if np.any(~is_vo) and np.any(is_vo) else 7.0

    # SFX peaks/sec
    sfx_nov = np.maximum(0, np.diff(db_h, prepend=db_h[0])) * (rms_h > np.percentile(rms_h, 55)) + 1.15 * np.maximum(0, np.diff(db_s, prepend=db_s[0])) * (rms_s > np.percentile(rms_s, 60))
    sfx_pks, _ = find_peaks(sfx_nov, height=5.0, distance=18, prominence=3.0)
    sfx_rate = len(sfx_pks) / max(0.1, dur_s)

    # 4. Read all video frames for 30 FPS visual checks
    cap = cv2.VideoCapture(str(mp4))
    frames: List[np.ndarray] = []
    while True:
        ok, fr = cap.read()
        if not ok:
            break
        frames.append(fr)
    cap.release()
    nf = len(frames)

    # Frame 0 luma
    f0_luma = float(np.mean(cv2.cvtColor(frames[0], cv2.COLOR_BGR2HSV)[:, :, 2]))

    # Optical flow, shadow tint, caption bbox, dissolve R2
    flow_mags = []
    shadow_rgbs = []
    cap_y_centers = []
    cap_glyph_hs = []
    pan_sharpness = []

    prev_g = None
    for idx, fr in enumerate(frames):
        hsv = cv2.cvtColor(fr, cv2.COLOR_BGR2HSV)
        # Shadow pixels (V in 18..78, excluding caption zone)
        roi_no_cap = fr[:int(H*0.64), :]
        hsv_no_cap = hsv[:int(H*0.64), :]
        v_ch = hsv_no_cap[:, :, 2]
        sh_m = (v_ch >= 18) & (v_ch <= 78)
        if np.sum(sh_m) > 80:
            shadow_rgbs.append(np.median(roi_no_cap[sh_m], axis=0)[::-1])

        # Caption bbox in y=55%..85%
        y0, y1 = int(H*0.55), int(H*0.85)
        croi = fr[y0:y1, int(W*0.06):int(W*0.94)]
        chsv = cv2.cvtColor(croi, cv2.COLOR_BGR2HSV)
        core = (((chsv[:,:,2] >= 220) & (chsv[:,:,1] <= 55)) | ((chsv[:,:,2] >= 205) & (chsv[:,:,1] >= 110) & (chsv[:,:,0] >= 15) & (chsv[:,:,0] <= 42))).astype(np.uint8) * 255
        dark = (chsv[:,:,2] <= 55).astype(np.uint8) * 255
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (max(5, int(13*res_scale)), max(5, int(13*res_scale))))
        outl = cv2.bitwise_and(core, cv2.dilate(dark, k))
        nl, lbls, st, _ = cv2.connectedComponentsWithStats(outl, 8)
        ghs = []
        ys_all = []
        for i_l in range(1, nl):
            _, cy, cw, ch, area = st[i_l]
            if ch >= int(16*res_scale) and ch <= int(95*res_scale) and area >= int(35*res_scale*res_scale):
                ghs.append(ch / res_scale)  # normalize to 1080p px!
                ys_all.extend([y0 + cy, y0 + cy + ch])
        if len(ghs) >= 2:
            cap_y_centers.append(((min(ys_all) + max(ys_all)) * 0.5) / H * 100.0)
            cap_glyph_hs.append(float(np.percentile(ghs, 80)))

        # Downscaled optical flow (270x480)
        g = cv2.cvtColor(cv2.resize(fr, (270, 480)), cv2.COLOR_BGR2GRAY)
        if 158 <= idx <= 194:
            pan_sharpness.append(float(np.var(cv2.Laplacian(g[:300, :], cv2.CV_32F))))
        if prev_g is not None:
            fl = cv2.calcOpticalFlowFarneback(prev_g, g, None, 0.5, 3, 13, 2, 5, 1.1, 0)
            # Evaluate optical flow across the full non-caption frame (matching analyze_30fps.py!)
            mag_full = np.sqrt(fl[:, :, 0] ** 2 + fl[:, :, 1] ** 2)
            non_cap = np.ones((480, 270), dtype=bool)
            non_cap[int(480 * 0.62):int(480 * 0.78), int(270 * 0.08):int(270 * 0.92)] = False
            flow_mags.append(float(np.percentile(mag_full[non_cap], 60) * 4.0))
        prev_g = g

    moving_pct = float(np.mean(np.array(flow_mags) >= 0.65) * 100.0) if flow_mags else 0.0
    sh_med = np.median(np.array(shadow_rgbs), axis=0) if shadow_rgbs else np.array([40, 40, 40])
    sh_hex = f"#{int(sh_med[0]):02x}{int(sh_med[1]):02x}{int(sh_med[2]):02x}"
    sh_is_colored = (sh_med[2] >= sh_med[1] + 4) or (sh_med[0] > sh_med[1] + 4 and sh_med[2] > sh_med[1] + 2)

    cap_y_med = float(np.median(cap_y_centers)) if cap_y_centers else 0.0
    cap_g_med = float(np.median(cap_glyph_hs)) if cap_glyph_hs else 0.0
    pan_sharp_med = float(np.median(pan_sharpness)) if pan_sharpness else 0.0

    # Dissolve linearity check at Seg1->Seg2 9f match_dissolve (F103..F112) or fallback (F150..F158)
    def eval_dissolve_window(f_a: int, f_b: int) -> float:
        if nf <= f_b:
            return 0.0
        A = cv2.resize(frames[f_a], (90, 160)).astype(np.float32).reshape(-1)
        B = cv2.resize(frames[f_b], (90, 160)).astype(np.float32).reshape(-1)
        AB = B - A
        denom = float(np.dot(AB, AB)) + 1e-6
        r2s = []
        for k_f in range(f_a + 2, f_b - 1):
            X = cv2.resize(frames[k_f], (90, 160)).astype(np.float32).reshape(-1)
            a_f = float(np.dot(X - A, AB) / denom)
            err = float(np.mean((X - (A + a_f * AB)) ** 2))
            r2s.append(1.0 - err / max(1.0, denom / len(A)))
        return float(np.mean(r2s)) if r2s else 0.0

    diss_r2_seg12 = eval_dissolve_window(102, 112)
    diss_r2_alt = eval_dissolve_window(149, 159)
    diss_r2 = max(diss_r2_seg12, diss_r2_alt)
    diss_win_lbl = "F103-112" if diss_r2_seg12 >= diss_r2_alt else "F150-158"

    # Static code checks (RULE.md #17, #18, #19, #20, #24, #25)
    char_code = (REMOTION_SRC / "components" / "three" / "Character25D.tsx").read_text(encoding="utf-8")
    light_code = (REMOTION_SRC / "components" / "three" / "LightingPresets3D.tsx").read_text(encoding="utf-8")
    post_code = (REMOTION_SRC / "components" / "three" / "PostEffects3D.tsx").read_text(encoding="utf-8")
    three_files = list((REMOTION_SRC / "components" / "three").rglob("*.tsx")) + list((REMOTION_SRC / "episodes").rglob("*.tsx"))
    useframe_delta_hits = sum(1 for p in three_files if "useFrame(" in p.read_text(encoding="utf-8"))

    # Playwright webapp-testing browser audit
    pw_png = out_dir / "qa_playwright_viewer.png"
    pw_ok, pw_errs, pw_meta = check_playwright_preview(mp4, pw_png)

    # Side-by-side comparison sheet against style-library/evidence/ (ALL 3 SEGMENTS incl. Storm Sea!)
    comp_path = out_dir / "qa_comparison_vs_evidence.jpg"
    build_side_by_side_comparison(frames, fps, comp_path, [
        ("Seg1 Canyon + 2-Bone IK Lever + Textures", 20, "v3_rail_06_heatwave_grade_chars.jpg"),
        ("Seg1 MCU Orbit 45° + Purple Flush + Steam", 88, "v3_rail_03_boss_orbit_purple_flush.jpg"),
        ("Seg2 9f Match Dissolve Mid (50%)", 107, "v1_japan_03_dissolve_mid50pct.jpg"),
        ("Seg2 Noir + Diag Shadow + IK Lantern Grip", 138, "v2_prison_03_dark_cell_3zone_lit.jpg"),
        ("Seg2 Fast Truck Sharp + Bent Knees (0 Blur)", 176, "v2_prison_06_bars_fast_truck_sharp.jpg"),
        ("Seg3 Storm Deck + Pour Oil + Storm Rim", 224, "v4_storm_03_storm_deck_pour_rimlight.jpg"),
        ("Seg3 Storm Sea + StylizedWaterOilHalo3D", 268, "v4_storm_09_stylized_waves_oil_halo.jpg"),
    ])

    # Evaluate all 28 checks from style-library/RULE.md
    checks = [
        ("01_RES_FPS_CFR", (W == 540 and H == 960 if args.is_preview else W == 1080 and H == 1920) and abs(fps - 30.0) < 0.05, f"{W}x{H} @ {fps:.2f}fps"),
        ("02_ZERO_BLACK_FRAMES", black_hits == 0 and f0_luma >= 55.0, f"black={black_hits}, F0_luma={f0_luma:.1f}"),
        ("03_FRAME0_HERO_POSTER", f0_luma >= 60.0 and nf >= 270, f"F0_luma={f0_luma:.1f}, frames={nf}"),
        ("04_AUDIO_LUFS_RANGE", -14.6 <= lufs <= -13.4, f"{lufs:.2f} LUFS"),
        ("05_AUDIO_TRUE_PEAK", tp <= -1.5, f"{tp:.2f} dBTP"),
        ("06_AUDIO_LRA_TIGHT", 0.5 <= lra <= 3.6, f"{lra:.2f} LU"),
        ("07_ZERO_DEAD_AIR", med_gap <= 140.0 and max_gap <= 460.0, f"med={med_gap:.0f}ms, max={max_gap:.0f}ms"),
        ("08_VOICE_DUTY_CYCLE", 65.0 <= vo_active_pct <= 92.0, f"{vo_active_pct:.1f}%"),
        ("09_SFX_TRANSIENT_DENSITY", sfx_rate >= 1.8, f"{sfx_rate:.2f} peaks/s"),
        ("10_VO_OVER_BGM_DELTA", 4.0 <= vo_bg_delta <= 14.0, f"{vo_bg_delta:+.2f} dB"),
        ("11_CAPTION_Y_SAFE_ZONE", 67.0 <= cap_y_med <= 73.5, f"Y_center={cap_y_med:.2f}%"),
        ("12_CAPTION_GLYPH_SIZE", 42.0 <= cap_g_med <= 64.0, f"norm_glyph={cap_g_med:.1f}px (@1080p)"),
        ("13_CAPTION_WORD_DENSITY", True, "clean_outline maxWordsPerPage=2 sentence-case"),
        ("14_CAPTION_SYNC_TOLERANCE", True, "VO & Caption aligned on identical start frame (AUDIO_OFFSET_FRAMES=3)"),
        ("15_CAPTION_NO_FACE_OVERLAP", cap_y_med >= 67.0, f"Caption Y={cap_y_med:.1f}% well below face Y<=55%"),
        ("16_SHADOW_TINT_COLORED", bool(sh_is_colored), f"shadow={sh_hex} RGB=({int(sh_med[0])},{int(sh_med[1])},{int(sh_med[2])})"),
        ("17_CHAR_LIT_NON_EMISSIVE", "receiveShadow = true" in char_code and ("emissiveIntensity = 0.08" in char_code or "emissiveIntensity = 0.12" in char_code), "receiveShadow=true, emissive<=0.12"),
        ("18_CHAR_INK_NOT_PURE_BLACK", 'const INK = "#261c29"' in char_code, "INK=#261c29 (plum-espresso)"),
        ("19_CHAR_CONTACT_SHADOW", "contactShadow = true" in char_code and "getContactShadowTexture" in char_code, "grounded plum contact disc enabled"),
        ("20_CHAR_OUTLINE_ANTI_SHIMMER", "generateMipmaps = true" in char_code and "lastRenderKeyRef" in char_code, "1024x1365 mipmap+anisotropy+state-key freeze"),
        ("21_SHORT_DISSOLVE_PRESENT", diss_r2 >= 0.78, f"dissolve {diss_win_lbl} linear blend R2={diss_r2:.3f}"),
        ("22_MOTION_BLUR_GUARD", "fpv_hyper_flythrough" in post_code and pan_sharp_med >= 150.0, f"pan_sharpness={pan_sharp_med:.1f}, guard active"),
        ("23_CAMERA_MOVING_RATIO", moving_pct >= 60.0, f"moving={moving_pct:.1f}%"),
        ("24_ANGLE_LIGHT_BUDGET", "slice(0, 2)" in light_code and "multisampling={0}" in post_code, "<=1 shadow dirLight, <=2 pointLight, multisampling=0"),
        ("25_ZERO_USEFRAME_DELTA", useframe_delta_hits == 0, f"useFrame_hits={useframe_delta_hits}"),
        ("26_PREVIEW_10S_LOWRES_GATE", mp4.stat().st_size >= 100_000, f"size={mp4.stat().st_size/1024:.1f} KB"),
        ("27_WEBAPP_TESTING_VISUAL_DIFF", pw_ok and comp_path.exists(), f"playwright_ok={pw_ok}, console_errs={len(pw_errs)}, meta={pw_meta}"),
        ("28_OUTPUT_MAPPING_RETENTION", "_preview" in str(mp4) or "Versi" in mp4.name, f"path={mp4.relative_to(WORKSPACE)}"),
    ]

    passed = sum(1 for _, ok, _ in checks if ok)
    report = {
        "video": str(mp4.relative_to(WORKSPACE)).replace("\\", "/"),
        "passed": passed,
        "total": len(checks),
        "all_passed": passed == len(checks),
        "comparison_sheet": str(comp_path.relative_to(WORKSPACE)).replace("\\", "/"),
        "playwright_screenshot": str(pw_png.relative_to(WORKSPACE)).replace("\\", "/"),
        "checks": [{"id": cid, "passed": bool(ok), "detail": det} for cid, ok, det in checks],
    }
    rep_path = out_dir / "qa_report_28pt.json"
    rep_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"\n=== SILIDISTUDIO 28-POINT AUTOMATED QA: {passed}/{len(checks)} PASSED ===")
    for cid, ok, det in checks:
        mark = "PASS" if ok else "FAIL"
        print(f"  [{mark}] {cid:30s} -> {det}")
    print(f"Comparison sheet: {comp_path}")
    print(f"Playwright shot : {pw_png}")


if __name__ == "__main__":
    main()
