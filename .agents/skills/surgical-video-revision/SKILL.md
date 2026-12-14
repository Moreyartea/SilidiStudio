---
name: surgical-video-revision
description: >-
  Runbook dan SOP revisi bedah selektif (incremental / surgical patching) untuk pipeline video
  Blender Cinema + Remotion. Gunakan saat user meminta perbaikan sebagian pada video yang sudah
  ada (perbaiki 1 karakter, tambah 1 properti cerita, koreksi 1 intonasi suara, perbaiki 1-3 shot,
  revisi subtitle/border/kamera) tanpa membangun ulang atau merender ulang semuanya dari awal.
---

# Surgical Video Revision (Incremental Patching Skill)

Skill ini memastikan setiap iterasi revisi video selesai **3×–15× lebih cepat** dengan cara membedah dan membangun ulang **hanya** artefak yang benar-benar terdampak, sambil mempertahankan aset yang sudah valid (*audio master*, *foley*, *timing*, dan *clips MP4* yang tidak berubah).

## 1. Matriks Dampak (Pilih Jalur Tercepat!)

| Jenis Revisi User | File yang Diedit | Yang WAJIB Dibangun Ulang | Yang DILARANG Dihapus / Diulang |
|---|---|---|---|
| **A. Subtitle, Title Card, Watermark, Safe Zone** | `build_remotion_manifest.py` / `props_*.json` | Hanya Remotion composite + FFmpeg watermark/mux | Semua `clips/*.mp4`, `sets/*.blend`, `audio_out/` |
| **B. Intonasi / Suara 1–2 Baris Dialog** | Skrip patch 1 baris TTS (mis. `fix_bumirah_bm01.py`) | Hanya WAV baris terkait + `master_final_48k.wav` + Remotion mux *(+ render ulang HANYA 1 shot dialog tersebut jika lip-sync/durasi berubah)* | Semua baris TTS lain, foley, dan 17 shot `clips/*.mp4` lainnya |
| **C. Kamera / Animasi / Aksi 1–3 Shot** | `shots_all.py` (+ `cast_rig.py` jika pose khusus) | **Hanya** `clips/<shot>.mp4` terdampak + Remotion composite | `audio_out/`, set `.blend` (jika tidak tambah objek baru), & semua `clips/*.mp4` lain |
| **D. Tambah Properti Cerita di 1 Set** (mis. tas Raka di `w04_a`, es batu di `w03_d`) | `build_*_set.py` + `shots_all.py` | Hanya 1 set `.blend` terdampak + **hanya** shot yang menampilkan properti itu + Remotion composite | Set `.blend` lain, `audio_out/`, & semua shot yang tidak melihat properti itu |
| **E. Koreksi 1 Karakter Saja** (mis. hanya wajah/outfit Raka) | `generate_faces_v3.py` (hanya fungsi karakter terkait) | Tekstur karakter itu + set yang memuat karakter itu + **hanya** shot kemunculan karakter itu + Remotion composite | Karakter lain, `audio_out/`, & shot tanpa karakter tersebut |
| **F. Koreksi Tekstur Prop Spesifik** (mis. mangkok, kaleng kerupuk, gelas) | Skrip tekstur prop (mis. `upgrade_warung_props_*.py`) | Hanya tekstur prop tersebut + set terkait + shot yang menampakkan prop itu + Remotion composite | `audio_out/`, foley, & shot yang tidak menampilkan prop itu (mis. `w05_d`, `w04_a` gembok, dll.) |

## 2. Prosedur Eksekusi 4 Langkah (Wajib Urut)

### Langkah 1 — Petakan Daftar Shot Terdampak (`TARGET_SHOTS`)
Sebelum menyentuh render, tuliskan secara eksplisit daftar `TARGET_SHOTS` (misalnya `w01_a,w03_d,w04_a`).
- Cek apakah `audio_out/master_final_48k.wav` dan `shot_timing_manifest.json` berubah. Jika **tidak berubah**, jangan panggil ulang pipeline TTS/foley.
- Cek apakah perubahan hanya ada di `Set A` (`set_warung_soto.blend`) atau `Set B` (`set_kamar_kos_dimas.blend`). Rebuild hanya `.blend` yang terdampak.

### Langkah 2 — Uji Visual *Probe* Cepat (2–6 Frame, 10–25 Detik)
**WAJIB** render *probe* `540×960` (8–10 sample) pada frame tepat di momen masalah sebelum menyalakan render HD:
```powershell
$env:TEMP='D:\Moreyarteaa\siliditahu-studio\.tmp'
$env:TMP=$env:TEMP; $env:TMPDIR=$env:TEMP
# Render 2-6 frame spesifik ke lookdev/_probe_patch/ lalu gabung hstack/vstack via ffmpeg
# WAJIB inspeksi lookdev/probe_patch.jpg menggunakan tool read_file!
```
- Jika masih ada cacat visual (clipping, terhalang meja/kaleng, pose kaku, UV terbalik), perbaiki & ulangi *probe* sampai **100% bersih**.

### Langkah 3 — Render HD Selektif HANYA untuk `TARGET_SHOTS`
Hapus **hanya** clip dan folder frame milik `TARGET_SHOTS`, lalu jalankan `render_runner.py` dengan target eksplisit:
```powershell
$targets = @('w03_d', 'w04_a')
foreach ($s in $targets) {
    Remove-Item "clips\$s.mp4" -Force -ErrorAction SilentlyContinue
    Remove-Item "frames\$s" -Recurse -Force -ErrorAction SilentlyContinue
}
$targetCsv = $targets -join ','
& 'D:\Blender 5.3\blender.exe' -b --python-exit-code 1 --python render_runner.py -- --render $targetCsv
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
python verify_gates.py w5
```
> **Catatan:** Karena `render_runner.py` otomatis melewati `clips/*.mp4` yang sudah ada, perintah di atas hanya merender frame milik `$targets` sambil menjaga seluruh clip lain tetap utuh!

### Langkah 4 — Komposit Remotion + Audit Final + Publikasi Versi Baru
Setelah `GATE_W5 PASS`:
1. Jalankan `python build_remotion_manifest.py` (otomatis menyalin `clips/*.mp4` terbaru + memakai ulang clip lama yang utuh, render Remotion `StickmanVideoPortrait`, overlay watermark, mux 48kHz loudnorm, dan publikasi versi baru via `output_manager.py` dengan `max_keep = 2`).
2. Jalankan `python verify_gates.py w6 w7 w8`.
3. **WAJIB** inspeksi `final_audit_v1/final_episode_contact_sheet_1080p.jpg` via `read_file` untuk memastikan shot yang direvisi tampil mulus di video final.

## 3. Anti-Pattern yang Harus Dihindari
- **JANGAN** hapus seluruh folder `clips\` atau `frames\` saat hanya 1–5 shot yang berubah.
- **JANGAN** jalankan ulang generator TTS penuh (`audio_pipeline.py`) jika hanya 1 dialog yang intonasinya dikoreksi — buat patch 1 baris + re-mix.
- **JANGAN** langsung render HD tanpa *probe* `read_file` terlebih dahulu.
- **JANGAN** menimpa file final secara manual tanpa melalui `output_manager.py` (aturan `video-output-mapping.md` tetap berlaku penuh).
