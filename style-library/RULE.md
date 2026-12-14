# SilidiStudio Production & Visual QA Rules (`RULE.md` v2.0)

> **Empirical Grounding:** Derived exclusively from 30 FPS quantitative & visual analysis of **7,366 frames** across 4 reference videos (`analysis/metrics/*.json` + 38 crops in `style-library/evidence/`). Every numeric bound below is enforced as a **Hard Production Constraint**.

---

## 1. Hard Numeric Production Constraints

### A. Video Format & Output Retention
- **Resolution & FPS:** `1080×1920` (9:16 vertical), CFR **`30 FPS`** (`-bf 0 -r 30`), `0` out-of-order PTS, `0` black frames (`blackdetect`).
- **Output Path & Retention (`.agents/rules/video-output-mapping.md`):**
  - Final render MUST publish to `output/<Judul Pendek>/<Judul Pendek> - Versi <N>.mp4` (`max_keep = 2`).
  - Low-res QA previews go strictly to `output/_preview/<Judul Pendek>/`.

### B. Camera & Transitions (`01_camera_and_transitions.md`)
- **Frame 0 Poster Rule:** Frame `0` MUST be a bright, fully composed hero action shot (NEVER black or fade-in from black).
- **Camera Activity:** **`72%–90%`** of frames moving (`slow_push_in` median **`2.0–4.0 px/f`** at 1080p); **`10%–28%`** purposeful `static_hold` on punchlines/gags.
- **Short Cross-Dissolve Standard:** Primary scene transition = **`5–9 frames`** (`0.17–0.30s`, default **`7f`**). Mandatory **`8–9f`** dissolve on the *"You see..."* pivot (`68%–82%` runtime).
- **Shot Length:** Mean **`1.8–2.8s`**, hook micro-shots **`0.5–1.5s`**, max single static shot **`<= 4.5s`**.
- **Motion Blur Guard:** **`radialBlurStrength === 0.0`** on ALL pans, trucks, tilts, orbits, and push-ins. `RadialBlurEffect` is permitted **ONLY** on `fpv_hyper_flythrough` bursts (`<= 24 frames`, easing to `0.0` at landing).

### C. Characters, Lit Shading & 30 FPS Timing (`02` & `03`)
- **Non-Emissive Lit Character Rule:** `receiveShadow = true`, `castShadow = true`, `emissiveIntensity <= 0.12` (NEVER `0.55`!). Must display **3-zone lit shading** (warm/key rim + clean lit midtone + cool plum-indigo core shadow) + grounded contact shadow disc (`opacity: 0.35–0.42`, tinted `#23192b`).
- **Lit Ink Outline Rule:** NEVER pure unlit `#000000` for character linework — use deep plum-espresso `#261c29` (`#1d1730`–`#39282f` after scene lighting).
- **Outline Anti-Shimmer Guard:** Canvas `>= 1024px`, `generateMipmaps = true`, `LinearMipmapLinearFilter`, `anisotropy >= 4`, state-key memoized redraws (0 redraws during freeze-holds), Y-billboard yaw clamped/anchored per shot.
- **Snap-Then-Freeze Timing:** Expression snap = **`1 frame`**; post-snap freeze-hold = **`9–27 frames`**; eye blink = **`2 frames`** closed at pseudo-random **`2.4–4.2s`** intervals (suppressed during shock); discrete mouth sprite swaps = **`1–3 frames`** quantized to Voice-RMS (`15 Hz`); gesture arcs = **`6–8 frames`** eased via 2-Bone IK.
- **Original Identity Guard (Anti-Cloning):** NEVER replicate Rick's Clips circular egg-head/stick template; apply this grammar exclusively to SilidiStudio's original articulated characters & world aesthetics.

### D. Lighting, Color & ANGLE WebGL Performance (`04`)
- **Colored Shadow Mandate:** Ambient/hemisphere ground fill MUST be cool **plum-violet / indigo** (`#23192b`–`#382432`, dark sets `#191c44`–`#302236`, trough fog `#4023aa` / `#2e0e4b`) — NEVER neutral grey `#404040` or pure black `#000000`.
- **Beat Lighting Shift:** At least **1 major lighting/warmth shift** (`Δluma >= 30` or `Δwarmth >= 0.30`) at the *"You see..."* turn (`68%–82%` runtime).
- **ANGLE Intel UHD Guard:** `<= 1` shadow-casting `directionalLight` (`2048×2048`), `<= 2` active unshadowed `pointLight`s, `<EffectComposer multisampling={0}>`, deterministic `frame/fps` (ZERO `useFrame` delta state).

### E. Audio, SFX & Captions (`05`)
- **Loudness Mastering:** Integrated **`-14.0 ± 0.4 LUFS`**, True Peak **`<= -1.5 dBTP`**, Loudness Range **`LRA 1.6–3.5 LU`**.
- **Zero Dead Air:** `scene_pad_sec = 0.0`, median inter-word silence **`<= 120 ms`**, max non-climax pause **`<= 380 ms`** (`<= 450 ms` absolute max).
- **SFX Density & Mix:** **`2.2–2.8` transient SFX/sec**, VO over BGM bed **`+6.0 to +8.5 dB`**, punctuation SFX peaks **`-2.0 to +1.5 dB`** vs median VO.
- **Caption Geometry (4/4 Pixel-Locked):** Portrait `bottom: 27.7%` (`Y_center ∈ [69.5%, 71.5%]`), glyph cap-height **`50–54 px`** (`Montserrat 900`, `fontSize: 66` @ 1080p), **`1–2 words`** natural sentence-case, stroke **`7–8 px #000000`**, pop scale **`<= 1.08`**, audio-to-caption sync within **`±33 ms` (`±1 frame`)**.

