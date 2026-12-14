# Siliditahu Studio — 2D, 2.5D & Full 360° 3D AI Stickman Video Framework

**Siliditahu Studio** adalah framework produksi video animasi AI berbasis **Antigravity Skills + Remotion 4 + Three.js (`@react-three/fiber`) + Blender 5.3 MCP**, dirancang untuk mengubah satu kalimat topik atau naskah menjadi video explainer 2D berlapis maupun **dunia cerita 360° penuh** bergaya *Rick's Clips 3D* / *Vox / Fern Diorama* dengan audio, sinkronisasi bibir & caption otomatis, foley SFX prosedural, normalisasi loudness `-14 LUFS`, dan QA visual otomatis.

---

## Fitur Utama Framework

- **Mesin Tiga-Mode 2D + Continuous 360° 3D + Blender 5.3 Cinema (`blender_shots`):**
  - **2D Cinematic Explainer (`CameraRig` + `VfxLayer`):** multi-shot virtual (`zoom_burst`, `dutch_tilt`, `over_shoulder`, `dofBlur`), layout 3-zona `9:16`, 4-plane parallax, kartu diagram SVG/Lucide.
  - **Full 360° 3D / 2.5D World (`engine_mode: "continuous_3d"`):** satu kanvas WebGL `<ThreeCanvas>` persisten lintas-scene untuk *360° orbit*, *CatmullRom spline fly-through*, modulasi cahaya & kabut terowongan, *Bloom*, dan **Optical Radial Speed Blur (`RadialBlurEffect`)**.
  - **Blender 5.3.0 EEVEE Cinema (`engine_mode: "blender_shots"`):** library Python reusable di `.agents/skills/blender-cinema/lib/` (Lit 2.5D Rig + 2-Bone Analytical IK, 50 ekspresi wajah 1024px, infinite high-speed rail treadmill, Y-turnout switching track, dark tunnel treadmill, procedural 48kHz Foley, storyboard verifier, & mastering CFR `-bf 0` / `-14 LUFS`) yang dijahit sebagai `shotClips` di Remotion.
- **Rig Karakter 2D-in-3D (`Character25D`) & Pure 3D (`Stickman3D`):**
  - `Character25D`: kanvas `768×1024` deterministik dengan outline tinta kartun tebal, lengan/kaki kurva Bezier, kostum bertumpuk (`engineer`, `boss_gold`, `tycoon_tophat`, `rival_captain`, `citizen`), pose lengkap (`crouch_saw`, `point_angry`, `shrug`, `hold_newspaper`, `hold_teacup`, `hold_sign`, `hold_money`), cairan emosi naik (*purple flush*), asap telinga kartun, lip-sync `mouthOpen`, dan bayangan siluet akurat (`customDepthMaterial`).
- **World-Building 360° & Hero Assets Blender 5.3:**
  - Kit prosedural `World360Kit` & `World360FullComponents` (`TerrainHeightfield360` *Dual-LOD*, `CanyonRiverWater3D`, `DesertDetails360` *InstancedMesh*, `RailTrackSystemFull` I-beam + *tie-plate* + *spikes* + *turnout*, `Atmosphere360Extras`, `FieldWorkstationDetailed3D`, `SoftSmokePlume3D`).
  - **11 Model Hero `.glb` siap pakai** di `.agents/skills/stickman-video/assets/remotion-project/public/models/` plus integrasi langsung **Blender 5.3 MCP** dan CLI [blender-export.ps1](./.agents/skills/stickman-video/scripts/blender-export.ps1).
