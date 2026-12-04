---
name: lidi-3d
description: >-
  Buat video animasi stickman 3D/2.5D sinematik (gaya Rick's Clips 3D atau Vox/Fern 3D Diorama)
  memakai dunia 360 derajat Three.js + Blender 5.3 GLB + karakter 2D-in-3D (Character25D) atau
  3D (Stickman3D) di atas core audio/alignment/SFX/loudnorm/QA engine stickman-video.
---

# Si Lidi 3D (`lidi-3d` v5 — Full 360° World & Blender Cinema 2.5D/3D Filmmaking)

> [!IMPORTANT]
> **Rekomendasi Utama Kualitas Sinematik (\$0):** Untuk kualitas studio setara *Referensi.mp4* (PBR Poly Haven CC0, Geometry Nodes kerikil 3D, *Principled Volume* asap/kabut, *AgX* + *EEVEE 5.3* multi-shot, *Infinite High-Speed Treadmill*), gunakan skill permanen **[blender-cinema](../blender-cinema/SKILL.md)** (`engine_mode: "blender_shots"` + `shotClips` di Remotion)!

Skill ini memberi **kebebasan penyutradaraan penuh** untuk membangun video Shorts/Explainer sinematik berkualitas tinggi di atas *core audio & QA engine* (`tts.ps1`, `align.ps1`, `build-scenes.ps1`, `loudnorm.ps1`, `watch-qa.ps1`, `qa.ps1`).

## Dua Mode Produksi (Pilih Sesuai Kebutuhan Kreatif)

### Mode 1: Continuous 360° Episode World *(Direkomendasikan untuk Gaya Viral / Rick's Clips)*
Satu kanvas WebGL `<ThreeCanvas>` persisten (`Continuous3DWorld.tsx`) membentang penuh sepanjang episode sehingga kamera bebas melakukan **orbit 360°**, **spline fly-through lintas lokasi**, **cross-dissolve**, dan **radial speed blur** tanpa terputus antar-scene!

1. **Aktifkan di JSON (`scenes_<slug>.json`):**
   - `meta.engine_mode`: `"continuous_3d"`
   - `meta.episode_stage`: `"<stage_id>"` (didaftarkan di `src/episodes/registry.tsx`)
   - `meta.skin`: `"rick_3d"` (atau `"vox_doc"` / `"detektif"`), `meta.caption_variant`: `"clean_outline"`, `meta.scene_pad_sec`: `0.0` *(zero dead air)*
2. **Bangun Panggung Episode Bebas di `src/episodes/<EpisodeStage>.tsx`:**
   - Gunakan **Karakter 2D-in-3D (`Character25D.tsx`)** untuk gaya *Rick's Clips* autentik: garis tinta kartun tebal, torso kapsul, lengan/kaki kurva Bezier halus (tanpa bola sendi kaku), kostum bertumpuk (topi kondektur bergaris, bandana polkadot, rompi kancing & rantai jam, bowler/top hat), ekspresi dinamis (`angerLevel` ungu naik seperti cairan, `angerSteam`, `sweatDrop`, `grit_anger`, `wink`, *lip-sync* `mouthOpen`), serta `billboard` Y-axis + bayangan siluet akurat (`customDepthMaterial`).
   - Gunakan **Kit Dunia 360° Dasar (`src/components/three/world360/World360Kit.tsx`) & Dunia Penuh `300m×300m` (`World360FullComponents.tsx`):**
     - `SkyDome360` (`fog={false}`, radius `>= 260m` agar melampaui *outer terrain skirt*, langit equirectangular + matahari Bloom)
     - `TerrainHeightfield360` *(Skala Penuh `300m+`)* atau `CanyonTerrain360`: medan *Dual-LOD* tertutup di semua `360°` (koridor datar, lembah utara, palung jurang sungai, tebing mesa bertingkat, cakrawala tertutup — **nol ruang void/tebing 1 sisi!**)
     - `DesertDetails360` (`InstancedMesh` kaktus *prickly-pear* & *saguaro*, semak, batu *talus* berfilter kemiringan, menara *hoodoo*, papan rambu diegetik) & `Atmosphere360Extras` (cincin awan 3D, kawanan burung berkepak, debu emas)
     - `CanyonRiverWater3D` (sungai ber-animasi UV `frame/fps` + cincin riak buih batu)
     - `RailTrackSystemFull` / `RailTrack3D` (ballast kerikil trapesium + `bumpMap`, bantalan kayu + *tie-plate* & paku rel, rel `I-beam` ekstrusi, celah gergaji + *fishplate*, wesel siding, warna muai panas, dan S-curve)
     - `FieldWorkstationDetailed3D` (meja kerja X-frame, kalender 1880, termometer merkuri, jangka sorong), `TelegraphLine3D`, `SoftSmokePlume3D` (**dilarang** memakai bola poligonal keras untuk asap tebal)
   - **Karakter 2D-in-3D (`Character25D.tsx`):** mendukung preset `engineer`, `boss_gold`, `tycoon_tophat`, `rival_captain`, `citizen`, plus pose `crouch_saw`, `point_angry` (tongkat tetap terpasang), `shrug`, `hold_newspaper`, `hold_teacup`, `hold_sign`, `hold_money`, `angerLevel`, `angerSteam`, `lip-sync` `mouthOpen`, dan `billboard` + `customDepthMaterial`.
   - Impor **Aset Hero Blender 5.3 (`.glb`)** via MCP (`localhost:9876`) atau [blender-export.ps1](../stickman-video/scripts/blender-export.ps1) ke `public/models/` (tersedia 11 model hero: `mountain_tunnel_through.glb`, `tunnel_portal.glb`, `steam_locomotive.glb`, `passenger_coach.glb`, `rail_work_camp.glb`, `water_tower.glb`, `semaphore_signal.glb`, `arch_bridge.glb`, `canyon_crane.glb`, `station_terminal.glb`, `frontier_town_blocks.glb`). Set `anchorBottom={false}` untuk model presisi asimetris yang lantainya sudah `Z=0` di Blender!
   - Pasang `<PostEffects3D>` (`Bloom` + `RadialBlurEffect` GLSL berbasis kecepatan kamera!), dan jaga `<= 2` `<pointLight>` aktif bersamaan agar kompilasi shader D3D11/ANGLE tetap stabil.

### Mode 2: Rapid Scene-Blocks JSON (`engine_mode: "scene_blocks"`)
Untuk prototipe cepat atau diorama berbasis JSON murni tanpa menulis komponen TSX baru:
- Set `layoutStyle: "three_d"` pada scene, pilih `cinematicScene` (`"3d_canyon_rail"`, `"3d_golden_stage"`, `"3d_studio_stage"`, dll.), tempatkan model via `glb_props[]`, partikel via `particles_3d[]`, kamera via `cameraMode: "3d_spline"` (`cameraWaypoints3d` + `targetWaypoints3d` + `motionBlurStrength`), dan karakter 3D via `Stickman3D`.
- **Konvensi `yaw3d` pada `Stickman3D`:** Wajah lokal menghadap `+X`. `yaw3d = -1.57` menghadap kamera `+Z`; `-0.95` serong depan-kanan; `-2.05` serong depan-kiri. Hindari `yaw3d > 0` bila wajah harus terlihat kamera.

## Prinsip Mutlak Kualitas Pixel & 360° (Lihat `world-and-camera-rules.md`)

1. **Zero `useFrame` Delta:** Seluruh gerak kamera, karakter, asap, air, burung, dan material wajib murni deterministik dari `globalFrame` / `frame` dan `fps` Remotion (lihat [threejs-remotion-rules.md](./references/threejs-remotion-rules.md)).
2. **Kontrol Penuh 360° & Uji Multi-Sudut Sebelum Render Panjang:** Setiap dunia 3D wajib tertutup di seluruh `0°–360°`, belakang terowongan/gunung, kolong jembatan, hingga puncak mesa. **Wajib** lakukan *spot check* 2-frame `--sequence` (`frames=N-(N+1)`) pada seluruh sudut kunci menggunakan Chrome `--gl=angle` sebelum meluncurkan `render.ps1 -Mode final`.
3. **Storytelling Diegetik & Viewport Bersih (>90% Terbuka):** Hindari menumpuk badge HUD 2D di sudut layar. Gunakan prop 3D nyata di dalam dunia (koran, kalender 1880, termometer, jangka sorong, rambu rel, spanduk) + caption `clean_outline` 1–2 kata tebal di posisi `bottom: ~19%` tanpa kotak background gelap.
4. **Pipeline Audio & QA Wajib Berurutan:** Jalankan urut di `.agents/skills/stickman-video/scripts/`: `tts.ps1 --scenes <path>` (atau `import-raw-audio.ps1`) → `align.ps1 --scenes <path>` → `build-scenes.ps1 --scenes <path>` *(jangan lewati `tts` + `align`)* → `render.ps1 -Scenes <path>` → `loudnorm.ps1 --file <mp4>` → `qa.ps1 --scenes <path> --watch`, lalu **wajib inspeksi visual `*_watch_grid.jpg`**. (Preset SFX v15 mencakup foley industri & lingkungan seperti `tunnel_echo_rumble`, `river_rapids_rush`, `station_bell_clang`, `wind_high_altitude`, `saw_metal_scrape`, `train_chug_loop`, `whoosh_flythrough`.)
