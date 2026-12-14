---
trigger: always_on
description: Aturan wajib revisi bedah selektif (surgical patch) untuk produksi video agar koreksi hanya membangun & merender ulang layer/shot yang benar-benar terdampak tanpa build ulang dari awal.
---

# Aturan Revisi Bedah Selektif (Surgical Video Revision)

Saat user meminta koreksi, perbaikan, atau penambahan detail pada episode video yang sudah pernah dirender/dibangun, **DILARANG membangun ulang atau merender ulang seluruh episode dari nol** kecuali perubahan benar-benar memengaruhi seluruh shot.

1. **Audit Dampak Perubahan Terlebih Dahulu (Dependency Matrix):**
   Sebelum menghapus file atau menjalankan render, petakan dulu layer yang terdampak:
   - **Audio / Intonasi 1–2 baris dialog saja:** Re-synthesize **hanya** baris WAV terkait, update `shot_timing_manifest.json` & `cue_sync_map.json`, lalu jalankan ulang mixer + Remotion/FFmpeg muxing. **Jangan render ulang Blender** kecuali durasi shot berubah drastis atau lip-sync shot terkait perlu diperbarui (dan jika perlu, render ulang **hanya** shot yang memuat dialog tersebut).
   - **Subtitle / Watermark / Title Card / Color Grade / Vignette:** Edit manifest/props Remotion saja, lalu langsung jalankan komposit Remotion + mastering FFmpeg. **0 frame Blender dirender ulang.**
   - **Properti, kamera, atau gestur di 1–3 shot tertentu (mis. `w04_a` tas Raka, `w03_d` es batu, `w02_d` sudut kamera):**
     - Rebuild `.blend` **hanya** untuk set yang terdampak (Set A saja atau Set B saja).
     - Hapus & render ulang **HANYA** `clips/<shot_id>.mp4` dan `frames/<shot_id>/` milik shot terdampak memakai `render_runner.py -- --render <shot1>,<shot2>` (atau hapus selektif clip terdampak saja). **Pertahankan semua `clips/*.mp4` lainnya.**
   - **Perubahan 1 karakter saja (mis. wajah/outfit Raka saja):** Re-generate tekstur karakter tersebut saja, rebuild set yang menampilkan karakter itu, dan render ulang **hanya** shot di mana karakter tersebut muncul di layar.
   - **Perubahan global (gaya rig / border seluruh set / banyak karakter):** Tetap pertahankan `audio_out/`, `foley_natural/`, `shot_timing_manifest.json`, dan shot statis yang tidak berubah (mis. end-card `w05_d.mp4`).

2. **Larangan Keras Wipe Total Tanpa Alasan:**
   - **DILARANG** menjalankan `Remove-Item clips -Recurse -Force` atau menghapus `audio_out/` saat revisi hanya menyentuh sebagian shot atau layer.
   - Selalu gunakan daftar eksplisit shot terdampak (contoh: `--render w01_a,w03_d,w04_a`) dan biarkan `clips/*.mp4` yang tidak terdampak langsung dipakai kembali oleh Remotion.

3. **Wajib Uji Visual *Probe* Cepat (2–6 Frame) Sebelum Render HD:**
   - Sebelum merender HD (`1080×1920`) shot yang direvisi, render *probe* cepat `2–6` frame pada momen kritis di resolusi preview (`540×960`, 8–10 sample, ±10–25 detik) dan **WAJIB inspeksi langsung lewat `read_file`**.
   - Jika masih ada celah/clipping/salah posisi, perbaiki & *re-probe* sampai 100% bersih — baru jalankan render HD selektif dan komposit Remotion.

4. **Panduan Eksekusi Lengkap:**
   - Ikuti runbook rinci di `.agents/skills/surgical-video-revision/SKILL.md` untuk pola perintah selektif (Blender, Audio, dan Remotion).
