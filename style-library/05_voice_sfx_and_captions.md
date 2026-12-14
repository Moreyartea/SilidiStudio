# 05 — Voice, SFX Mixing, Loudness & Remotion Captions

**Empirical Basis:** FFmpeg `loudnorm` + SciPy 44.1kHz multi-band envelope/transient analysis + full 7,366-frame caption bounding-box tracking across Videos #1–#4.

---

## 1. Audio & Mixing Hard Constants (4/4 Videos Verified)

| Parameter | V1 | V2 | V3 | V4 | **SilidiStudio Hard Target** |
|---|---|---|---|---|---|
| **Integrated Loudness** | `-14.09 LUFS` | `-14.16 LUFS` | `-14.06 LUFS` | `-14.06 LUFS` | **`-14.0 ± 0.3 LUFS`** (2-pass linear) |
| **True Peak Ceiling** | `-2.12 dBTP` | `-1.90 dBTP` | `-2.23 dBTP` | `-2.06 dBTP` | **`<= -1.5 dBTP`** (target `-1.8 dBTP`) |
| **Loudness Range (LRA)** | `1.8 LU` | `1.6 LU` | `3.1 LU` | `2.4 LU` | **`1.8 – 3.5 LU`** (tight broadcast compression — upgrade `loudnorm.ts` from `LRA=11` + add light VO compressor!) |
| **Voice Active Duty Cycle** | `79.1%` | `80.6%` | `79.1%` | `80.5%` | **`76% – 84%`** active speech |
| **Silence / Pause Gaps** | med `100ms` / max `330ms` | med `90ms` / max `230ms` | med `100ms` / max `380ms` | med `90ms` / max `460ms` | **Median `<= 120ms`, MAX `<= 380ms`** (*zero dead air*; max 1 dramatic beat `<= 450ms` before climax) |
| **SFX Transient Density** | `2.61 /s` | `2.46 /s` | `2.48 /s` | `2.57 /s` | **`2.2 – 2.8 SFX events/sec`** (layered micro-foley + beat accents + ambient bed) |
| **VO vs Background Bed Delta** | `+7.0 dB` | `+5.2 dB` | `+8.4 dB` | `+6.5 dB` | **`+6.0 to +8.5 dB`** VO over BGM/ambience during active speech |
| **VO Median vs SFX Peak Delta** | `-1.6 dB` | `-2.1 dB` | `+0.3 dB` | `-0.6 dB` | Punctuation SFX peaks sit **`-2.0 to +1.5 dB`** relative to median VO (punchy, never buried!) |

### Concrete Audio Pipeline Upgrade Rules
1. **Tight Vocal Compression Chain (`tts.ts` / `loudnorm.ts`):**
   - Apply gentle vocal leveling on raw TTS/VO before mixing (`acompressor=threshold=-20dB:ratio=3.5:attack=8:release=80:makeup=3dB,highpass=f=85`), then master final mix with `loudnorm=I=-14:TP=-1.8:LRA=3.0:linear=true` so final `LRA` lands cleanly inside **`1.8–3.5 LU`** (currently `loudnorm.ts` allows `LRA=11`).
2. **Zero Dead-Air Trimming:**
   - Enforce `meta.scene_pad_sec = 0.0` AND tighten `silenceremove` inter-sentence trims in `tts.ts` / `align.ts` so no non-dramatic pause exceeds **`350 ms`**.
3. **Hybrid Foley Layering (`generate-sfx.ts` + External CC0 Real Foley WAV Support):**
   - Keep the 97 procedural WAV generators in `generate-sfx.ts` for fast zero-dependency synthesis, AND add an optional `assets/sfx_real/` override resolver so realistic crisp foley (wood creak, paper rustle, coin drop, water splash, metal clank, soft whoosh) is auto-preferred when present, hitting **`2.2–2.8` micro-SFX/sec** without robotic repetition!
4. **Voice-RMS Envelope Export (`align.ts` → `video-props.json`):**
   - Export a compact `30 Hz` normalized voice RMS array (`voiceRms30Hz: number[]`, values `0..1`) per scene right inside `video-props.json`! This drives **authentic discrete 2-frame mouth sprite lip-sync** on `Character25D` and `Lit25DCharacter` with zero runtime audio decoding overhead!

---

## 2. Remotion Caption Specification (`Caption.tsx` — 4/4 Pixel-Locked)

Measured across **7,366 frames** ([v1_japan_10_caption_zone_crop.jpg](./evidence/v1_japan_10_caption_zone_crop.jpg), [v2_prison_08_caption_zone_crop.jpg](./evidence/v2_prison_08_caption_zone_crop.jpg), [v3_rail_10_caption_zone_crop.jpg](./evidence/v3_rail_10_caption_zone_crop.jpg)):

| Caption Property | Measured 4/4 Empirical Value | Current `Caption.tsx` Baseline | Required Upgrade |
|---|---|---|---|
| **Vertical Position (`bottom` CSS)** | **`27.71%`** (4/4 identical! `Y_center = 70.36–70.68%`, `Y_top = 69.06%`, `Y_bottom = 72.29%`) | `bottom: "19%"` / `"20%"` *(too low — sits in TikTok/Shorts UI clutter zone!)* | Change `clean_outline` default portrait `bottom` to **`"27.7%"`** (safe above Shorts title/description & below character faces). |
| **Glyph Cap-Height / Font Size** | **`52 px`** glyph height (4/4 identical!; box height `60–64 px`) | `fontSize: 58` (cap-height ~42px, slightly small/wide) | Set portrait `fontSize: 66` (`Montserrat 900` cap-height ≈ `50–52 px` at 1080p) with tight `letterSpacing: "-0.02em"`. |
| **Case & Grouping** | **Sentence-case / natural lowercase** (`"to ask"`, `"You see,"`, `"Japanese"`), **`1–2 words`** per beat (`8–11.5f` / `267–383ms` median display) | `textTransform: "none"`, `maxWordsPerPage: 2` (good!) | Keep `1–2` words natural sentence-case; disallow ALL-CAPS unless emphasizing a single shout word. |
| **Stroke & Shadow** | Clean `#ffffff` fill, **`~6–8 px` `#000000` outer stroke** (`paintOrder: stroke fill`), soft drop shadow `0 4px 10px rgba(0,0,0,0.65)` (NO heavy blocky 5px hard drop-offset) | `strokeWidthPx: 11` + heavy `0 5px 0 #000` | Refine `strokeWidthPx: 8` + crisp `0 3px 0 #000, 0 6px 14px rgba(0,0,0,0.68)` for razor-clean mobile legibility. |
| **Audio-to-Caption Sync Offset** | Median signed **`-16.7ms to +13.3ms`** (**`±0.5 frame`** of voice onset!) | `AUDIO_OFFSET_FRAMES = 3` (`+100 ms` delay when scene starts) + caption shifted by `AUDIO_OFFSET_FRAMES` | Keep VO and Caption aligned to the **exact same start frame (`delta <= ±1 frame / ±33ms`)**, and eliminate any visual lag between word pop and voice onset (`0–1 frame` anticipation allowed). |
| **Word Pop Animation** | Crisp subtle entrance (`scale 1.0 → 1.08` over `2–3 frames`, instant settle — NO bouncy overshooting wobble). | `spring({ damping: 12, stiffness: 280 })` -> `1.14` scale | Tighten pop to `damping: 18, stiffness: 360, mass: 0.35`, peak scale **`1.08`** so text never jitters vertically. |
