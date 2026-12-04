---
trigger: always_on
description: Pemetaan folder output video final, penamaan pendek berbasis versi, dan aturan auto-hapus retensi 2 versi terakhir.
---

# Aturan Pemetaan & Retensi Output Video Final

1. **Lokasi Folder Terstruktur (Mudah Dicari di Root Workspace):**
   - Seluruh video final siap unggah WAJIB disimpan di root workspace:
     `output/<Judul Pendek>/<Judul Pendek> - Versi <N>.mp4`
   - Contoh:
     - `output/Pencurian Emas/Pencurian Emas - Versi 1.mp4`
     - `output/Pencurian Emas/Pencurian Emas - Versi 2.mp4`
   - Jangan biarkan video final tersembunyi di dalam `.agents/skills/.../output/final/` dengan slug atau timestamp panjang.
2. **Penamaan Pendek & Bersih:**
   - Gunakan nama judul pendek 2–4 kata tanpa timestamp, tanpa slug bertanda hubung panjang, dan tanpa embel-embel teknis (`_9x16_1080p`, `_blender-cinema`, dll.).
   - Jika satu judul merender 2 rasio sekaligus (`both`: 16:9 & 9:16), pisahkan dengan suffix singkat `(16x9)` dan `(9x16)` sebelum `- Versi <N>.mp4`.
   - Video preview/draft disimpan terpisah di `output/_preview/<Judul Pendek>/` agar folder upload utama tetap bersih.
3. **Retensi Otomatis Maksimal 2 Versi Terakhir (`max_keep = 2`):**
   - Penomoran versi selalu naik secara berurutan (`Versi 1` → `Versi 2` → `Versi 3` → `Versi 4`, dst.).
   - **Saat Versi 3 selesai dirender dan lolos verifikasi valid (`>= 100 KB`), Versi 1 WAJIB otomatis terhapus** (menyisakan `Versi 2` dan `Versi 3`). Saat `Versi 4` selesai, `Versi 2` otomatis terhapus (menyisakan `Versi 3` dan `Versi 4`), dan seterusnya.
   - File pendamping milik versi yang dihapus (`_meta.json`, `_thumb.*`, `_watch_grid.jpg`) ikut dihapus otomatis.
   - **Safety Guard:** Penghapusan versi lama HANYA boleh dijalankan **setelah** file versi terbaru selesai dirender dan dipastikan valid (tidak korup / tidak 0 byte).
4. **Modul Resmi yang Wajib Dipakai:**
   - Pipeline Blender Cinema (Python): `.agents/skills/blender-cinema/lib/output_manager.py` (otomatis dipanggil oleh `finalize_cfr_audit.py --short-title "<Judul Pendek>"`).
   - Pipeline Remotion (`stickman-video` / `lidi-3d`, TypeScript): `src/pipeline/output-manager.ts` (otomatis dipanggil oleh `render-cli.ts`, `loudnorm.ts`, dan `qa.ts`).
