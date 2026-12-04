---
name: blender-cinema
description: Pipeline produksi video animasi 2.5D/3D sinematik biaya $0 memakai Blender 5.3.0 EEVEE + Poly Haven CC0 PBR/HDRI + Geometry Nodes + Lit 2.5D Character Rig + Infinite High-Speed Multi-KM Treadmill, dikomposit di Remotion (engine_mode="blender_shots").
---

# Blender Cinema Skill ($0 Pipeline — Blender 5.3.0 EEVEE + Remotion)

Gunakan skill ini saat membuat video animasi 3D/2.5D sinematik setara kualitas studio (*Rick's Clips 3D* / *Vox/Fern 3D Diorama*) dengan biaya **\$0**:
- **Blender 5.3.0 (`D:\Blender 5.3\blender.exe -b`)** sebagai renderer visual utama per-shot (`1080×1920 @ 30fps`, `BLENDER_EEVEE`, `AgX - Medium High Contrast`, Raytracing, DoF, Motion Blur, Compositor `Fog Glow`).
- **Remotion (`StickmanVideo.tsx`, `engine_mode: "blender_shots"`)** murni sebagai compositor final (hard cuts `shotClips`, narasi WAV + `clean_outline` karaoke captions, SFX ducking, BGM, CFR clean pass `-bf 0`, two-pass linear loudnorm `-14 LUFS`, dan `qa.ps1 --watch`).

## Aturan Wajib Kualitas (Zero Compromise)
1. **Multi-Shot Editing (15–22 Shot per Episode 60–75s):** Pecah setiap scene narasi menjadi 2–3 *hard-cut shots* pendek (`2.5–4.5s/shot`). Jangan pakai 1 kamera drone terus-menerus.
2. **Blender 5.3.0 API Guards:**
   - Render engine: `scene.render.engine = "BLENDER_EEVEE"`.
   - Compositor: `scene.compositing_node_group` + `NodeGroupOutput` + `CompositorNodeGlare` (`Type = "Fog Glow"`).
   - Jangan panggil `read_factory_settings` di sesi MCP; gunakan `eevee53_lookdev.clear_scene_safe()`.
3. **Shadow-Buffer Guard (3× Render Speedup):** Lampu dekoratif (lampu jalan/lentera) WAJIB `light.use_shadow = False`. Hanya *Key Sun* & *Hero Spot Light* yang membuang bayangan.
4. **High-Speed Multi-KM Chase (`rail_treadmill.py`):** Untuk adegan kereta melaju kencang ber-kilometer, gunakan **Infinite Seamless Treadmill (`28–35 m/s` = `100–126 km/h`)** + asap *Principled Volume* horizontal tersapu angin + putaran roda `6+ rev/dtk` + *EEVEE shutter motion blur `0.55`*.
5. **Lit 2.5D Rig (`lit25d_rig.py`) & Orientasi Wajah:** Karakter WAJIB memakai `Principled BSDF` non-emissive (`Emission Strength = 0`) + *Solidify inverted-hull black ink outline* + tekstur PIL 1024px + topi/properti 3D agar terkena cahaya matahari 3D dan membuang bayangan nyata. **Rumus arah wajah (`yaw`):** sisi depan lokal adalah `-Y`; rotasi `+θ` mengelilingi `+Z` mengarahkan wajah ke `(+sin θ, -cos θ, 0)` (mis. `+68°` menghadap `+X` jendela kanan, `+145°` menghadap kamera belakang-kanan, `-28°` menghadap kamera depan-kiri).
6. **Checkpoint Visual Wajib (`verify all`) sebelum Batch Render:** Jalankan `shot_runner.py` dengan `-- verify all` dan inspeksi `storyboard_contact_sheet.jpg` lewat `read_file`. Jika ada karakter terhalang, membelakangi kamera, atau pencahayaan gelap, perbaiki dan re-verify sebelum render Full HD `1080×1920`.
7. **Disk Safety & PTS Stability:** Semua aset PBR, `.blend`, PNG sequence, dan `$env:TEMP` diarahkan ke `D:\Moreyarteaa\siliditahu-studio\`. Setelah render Remotion, wajib jalankan `lib/finalize_cfr_audit.py --short-title "<Judul Pendek>"` (final FFmpeg CFR pass `-bf 0 -r 30 -video_track_timescale 15360` + two-pass linear loudnorm `-14 LUFS`) hingga `out_of_order_pts = 0` dan `black_segments = 0`.
8. **Pemetaan Output Pendek & Auto-Hapus 2 Versi (`output_manager.py`):** Video final WAJIB dipublikasikan ke `output/<Judul Pendek>/<Judul Pendek> - Versi <N>.mp4` dengan retensi rolling `max_keep = 2` (saat Versi 3 sukses dirender, Versi 1 otomatis terhapus sehingga selalu tersisa maksimal 2 versi terakhir agar hemat memori dan mudah diunggah).

## Modul Library V2 (`lib/` — Sudah Teruji Live di Blender 5.3.0!)
- `lib/eevee53_lookdev.py` — Setup `BLENDER_EEVEE` + `AgX - Medium High Contrast` + `compositing_node_group` (`Fog Glow`), HDRI, PBR loader (`D:\Moreyarteaa\siliditahu-studio\assets\pbr\manifest.json`), bounded atmosphere, & shadow-budget guard.
- `lib/generate_cast_textures.py` — Generator PIL 1024px: **50 ekspresi wajah (10 emosi × 5 peran)** + 5 rompi + 3 papan kayu Western (`GOLD BANK`, `TELEGRAPH`, `BORDER POST`) + kertas telegram `"BANDIT ON EXPRESS! SWITCH TRACK -> STOP!"`.
- `lib/lit25d_rig.py` (v2) — Rig Lidi Ramping 2-Segmen (`radius=0.021–0.024m`) + **2-Bone Analytical IK** (`pose_arm_ik`, `pose_arm_world_ik`, `pose_leg_ik`, `pose_sprint_cycle`), `set_expression()`, `show_comic_fx()` (`sweat`, `excl`, `dizzy`), properti tangan (`with_gold_sack`, `with_telegram`, `with_handcuffs`, `with_cane`).
- `lib/locomotive_1880.py` (v2) — Lokomotif hitam-emas + tender + gerbong **berjendela terbuka transparan (tanpa Boolean!)**, interior kabin (tungku bara oranye, meteran tekanan uap, tuas rem darurat merah, Masinis), interior gerbong penumpang (bangku kulit + 4 penumpang 2.5D), `get_brake_handle_world()`, `get_caboose_rail_world()`, & semburan uap silinder `steam_hiss`.
- `lib/rail_treadmill.py` (v2) — Rel I-beam, kerikil 3D Geometry Nodes, **Zero-Wrap Linear High-Speed Treadmill (`420m`)**, **Percabangan Rel Wesel Y Nyata** (`build_railway_turnout`, `animate_turnout_throw`, `get_switch_handle_world`, `turnout_curve_pose`), & **Lorong Terowongan Gunung Gelap** (`build_dark_tunnel_treadmill`).
- `lib/props_1880.py` (v2) — Bank & koin emas (`with_vault=True/False`), `attach_western_signboard()`, `build_border_telegraph_receiver()` (kabel turun + mesin cetak pita telegram), `build_insulator_spark_flashes()`, `build_telegraph_office_desk()`, `build_water_tower_and_camp()`, `build_stone_mountain_tunnel()`, & `build_brake_sparks_cluster()`.
- `lib/shot_runner.py` — Batch runner multi-shot resumable (`-- verify <target>` membuat `storyboard_contact_sheet.jpg`; `-- render <target>` skip clip yang sudah ada & encode CFR MP4 via FFmpeg).
- `lib/foley_synth.py` — Generator Foley WAV 48kHz prosedural (`morse_clicks`, `switch_clank`, `steam_hiss`, `tunnel_echo_rumble`) tanpa aset eksternal berbayar.
- `lib/finalize_cfr_audit.py` — Mastering pasca-Remotion: CFR clean pass (`-bf 0`), linear two-pass loudnorm (`-14 LUFS`), `ffprobe`/`blackdetect` audit, contact sheet 12-frame otomatis, dan publikasi versi pendek lewat `output_manager.py`.
- `lib/output_manager.py` — Pemetaan output terstruktur `output/<Judul Pendek>/<Judul Pendek> - Versi <N>.mp4` dengan auto-hapus rolling maksimal 2 versi terbaru (`max_keep = 2`).