- **Audio TTS, Tata Suara 3-Tier, Alignment & QA Otomatis:**
  - TTS *all-or-nothing* **Gemini TTS (`google-genai`, 5 suara prebuilt)** + fallback otomatis **Edge-TTS (`id-ID-ArdiNeural` / `en-US-GuyNeural`)** + impor rekaman mentah (`import-raw-audio.ps1`).
  - **Arsitektur Tata Suara 3-Tier (`cinematic-sound-and-motion`):** *(1) Human Vocal Foley* via Gemini TTS (napas terengah-engah, *gasp*, helaan napas), *(2) Real Field-Recorded CC0 SFX* otomatis lewat [sfx_cc0_fetcher.py](./.agents/skills/cinematic-sound-and-motion/scripts/sfx_cc0_fetcher.py) (63 paket UCS `SSE_Library_*` FLAC CC0 di Internet Archive + Wikimedia Commons + Freesound CC0, cache standar `48 kHz WAV` di `assets/sfx_cc0/`), dan *(3) Procedural DSP* khusus nada elektronik.
  - **Dinamika Mikro Dunia Hidup & Koreografi Kamera (`living_dynamics.py`):** Hujan/presipitasi jatuh kontinyu 3 lapis (*seamless dual-tile*), titik dua jam digital berdetak `1 Hz`, LED CCTV berkedip, sapuan lampu kendaraan luar sinkron Doppler, pola kamera *3-Beat Spatial Pull-Back → Sweep → Push-In*, dan **Transisi Bermotivasi** (`MotivatedBlackDipOverlay`: `dipInFrames`, `dipOutFrames`, `flickerOutFrames`) di `StickmanVideo.tsx`.
  - **Standar Studio Permanen (`.agents/rules/`):** `comic-prop-detailing.md` (anti-Roblox *bevel*, rak berongga 3D, perangkat berlayar 1 sisi, opasitas baju `alpha=255`, artikulasi multi-sendi, kronologi diegetik), `cinematic-craft-and-audio.md` (tata suara 3-tier, dinamika mikro, *pull-back* kamera, transisi bermotivasi), `surgical-video-revision.md` (revisi bedah selektif tanpa render ulang penuh), dan `video-output-mapping.md` (retensi otomatis `max_keep=2`).
  - Caption `clean_outline` `Montserrat 900` 1–2 kata dengan *Reels 2026 Safe-Zone* (`captionBottomPct`, `captionMaxWidthPx`, `captionLeftPct`), normalisasi FFmpeg **-14.0 LUFS** (`loudnorm.ps1`), dan `qa.ps1 --watch` (*blackdetect* + contact sheet `*_watch_grid.jpg`).

---

## Struktur Direktori Framework

```text
siliditahu-studio/
├── .agents/
│   ├── rules/                       # Guardrail permanen (comic-prop-detailing, cinematic-craft-and-audio, surgical-video-revision, video-output-mapping)
│   └── skills/
│       ├── stickman-video/          # Core audio/alignment/caption/render/QA skill & Remotion 4 engine
│       │   ├── scripts/             # tts, align, build-scenes, render, loudnorm, qa, blender-export
│       │   ├── references/          # scene-schema, shot-director, voice-tags, qa-checklist
│       │   └── assets/remotion-project/
│       │       ├── public/models/   # 11 Hero GLB Blender 5.3
│       │       └── src/             # StickmanVideo (dip/flicker transitions), Caption (safe-zone), Character25D, Three.js 360°, pipeline/
│       ├── blender-cinema/          # Skill & library Python V2 Blender 5.3 EEVEE Cinema (lib/)
│       ├── cinematic-sound-and-motion/  # Tata suara 3-tier (scripts/sfx_cc0_fetcher.py) & dinamika mikro + kamera pull-back (scripts/living_dynamics.py)
│       ├── comic-prop-detailing/    # Resep detail komik, bevel anti-Roblox, layar 1 sisi, opasitas & artikulasi rig
│       ├── surgical-video-revision/ # SOP revisi bedah selektif (incremental patching)
│       ├── shot-director/           # Penyutradaraan kamera & shot list sinematik
│       ├── lidi-3d/                 # Skill penyutradaraan 3D 360°, aturan Blender & ANGLE WebGL
│       └── threejs-*/               # Paket referensi lengkap Three.js (fundamentals, materials, lighting, shaders, R3F, postprocessing)
├── style-library/                   # Panduan gaya visual, kamera, ritme & narasi studio
├── .env.example                     # Template environment variable (salin menjadi .env)
└── README.md
```

---

## Memulai Cepat (Quickstart)

