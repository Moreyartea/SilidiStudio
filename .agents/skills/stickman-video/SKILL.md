---
name: stickman-video
description: >-
  Buat video animasi stickman (orang lidi) dengan narasi suara AI dari topik
  atau naskah. Mendukung Bahasa Indonesia dan Inggris. Output: MP4 1080p
  landscape dan/atau 9:16 portrait (Shorts/Reels/TikTok) dengan caption
  sinkron, SFX, dan musik latar. Gunakan saat user minta: video stickman,
  animasi orang lidi, whiteboard animation, explainer video sederhana,
  stick figure animation, video edukasi animasi, atau motion graphics
  sederhana dengan karakter garis.
---

# Stickman Video Creator

Mengubah satu kalimat topik atau naskah menjadi video animasi stickman bergaya *modern explainer* sinematik penuh warna: mesin kamera 2.5D virtual (`CameraRig`), 3D `ShotDirector3D` + `LightingPresets3D` + `Character25D` Lit 3-zone (`style-library/RULE.md` v2.0), layout 3-zona untuk 9:16, 97+ SFX prosedural 44.1kHz (dengan dukungan hybrid real foley `assets/sfx_real/`) + BGM lembut, narasi AI (Gemini TTS + Edge-TTS fallback) dengan mastering ketat `-14.0 LUFS / LRA 1.8–3.5 LU`, caption `clean_outline` pixel-locked (`bottom: 27.7%`, glif `52px`, sync `±1f`), dan 28-point visual QA otomatis (`webapp-testing`).

## Use This Skill When

- User meminta video stickman, animasi orang lidi, atau whiteboard animation.
- User meminta explainer video edukatif sederhana dengan karakter animasi 2D garis.
- User memberikan topik atau naskah dan menginginkan output MP4 (16:9 dan/atau 9:16).

## Do NOT Use When