---

## 2. Mandatory 28-Point Automated Visual & Technical QA Checklist

Every episode MUST pass **all 28 checks** (automated via `qa.ts` + Playwright `webapp-testing` + mandatory 10-second low-res preview audit) before final 1080p render approval:

| # | Check ID | Automated Verification Method | Pass Threshold |
|---|---|---|---|
| 01 | `RES_FPS_CFR` | `ffprobe` stream audit | `1080×1920`, `30.00 fps` CFR, `0` out-of-order PTS |
| 02 | `ZERO_BLACK_FRAMES` | `ffmpeg blackdetect` + Frame 0 luma check | `0` black segments; Frame `0` mean luma `>= 55` |
| 03 | `FRAME0_HERO_POSTER` | Playwright screenshot `F00000` + visual check | Hero character/prop clearly framed & centered at `F00000` |
| 04 | `AUDIO_LUFS_RANGE` | `ffmpeg loudnorm` measurement | `-14.4 <= I <= -13.6 LUFS` |
| 05 | `AUDIO_TRUE_PEAK` | `ffmpeg loudnorm` measurement | `TP <= -1.5 dBTP` |
| 06 | `AUDIO_LRA_TIGHT` | `ffmpeg loudnorm` measurement | `1.5 <= LRA <= 3.6 LU` |
| 07 | `ZERO_DEAD_AIR` | SciPy 10ms voice-band envelope (`250–3400Hz`) | Median gap `<= 120ms`; max gap `<= 450ms`; `0` mid-speech drops `>= 80ms` |
| 08 | `VOICE_DUTY_CYCLE` | SciPy active speech % | `74% <= active_pct <= 86%` |
| 09 | `SFX_TRANSIENT_DENSITY` | SciPy high+sub transient peak detector | `>= 2.0` SFX peaks/sec (target `2.2–2.8/s`) |
| 10 | `VO_OVER_BGM_DELTA` | SciPy median active VO dB minus gap BGM dB | `+5.0 dB <= delta <= +9.5 dB` |
| 11 | `CAPTION_Y_SAFE_ZONE` | BBox tracker across rendered frames (`y=55%–85%`) | Median `Y_center ∈ [69.0%, 72.0%]` (`bottom ≈ 27.7%`) |
| 12 | `CAPTION_GLYPH_SIZE` | BBox connected-component glyph height | Median glyph height `48–56 px` at `1080×1920` |
| 13 | `CAPTION_WORD_DENSITY` | `video-props.json` + BBox check | `<= 2` words/page (`clean_outline`), sentence-case (no unmotivated ALL-CAPS) |
| 14 | `CAPTION_SYNC_TOLERANCE` | Word onset vs SciPy voice RMS onset | Median `|offset| <= 50 ms`, signed median within `±33 ms` (`±1 frame`) |
| 15 | `CAPTION_NO_FACE_OVERLAP` | Playwright / bbox check of char face Y vs caption Y | Character eyes/mouth `Y <= 60%` (zero overlap with `69%–72%` caption band) |
| 16 | `SHADOW_TINT_COLORED` | Dark non-ink pixel (`V ∈ [18,78]`) chromaticity check | Shadow tint is cool plum/indigo (`B >= G + 4` or `R,B > G`), NOT neutral grey |
| 17 | `CHAR_LIT_NON_EMISSIVE` | Code AST / prop check on `Character25D` & `Lit25D` | `receiveShadow={true}` AND `emissiveIntensity <= 0.12` |
| 18 | `CHAR_INK_NOT_PURE_BLACK` | Code / texture audit | Base ink hex is plum-espresso (`#261c29`), NOT `#000000` |
| 19 | `CHAR_CONTACT_SHADOW` | Scene graph / render audit | Grounded contact shadow present under character feet |
| 20 | `CHAR_OUTLINE_ANTI_SHIMMER` | Texture filter + frame-to-frame edge XOR check | Mipmaps enabled, `anisotropy >= 4`, 0 redraws on freeze-hold frames |
| 21 | `SHORT_DISSOLVE_PRESENT` | Linear blend detector + shot list check | Scene transitions use `5–9f` short cross-dissolve (including `8–9f` on *"You see..."*) |
| 22 | `MOTION_BLUR_GUARD` | Shot config & sharpness audit | `radialBlurStrength === 0` on all non-FPV shots; outlines sharp on fast pans |
| 23 | `CAMERA_MOVING_RATIO` | Farneback optical flow audit | `70% <= moving_frames <= 92%`; purposeful `static_hold` `>= 8%` |
| 24 | `ANGLE_LIGHT_BUDGET` | Three.js scene graph check | `<= 1` shadow `directionalLight`, `<= 2` active `pointLight`s, `multisampling={0}` |
| 25 | `ZERO_USEFRAME_DELTA` | ESLint / grep check on `src/components/three` & `src/episodes` | `0` occurrences of stateful `delta` accumulation in `useFrame` |
| 26 | `PREVIEW_10S_LOWRES_GATE` | Mandatory pre-final render (`540×960 @ 30fps`, `300f`) | Rendered to `output/_preview/<Judul>/` & verified before 1080p final render |
| 27 | `WEBAPP_TESTING_VISUAL_DIFF` | Playwright (`webapp-testing` skill) capture of Remotion preview | Capture 5+ key frames, compare side-by-side against `style-library/evidence/`, verify 0 WebGL console errors |
| 28 | `OUTPUT_MAPPING_RETENTION` | `output-manager.ts` post-render verification | Final MP4 in `output/<Judul>/<Judul> - Versi <N>.mp4`, size `>= 100 KB`, `<= 2` versions retained |