### 1. Prasyarat Sistem
- **Node.js** `>= 20.19` & npm
- **Python 3.10+** (`pip install -r .agents/skills/stickman-video/assets/remotion-project/requirements.txt`)
- **FFmpeg & FFprobe** tersedia di `PATH`
- **Google Chrome** (atau Edge) — direkomendasikan untuk WebGL `--gl=angle` pada Windows
- *(Opsional)* **Blender 5.3+** dengan add-on MCP server (`localhost:9876`) atau mode background CLI

### 2. Instalasi Awal
```powershell
# 1. Install dependensi Python & Remotion
pip install -r .agents/skills/stickman-video/assets/remotion-project/requirements.txt
npm --prefix .agents/skills/stickman-video/assets/remotion-project install

# 2. Konfigurasi environment (opsional tanpa GEMINI_API_KEY, otomatis memakai edge-tts)
Copy-Item .env.example .env

# 3. Verifikasi seluruh dependensi
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/preflight.ps1
```

### 3. Jalankan Contoh Dunia 360° Penuh (*Full World Tour*)
```powershell
# 1. Generate audio TTS + word alignment + props/SFX (menulis src/generated/video-props.json)
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/tts.ps1 --scenes public/scenes_full_world_tour.json
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/align.ps1 --scenes public/scenes_full_world_tour.json
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/build-scenes.ps1 --scenes public/scenes_full_world_tour.json

# 2. Uji typecheck & lint
npm --prefix .agents/skills/stickman-video/assets/remotion-project run lint

# 3. Render draft / final 1080x1920, normalisasi -14 LUFS, dan jalankan QA + Contact Sheet
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/render.ps1 -Mode final -Scenes public/scenes_full_world_tour.json
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/loudnorm.ps1
powershell -ExecutionPolicy Bypass -File .agents/skills/stickman-video/scripts/qa.ps1 --scenes public/scenes_full_world_tour.json --watch
```

---

## Cara Membuat Episode / Dunia 3D Baru

1. **Mode 2D / Rapid 3D (`engine_mode: "scene_blocks"`):** Buat `public/scenes_<episode>.json` mengacu pada [scene-schema.md](./.agents/skills/stickman-video/references/scene-schema.md) dan pilih `meta.skin` (`lidi`, `detektif`, `brutal`, `glass`, `rick_3d`, `vox_doc`).
2. **Mode Full 360° Continuous 3D (`engine_mode: "continuous_3d"`):**
   - Buat komponen stage baru di `assets/remotion-project/src/episodes/<NamaStage>.tsx` memakai komponen di `World360Kit.tsx` / `World360FullComponents.tsx`, `Character25D.tsx`, `<GlbAssetLoader anchorBottom={false} />`, dan `<PostEffects3D />`.
   - Daftarkan stage di [registry.tsx](./.agents/skills/stickman-video/assets/remotion-project/src/episodes/registry.tsx), lalu set `"engine_mode": "continuous_3d"` dan `"episode_stage": "<stage_id>"` pada JSON episode.
   - Patuhi aturan deterministik & ANGLE WebGL di [threejs-remotion-rules.md](./.agents/skills/lidi-3d/references/threejs-remotion-rules.md) dan [world-and-camera-rules.md](./.agents/skills/lidi-3d/references/world-and-camera-rules.md) (uji sudut kunci lewat `--sequence --frames=N-(N+1)` sebelum render final).

---

## Sistem Skin Modular (`meta.skin`)

| `meta.skin` | Alias | Karakteristik Visual |
|---|---|---|
| **`lidi`** *(default)* | `stick` | Colorful flat explainer standar cerah |
| **`detektif`** | `noir` | Maskot biru malam + aksen emas, *evidence cards*, spotlight |
| **`brutal`** | `pop` | Neubrutalism kontras tinggi, outline tebal & hard drop shadow |
| **`glass`** | `tech` | Glassmorphism gelap beraksen neon futuristik |
| **`rick_3d`** | `rick` | 3D/2.5D kontras tinggi + caption `clean_outline` 1–2 kata |
| **`vox_doc`** | `vox` | Editorial dokumenter navy gelap, arsip krem & aksen merah/emas |