- User menginginkan video live-action atau stok footage nyata. *(Catatan: untuk animasi stickman **3D / 2.5D dunia 360°** gaya Rick's Clips atau Vox Diorama, tetap gunakan core engine ini bersama skill `.agents/skills/lidi-3d/SKILL.md` dengan `engine_mode: "continuous_3d"` atau `layoutStyle: "three_d"`!)*
- User hanya membutuhkan file audio/podcast tanpa visual video.
- User ingin mengedit video MP4 eksternal yang sudah ada (gunakan ffmpeg/editor).

---

## Prerequisites (Preflight Check)

Jalankan preflight check **sebelum** memulai pipeline:

- **Windows (PowerShell):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/preflight.ps1
  ```
- **POSIX / Git Bash:**
  ```bash
  bash .agents/skills/stickman-video/scripts/preflight.sh
  ```

Preflight memeriksa Node >= 18, npm, `ffmpeg`, `ffprobe`, Python dengan SDK resmi
`google-genai` dan `edge-tts`, browser Chrome/Edge/Chromium, ruang disk >= 2 GB,
`node_modules` di `assets/remotion-project`, dan status `GEMINI_API_KEY`.
**Jika pemeriksaan kritis gagal, laporkan kekurangan spesifik ke user dan STOP.**

*(Catatan: Tanpa `GEMINI_API_KEY`, pipeline otomatis memakai fallback `edge-tts` tanpa API key; untuk uji coba offline penuh tanpa internet, gunakan flag `--mock`).*

---

## Pilihan Penyedia TTS, Suara, & Gaya Bicara

Pipeline menggunakan kebijakan **strict all-or-nothing provider consistency** agar suara seluruh scene dalam satu video selalu seragam dan tidak pernah belang antar penyedia.

### 1. Utama — Gemini TTS (`google-genai`)
- **Env Key:** `GEMINI_API_KEY` (opsional model override: `GEMINI_TTS_MODEL`, default `gemini-2.5-flash-preview-tts`).
- **Format Output:** Raw PCM (`24kHz, 16-bit signed little-endian, mono`) dibungkus WAV via modul `wave`, lalu distandarkan FFmpeg (`44.1kHz`, mono, `silenceremove` di ujung keheningan, dan normalisasi `loudnorm`).
- **Jeda & Ketahanan Error:** Jeda aman antar-scene (`GEMINI_INTER_SCENE_DELAY_SEC`, default `2.0` detik) + *exponential backoff retry* pada HTTP 429 (`RESOURCE_EXHAUSTED`). Jika gagal permanen setelah retry atau `GEMINI_API_KEY` kosong, seluruh scene video diregenerasi dengan `edge-tts`.

| Suara Prebuilt Gemini | Karakteristik | Status |
|---|---|---|
| **`Puck`** | Santai, ekspresif, cocok untuk narator edukasi | **Default** |
| `Charon` | Berat, informatif, mantap | Opsional |
| `Fenrir` | Energik, dinamis, tegas | Opsional |
| `Kore` | Jelas, seimbang, natural | Opsional |
| `Aoede` | Halus, ramah, komunikatif | Opsional |

### 2. Cadangan — Edge-TTS (Tanpa API Key)
- Dipakai otomatis secara menyeluruh (*all-or-nothing*) jika Gemini TTS tidak tersedia atau gagal permanen, atau dipilih langsung dengan `TTS_PROVIDER=edge-tts` / `--provider edge-tts`.
- Output distandarkan dengan rantai FFmpeg yang sama (`44.1kHz`, mono, `silenceremove`, `loudnorm`).

| Suara Edge-TTS | Bahasa | Rate Default | Pitch Default | Status |
|---|---|---|---|---|
| **`id-ID-ArdiNeural`** | Indonesia (Pria) | `+16%` | `-2Hz` | **Default** |
| `id-ID-GadisNeural` | Indonesia (Wanita) | `+14%` | `+0Hz` | Override |
| `en-US-GuyNeural` | Inggris (Pria) | `+10%` | `+0Hz` | Default EN |
| `en-US-JennyNeural` | Inggris (Wanita) | `+10%` | `+0Hz` | Override EN |

### 3. Cara Mengganti Suara & Gaya Bicara
- **Director Style Prompt Default (Gemini TTS):**
  > `"Bacakan teks berikut dalam bahasa Indonesia dengan gaya narator edukasi YouTube Shorts yang santai, ekspresif, ritme dinamis, dan artikulasi jelas. Hanya ucapkan teks di dalam tanda kutip:"`
- **Mengganti gaya bicara:**
  1. Set env `GEMINI_TTS_STYLE="..."` (atau di file `.env` berbasis `.env.example`), **atau**
  2. Tambahkan field `meta.tts_style` di `scenes.json`, **atau**
  3. Kirim flag CLI `--style "..."` ke `scripts/tts.ps1` / `scripts/tts.sh`.
- **Mengganti suara:**
  - Gemini: set `GEMINI_TTS_VOICE=Charon` (atau `Puck`, `Fenrir`, `Kore`, `Aoede`), pass `--voice Charon`, atau atur di `meta.narrator_voice_id` / `meta.character_voices` / [voices.json](./assets/remotion-project/src/config/voices.json).
  - Edge-TTS: set `EDGE_TTS_VOICE=id-ID-GadisNeural` (rate otomatis `+14%`), override manual lewat `EDGE_TTS_RATE` / `EDGE_TTS_PITCH` atau `--voice` / `--rate` / `--pitch`.

Detail panduan ekspresi & gaya narasi tersedia di [voice-tags.md](./references/voice-tags.md).

---

## Pipeline Instructions

> Pada setiap perintah di bawah, gunakan wrapper `.ps1` di Windows PowerShell atau `.sh` di POSIX/Linux/macOS.

### Fase 1: Tentukan Bahasa, Aspect Ratio, Skin, dan Voice

1. Deteksi bahasa dari prompt user (`"id"` atau `"en"`). Jika ambigu, tanya user.
2. Pilih **Skin Visual (`meta.skin`)** dari prompt user (mendukung nama resmi maupun alias nama pendek tanpa perlu mengedit komponen inti):
   - Jika user tidak menyebut skin → pakai `"lidi"` (default).
   - Jika user menyebut kata kunci atau alias berikut, langsung petakan ke `meta.skin`:

   | `meta.skin` | Alias Pendek | Pemicu Prompt User (Contoh) | Gaya Visual & Karakter |
   |---|---|---|---|
   | **`lidi`** *(default)* | `stick` | *"skin lidi"*, *"skin stick"*, *"standar"*, *"colorful flat"* | Explainer colorful flat cerah standar |
   | **`detektif`** | `noir` | *"skin detektif"*, *"skin noir"*, *"maskot siliditahu"*, *"gaya kasus"* | Maskot **Siliditahu**: topi *deerstalker* & kaca pembesar opsional, biru malam + kuning emas, kartu *evidence*, efek *spotlight* |
   | **`brutal`** | `pop` | *"skin brutal"*, *"skin pop"*, *"neubrutalism"*, *"kontras tinggi"* | Outline hitam tebal, *hard drop shadow* tanpa blur, warna kuning/cyan/magenta, sudut tegas |
   | **`glass`** | `tech` | *"skin glass"*, *"skin tech"*, *"glassmorphism"*, *"futuristik"*, *"sains"* | Panel kartu gelap semi-transparan buram, garis aksen neon, nuansa futuristik/sains |

3. Tetapkan parameter:
   - `language`: `"id"` atau `"en"`
   - `aspect_ratio`: `"16:9"` (default), `"9:16"`, atau `"both"`
   - `target_duration_sec`: sesuai permintaan user (default `75`, atau mis. `30` untuk Shorts singkat)
   - `visual_style`: `"modern_explainer"` (gaya visual berwarna cerah, 3-zona pada `9:16`)
   - `skin`: `"lidi" | "stick" | "detektif" | "noir" | "brutal" | "pop" | "glass" | "tech"` (default `"lidi"`)
   - `bgm`: `{ track: "bgm_curious_soft" | "bgm_uplifting_soft" | "bgm_noir_mystery" | "bgm_brutal_groove" | "bgm_tech_pulse" | "none", volume: 0.08 }` (jika `bgm` dikosongkan, otomatis mengikuti mood BGM bawaan skin aktif)
4. Gunakan konfigurasi voice default per bahasa di:
   [voices.json](./assets/remotion-project/src/config/voices.json)

### Fase 2: Tulis Naskah, Kamera, SFX, & VFX → `scenes.json`

1. Susun naskah menjadi 5–12 scene sesuai target durasi (masing-masing ±5–15 detik, maksimal ~450 karakter per scene).
2. Tulis kalimat dengan tanda baca alami (`,`, `...`, `!`, `?`) dan hindari bracket instruksi berlebih; referensi ekspresi ada di [voice-tags.md](./references/voice-tags.md).
3. Terapkan panduan pelafalan untuk singkatan/istilah asing ([pronunciation-glossary.md](./references/pronunciation-glossary.md)).
4. Gunakan desain visual **modern explainer berlapis + sinematografi kamera 2.5D + SFX/VFX terarah**:
   - Pilih background berwarna hidup (`office`, `bedroom_night`, `night_sky`, `lab`, `classroom`, `whiteboard`, `outdoor_field`, `stage`).
   - Pada rasio `9:16`, manfaatkan **Zona Atas (`y: 6%–48%`)** dengan Hero Infographic Card (`variant: "card"`), **Zona Tengah (`y: 48%–78%`)** dengan karakter beraksen warna (`outfit_color`, `show_label: false`) + prop interaktif opsional (`variant: "prop"`).
   - **Aturan Wajib Penyutradaraan `cameraShots`:**
     - **DILARANG** memakai `wide` statis lebih dari 1 scene berturut-turut.
     - **Tiap scene `>= 4 detik` WAJIB memiliki minimal 2 beat kamera**, dan **scene `>= 12 detik` WAJIB memiliki minimal 3 beat kamera** (mis. `medium` `"center"` → `zoom_burst` ke `"diagram"`/`"diagram_left"`/`"diagram_right"` → `closeup`/`dutch_tilt` karakter dengan `dofBlur`, atau `two_shot` → `over_shoulder`).
     - **Manfaatkan target zona kamera dinamis:** `"center"`, `"diagram"`, `"diagram_left"`, `"diagram_right"`, `"diagram_top"`, `"diagram_bottom"`, `"focus:x,y"`, atau ID karakter (`"lidi"`). Saat kamera melakukan `closeup` ketat ke karakter, diagram atas otomatis fade-out mulus agar tidak terpotong di tepi layar.
     - **Sesuaikan sudut POV dengan emosi naskah:** bingung/ragu = `dutch_tilt` / `high_angle`; fakta mengejutkan = `zoom_burst` + `closeup` + `shakeOnSfx`; dialog/objek = `over_shoulder_left/right` + `dofBlur`; melihat langit/ide = `pov_look_up` / `tilt_up`.
     - Gunakan transisi cepat antar-scene (`whip_pan_left`, `whip_pan_right`, `zoom_in_cut`, `zoom_out_cut`, `flash_cut`, `hard_cut`, `pop`) yang otomatis memicu *Auto-Transition SFX*.
   - **Aturan Wajib Audio-Visual Parity & `anchorWord` Sync:**
     - **DILARANG memperkaya audio efek (SFX) tanpa visual yang setara.** Setiap objek konkret atau kata kunci yang disebut narator (mis. *"GPU"*, *"token"*, *"USB-C"*, *"perisai retak"*, *"terdorong keluar"*) WAJIB divisualisasikan secara nyata sebagai ilustrasi bergerak (`AiSeriesCanvas` / `PropsLayer` / `lucide-react` + `@remotion/paths` + `@remotion/shapes`) dan diikat lewat `visualCues` dengan **`anchorWord`**, dipasangkan dengan gerakan `cameraShots` dan efek `vfx` pada beat kata yang sama!
     - Gunakan `anchorWord` pada `sfxEvents`, `vfx`, `cameraShots`, dan `visualCues` agar `build-props.ts` mengunci waktu eksekusi ke timestamp kata hasil `alignment/{scene_id}.json`.
   - **Aturan Penempatan `sfxEvents` & `vfx`:**
     - Tempatkan `sfxEvents` (`pop_bubble`, `whoosh_fast`, `whip_pan`, `sub_boom`, `ding_chord`, `boing_spring`, `huh_slide`, `charge_up`, `sparkle_chime`, `confetti_pop`, `click_snap`, `bubble_fizz`, `clock_tick`, `footstep_tap`, serta paket AI/noir v11 seperti `keystroke_burst`, `synapse_hit`, `usb_plug_click`, `shield_crack`, dll.) dan `vfx` (`speed_lines`, `impact_burst`, `light_rays`, `bokeh_particles`, `confetti_burst`, `energy_sparks`, `film_grain_vignette`, `shockwave_ring`, `glitch_flash`, `laser_sweep`, `spotlight_focus`) tepat pada beat naskah dan pergantian shot—jangan berlebihan di setiap frame dan pastikan tidak menutupi caption atau wajah karakter.
   - **Perpustakaan Tool Visual Terpasang (`assets/remotion-project`):** `@remotion/paths` (`evolvePath`, `interpolatePath`), `@remotion/shapes` (`Polygon`, `Star`, `Pie`), `@remotion/noise` (`noise2D` handheld organik), dan `lucide-react` untuk ikon vektor teknis tajam.
   - Referensi lengkap ada di [animation-library.md](./references/animation-library.md).
5. Ikuti format tepat di [scene-schema.md](./references/scene-schema.md) (`version: 1`).
6. Simpan ke `assets/remotion-project/public/scenes.json` (atau path target dan kirimkan argumen `--scenes`).

> **⏸️ CHECKPOINT 1 (Naskah): Tampilkan ringkasan `scenes.json` dan estimasi karakter ke user untuk persetujuan.**
> Jangan jalankan API TTS sebelum user menyetujui naskah.

### Fase 3: Generate Audio per Scene (TTS + Cache + All-or-Nothing)

Jalankan untuk semua scene (atau satu scene dengan `--scene <scene_id>`):

```powershell
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/tts.ps1
```
Atau:
```bash
bash .agents/skills/stickman-video/scripts/tts.sh
```

Perilaku script:
- Audio di-generate **per scene** dan di-cache lokal dengan hash `SHA256(provider, modelId, voice, style, rate, pitch, text)`. Scene yang teks/parameternya tidak berubah otomatis *cache hit* tanpa panggilan API.
- **Utama:** Gemini TTS (`google-genai`, model `gemini-2.5-flash-preview-tts`) memisahkan *director style prompt* dari teks narasi, membungkus PCM 24kHz via `wave`, lalu menstandarkan WAV ke `44.1kHz, mono` (`silenceremove` + `loudnorm`) dan mengukur durasi presisi via `ffprobe`.
- **Cadangan All-or-Nothing:** Jika `GEMINI_API_KEY` kosong atau Gemini gagal permanen (misalnya HTTP 429 `RESOURCE_EXHAUSTED` setelah *exponential backoff retry*), seluruh scene dalam video otomatis diregenerasi dengan `edge-tts` (`id-ID-ArdiNeural`, `rate="+16%"`, `pitch="-2Hz"`).
- **Import Voiceover Mentah (`audioMentah/`):** Jika user menyediakan rekaman voiceover penuh, jalankan `import-raw-audio.ps1 --input "audioMentah/<file>.wav" --scenes <scenes.json> --voice <Voice>` untuk memecah audio berdasar silence menjadi WAV 44.1kHz terstandar per scene dan menghasilkan *word alignment* otomatis (melewati API TTS).
- **Mode `--mock`:** Menghasilkan file WAV `44.1kHz` mono offline tanpa API key dan tanpa internet dengan durasi realistis ~2.6 kata/detik.

### Fase 4: Pengukuran Durasi & Word Timestamps

```powershell
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/align.ps1
```

Script membaca durasi presisi hasil `ffprobe` untuk tiap scene, lalu membagi *word-level timestamps* secara proporsional berbasis jumlah suku kata & karakter (serta bobot jeda tanda baca) ke `output/alignment/{scene_id}.json`. Tag `[...]` otomatis dihapus dari caption.

### Fase 5: Build Remotion Props & Timeline

```powershell
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/build-scenes.ps1
```

Menghasilkan/memutakhirkan preset SFX & BGM 44.1kHz prosedural di `public/sfx/`, memvalidasi `scenes.json` dengan Zod, membaca durasi presisi `ffprobe` dari WAV per scene, memetakan kontinuitas karakter, meneruskan `cameraShots`, `sfxEvents`, `autoSfxEvents`, `vfx`, dan `bgm`, lalu menulis `assets/remotion-project/src/generated/video-props.json`.

### Fase 6: Preview Render (540p Draft)

```powershell
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/render.ps1 -Mode preview
```
(POSIX: `bash .agents/skills/stickman-video/scripts/render.sh --preview`)

Merender draft `--scale=0.5` (960×540 / 540×960) dengan cepat untuk review sebelum render 1080p final.

> **⏸️ CHECKPOINT 2 (Preview): Sampaikan path video preview (`output/final/*_preview.mp4`) ke user.**
> Jika user meminta revisi scene X, ubah hanya scene X di `scenes.json`, lalu jalankan ulang Fase 3–6 (scene lain tetap memakai cache).

### Fase 7: Final Render (1080p / 9:16) & Loudness Normalization

```powershell
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/render.ps1 -Mode final
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/loudnorm.ps1
```
(POSIX: `render.sh --final && loudnorm.sh`)

`loudnorm` menormalisasi track final ke target **-14.0 LUFS** (true peak ≤ -1.0 dBTP) melalui `ffmpeg`.

### Fase 8: QA Otomatis & Watch Visual QA

```powershell
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/qa.ps1 --watch
# Atau jalankan Watch Visual QA secara terpisah:
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/watch-qa.ps1 --scenes public/scenes.json
```

Memverifikasi checklist otomatis di [qa-checklist.md](./references/qa-checklist.md): validitas audio, monotonicity timestamps, tidak ada gap > 2 detik, kesesuaian kata caption, aturan sinematografi multi-shot (`>=2` beat untuk `>=4s` dan `>=3` beat untuk `>=12s`), **Sinkronisasi Audio-Visual (`anchorWord` valid & setiap scene ber-SFX memiliki visual cue/ilustrasi nyata)**, resolusi, FPS, LUFS, ukuran file, serta **Watch Visual QA** (`ffmpeg blackdetect` 0 frame hitam tak terduga + contact sheet `*_watch_grid.jpg` 3 beat/scene untuk inspeksi visual sebelum finalisasi).

### Fase 9: Output & Pelaporan

Laporkan kepada user:
- Path file MP4 final terstruktur di `output/<Judul Pendek>/<Judul Pendek> - Versi <N>.mp4` (otomatis menyimpan maksimal **2 versi terbaru** per judul — saat Versi 3 sukses dirender, Versi 1 otomatis terhapus via `src/pipeline/output-manager.ts`; gunakan `meta.short_title` atau `--title "<Judul Pendek>"` untuk nama pendek)
- Path thumbnail (`*_thumb.png`/`jpg`) dan metadata JSON (`*_meta.json`) di folder judul yang sama
- Penyedia TTS aktif (`gemini`, `edge-tts`, atau `mock`), durasi total, bahasa, status QA, serta statistik cache hit vs. karakter baru.

---

## Constraints

- **JANGAN** menulis API key di dalam kode, `SKILL.md`, atau `scenes.json`. Gunakan environment variables / `.env`.
- **JANGAN** mencampur dua penyedia TTS berbeda di dalam satu video; patuhi kebijakan *all-or-nothing provider consistency*.
- **JANGAN** gunakan asset berhak cipta. Gunakan SFX/BGM prosedural/royalty-free bawaan di `public/sfx/` atau generator lokal.
- **JANGAN** melewati Checkpoint 1 (naskah) dan Checkpoint 2 (preview) tanpa konfirmasi user.
- **JANGAN** memanggil TTS berulang pada scene yang tidak berubah — gunakan cache hash `(provider, voice, style, rate, text)`.
- Estimasi biaya & kuota Gemini TTS vs Edge-TTS gratis tersedia di [budget-reference.md](./references/budget-reference.md).

---

## Arsitektur Modular Multi-Skill & Shared Core Engine

Workspace ini dirancang agar semua variasi gaya visual maupun konsep skill baru di `.agents/skills/` **berbagi satu core engine terpusat** tanpa menduplikasi logika TTS, kamera, SFX/VFX, atau QA:

- **Skin Preset Layer (`src/skins/`):** Mengatur palet latar, gaya Hero Card & prop, aksesoris & ketebalan garis Si Lidi, caption (`box` vs `clean_outline`), serta mood VFX/BGM melalui `SkinConfig` yang dipicu oleh `meta.skin`.
- **Shared Core Engine (`assets/remotion-project/` & `scripts/`):**
  - TTS & Cache: `src/pipeline/tts.ts`, `tts-adapter.ts`, `tts_provider.py`
  - Alignment & Props: `src/pipeline/align.ts`, `build-props.ts` (mendukung `meta.scene_pad_sec: 0.0` untuk nol jeda mati), `generate-sfx.ts`
  - Kamera & VFX 2D / 360° 3D: `src/components/CameraRig.tsx`, `VfxLayer.tsx`, `Caption.tsx`, `three/ThreeStage.tsx`, `three/Continuous3DWorld.tsx`, `three/Character25D.tsx`, `three/PostEffects3D.tsx`, `three/world360/World360Kit.tsx`, `three/world360/World360FullComponents.tsx`
  - Render, Blender, & QA: `src/pipeline/render-cli.ts`, `loudnorm.ts` (mendukung `--file <mp4>` untuk target spesifik), `qa.ts`, `scripts/qa.ps1`, `scripts/blender-export.ps1`
- **Kebebasan Mode Continuous 3D (`engine_mode: "continuous_3d"`):** Untuk video cerita 3D/2.5D sinematik penuh (gaya *Rick's Clips* & dunia terbuka 360°), daftarkan komponen panggung di `src/episodes/registry.tsx` dan arahkan `meta.episode_stage` di `scenes_<slug>.json` agar kamera spline, karakter `Character25D`, terrain 360°, hero GLB Blender 5.3, partikel lembut, dan shader berjalan dalam satu `<ThreeCanvas>` kontinu sambil tetap memakai urutan wajib `tts.ps1` → `align.ps1` → `build-scenes.ps1` → `render.ps1` → `loudnorm.ps1` → `qa.ps1 --watch`! (Lihat [lidi-3d SKILL.md](../lidi-3d/SKILL.md) untuk aturan WebGL ANGLE, batas `pointLight`, `anchorBottom={false}`, dan uji 2-frame `--sequence`.)
- **Pola Menambah Skill Konsep Baru (mis. `.agents/skills/lidi-3d/`, `.agents/skills/lidi-kasus/`):**
  1. Buat folder skill baru di `.agents/skills/<nama-skill>/` berisi `SKILL.md` (instruksi konsep/format cerita) dan `references/` khusus (mis. struktur alur investigasi untuk `lidi-kasus`, atau preset kamera/kedalaman untuk `lidi-3d`).
  2. Gunakan preset `meta.skin` yang sesuai (atau tambahkan preset baru di `assets/remotion-project/src/skins/`).
  3. Simpan naskah proyek di file JSON target (mis. `public/scenes_<konsep>.json`), lalu panggil skrip core yang sama dengan argumen `--scenes <path>` (`tts.ps1`, `align.ps1`, `build-scenes.ps1`, `render.ps1 -Scenes <path>`, `qa.ps1 --scenes <path>`).

---

## References

- [Scene JSON Schema](./references/scene-schema.md)
- [Shot Director Guide](./references/shot-director.md)
- [REAS Style Blueprint](./references/reas-blueprint.md)
- [Panduan Suara & Gaya Bicara (Gemini TTS & Edge-TTS)](./references/voice-tags.md)
- [Animation & Pose Library](./references/animation-library.md)
- [Indonesian Pronunciation Glossary](./references/pronunciation-glossary.md)
- [QA Checklist](./references/qa-checklist.md)
- [Budget & Quota Reference](./references/budget-reference.md)
