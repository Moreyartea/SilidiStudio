---
trigger: always_on
description: Standar wajib universal untuk tata suara sinematik 3-tier (anti SFX miskin/sintetis), dinamika mikro dunia hidup, koreografi kamera pull-back, dan transisi bermotivasi pada seluruh produksi video.
---

# Aturan Tata Suara Sinematik, Dinamika Mikro & Koreografi Kamera

Setiap produksi atau revisi video animasi WAJIB menerapkan standar sinematik berikut sejak **Versi 1**:

1. **Anti Efek Suara Miskin — Wajib Arsitektur Tata Suara 3-Tier:**
   - **DILARANG** memakai *white noise* atau gelombang *sine* mentah sebagai pengganti suara organik (napas manusia, langkah kaki, bukaan pintu, kendaraan, cuaca, atau gesekan material).
   - **Tier 1 — Vocal Foley Manusia (via TTS Karakter):** Rekam suara fisiologis manusia (napas terengah-engah, tersentak/*gasp*, menelan ludah, helaan napas, batuk, bisikan) menggunakan suara TTS dengan arahan akting + *room reverb* halus.
   - **Tier 2 — Rekaman Lapangan CC0 Nyata (`assets/sfx_cc0/`):** Gunakan rekaman lapangan CC0 / Public Domain asli (Wikimedia Commons API, Internet Archive API, atau Freesound CC0 API) yang distandarkan ke `48 kHz WAV` untuk cuaca, kehidupan luar ruang (kendaraan lewat dengan *panning* Doppler, angin, petir/alam), serta foley mekanik/material (engsel & karet pintu, langkah kaki sesuai material lantai, kain, cairan).
   - **Tier 3 — Sintesis Prosedural Khusus Elektronik:** Sintesis DSP (NumPy/FFmpeg) hanya boleh dipakai untuk bunyi elektronik/digital murni (bunyi *beep*, bel elektrik, getar ponsel, alarm, atau *sub-bass drone*).
   - **Minimal 4 Layer Audio per Adegan:** Padukan *(1) Ambience Ruang & Cuaca*, *(2) Kehidupan Latar Periodik* (suara luar ruang yang datang sesekali agar dunia terasa hidup), *(3) Fisiologis & Gerak Karakter*, dan *(4) Micro-Foley Aksi Presisi* — kecuali momen *dead silence* dramatis yang disengaja.

2. **Detail Kecil Dunia Wajib Dinamis (Anti Frame Kaku/Statis):**
   - **Cuaca & Partikel Jatuh:** Hujan, salju, abu, atau partikel jatuh WAJIB bergerak kontinyu setiap frame dengan kecepatan fisik wajar pada minimal 2–3 lapis kedalaman (*seamless vertical tiling* + arah angin + interaksi permukaan/kaca) — bukan partikel diam atau melompat jarang.
   - **Indikator Waktu & Perangkat Hidup:** Titik dua tengah (`:`) pada jam digital WAJIB berdetak **`1 Hz`** (0,5 detik nyala / 0,5 detik mati; 15 frame ON / 15 frame OFF pada 30fps, interpolasi `CONSTANT`). LED status perangkat (CCTV, sensor, panel) wajib memiliki denyut/kedipan alami.
   - **Kehidupan Sekunder Latar:** Tambahkan minimal 2 gerak mikro kontekstual sesuai latar (mis. sapuan sorot lampu kendaraan luar di jendela sinkron dengan suara kendaraan lewat, ayunan halus papan gantung/tirai, pergerakan uap/embun, atau kedipan lampu saat tensi meningkat).

3. **Koreografi Kamera *3-Beat Spatial Pull-Back* & Transisi Bermotivasi:**
   - **Mundur Dulu Sebelum Menuju Target Baru (*Pull-Back → Sweep → Push-In*):** Saat kamera dalam 1 *long-take* berpindah dari subjek dekat ke subjek lain yang berjauhan, kamera **WAJIB mundur (*pull-back*) sejenak** untuk memberi ruang napas, menghindari halangan *foreground*, dan memperlihatkan geografi ruang, baru bergerak menyapu (*arc/pedestal* kurva Bezier S) lalu mendekat & mengunci target baru.
   - **Transisi Sesuai Konteks Emosi & Waktu:** Hindari *hard cut* monoton tanpa motivasi di seluruh sambungan shot. Pilih transisi sesuai fungsinya:
     - **J-Cut / L-Cut Audio (`0,4–1,0s`):** Menjaga aliran ritme antar adegan berkesinambungan.
     - **Soft Dip-to-Black (`0,25–0,40s`):** Menandakan lompatan waktu atau perpindahan lokasi.
     - **Diegetic Flicker / Blackout / Whip Cut:** Meningkatkan ketegangan, kejutan, atau perubahan perspektif cepat.
     - **Match Cut:** Menghubungkan dua shot lewat kesamaan bentuk, arah gerak, atau tema.
     - **Hard Smash-Cut + Vakum Audio (`40ms`):** Puncak kejutan klimaks atau penutup dramatis.

4. **Panduan Teknis Lengkap:**
   - Ikuti runbook, skrip fetcher CC0, dan resep Blender/Remotion di `.agents/skills/cinematic-sound-and-motion/SKILL.md`.
