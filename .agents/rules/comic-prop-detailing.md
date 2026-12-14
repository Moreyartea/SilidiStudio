---
trigger: always_on
description: Standar wajib detail visual komik untuk setiap objek, tekstur, motif, corak, garis border tinta, pembeda karakter, kelengkapan properti cerita, dan kepadatan set 3D.
---

# Aturan Detail Visual, Tekstur, Motif & Garis Komik Setiap Objek

Setiap produksi atau revisi visual video animasi (Blender Cinema / 2.5D / 3D) WAJIB memenuhi standar detail visual berikut sejak **Versi 1**:

1. **Dilarang Objek Polos Tanpa Tekstur/Motif/Label:**
   - Sebelum membangun set, lakukan **riset singkat referensi visual lokal/autentik** sesuai latar cerita (mis. warung Indonesia, kos, kantor, stasiun).
   - Setiap properti hero dan midground WAJIB memiliki tekstur, motif, corak, atau tulisan yang terbaca — **jangan** pakai balok/silinder satu warna polos:
     - Mangkok/piring → corak autentik (mis. *Cap Ayam Jago*: ayam merah-hitam, bunga peoni, daun hijau, list rim merah-biru).
     - Kaleng/kotak/kemasan → label tulisan jelas + detail khas (mis. kaleng kerupuk `"KERUPUK PUTIH"` + jendela kaca isi kerupuk, kotak tisu bertulisan `"TISU"`).
     - Gelas/botol/bumbu → motif/rusuk kaca & label nyata (mis. *Gelas Belimbing* bergaris rusuk + emblem klasik, botol `"KECAP MANIS"`, toples `"SAMBAL RAWIT"`).
     - Etalase/dinding/papan → spanduk/stiker kaca, jam dinding, poster, daftar menu, keramik dinding, dan kalender.

2. **Garis Border Tinta Komik di SELURUH Objek (3D & 2D):**
   - **Objek 3D:** Wajib menerapkan border tinta komik *inverted-hull* (`SOLIDIFY`, `offset=1.0`, `use_flip_normals=True`, `backface_cull=True`) memakai material **Unlit `ShaderNodeEmission`** warna tinta gelap (`#1c1220` / linear `(0.011, 0.007, 0.015)`) — **JANGAN** memakai `Principled BSDF` untuk border agar garis hitam tidak pudar/abu-abu terkena sorot lampu! Sertakan `vertex_group` variasi tekanan kuas deterministik (`ComicInkW`) dan ketebalan adaptif terhadap ukuran objek.
   - **Objek 2D (kertas, poster, spanduk, KTP, buku absen, kalender, jam):** Wajib memiliki garis tepi tinta komik (`#1c1220`) yang di-bake langsung di pinggir tekstur PNG.
   - **Arsitektur Ruangan:** Tambahkan garis tepi komik tipis (`ComicArchEdge_*`) pada sudut vertikal dinding dan pertemuan langit-langit agar ruangan menyatu sempurna dengan gaya komik 2.5D.

3. **Pembedaan Karakter yang Ekstrem & Instan (Anti Karakter Kembar):**
   - Setiap karakter yang tampil dalam 1 episode WAJIB dibedakan minimal di **3 aspek sekaligus**:
     1. **Siluet rambut eksternal** (keluar melewati oval kepala: jambul, poni jabrik acak, sanggul, potongan cepak) agar langsung beda dari tampak depan maupun belakang.
     2. **Warna kulit + aksesori/ciri wajah** (kacamata, kantung mata lelah, anting, guratan usia/rambut uban).
     3. **Outfit + properti khas peran** (jaket, handuk kecil di leher pelayan, batik/celemek, kaus bergaris).

4. **Kepadatan Set Masuk Akal & Kelengkapan Properti Cerita:**
   - **Audit Naskah Line-by-Line:** Setiap benda dan aksi yang disebut di naskah/dialog WAJIB dibuatkan objek 3D/2D-nya dan benar-benar diperankan di adegan terkait.
   - **Skala & Kepadatan Ruang Realistis:** Ruang publik maupun ruang interior WAJIB diisi furnitur, rak, dan properti penunjang pada kepadatan wajar sesuai fungsi ruangnya (bukan ruangan kosong dengan 1 objek tunggal), dengan tetap menjaga jalur kamera bebas halangan.

5. **Anti-Roblox, Realisme Fisik & Arah Perangkat 1 Sisi:**
   - Seluruh furnitur, rak, meja, dan elemen arsitektur WAJIB memakai *bevel* halus (`segments=2–3`) dan *smooth shading* — dilarang memakai balok/kubus tajam polos.
   - Rak penyimpanan, etalase, lemari pajang, dan kabinet latar WAJIB berongga multi-tingkat dan dipadati properti 3D bervariasi (*lathe/sculpted* dengan motif/label autentik sesuai latar cerita — misalnya kemasan ritel, buku, peralatan dapur, perlengkapan kantor, atau botol/kaleng beraneka siluet).
   - **Perangkat Berlayar 1 Sisi:** Monitor, terminal kasir, TV, laptop, maupun layar informasi hanya boleh menampilkan layar pada **sisi operator/penonton**; sisi belakang/publik WAJIB menampilkan cangkang belakang realistis (ventilasi, dudukan/engsel, kabel, atau label merek). Isi layar hanya diperlihatkan saat kamera mengambil sudut/POV dari sisi operator.

6. **Opasitas Pakaian 100% & Artikulasi Karakter Multi-Sendi:**
   - **Dilarang Pakaian Tembus Pandang:** Lapisan dasar tekstur pakaian karakter WAJIB diinisialisasi warna solid (`alpha=255`) — jangan pernah menimpa `paste()` memakai kanvas transparan `(0,0,0,0)`. Wajib jalankan *assertion* otomatis `alpha == 255` pada piksel interior torso/pakaian sebelum menyimpan tekstur.
   - **Artikulasi Penuh (Anti Kaku):** Karakter wajib menggerakkan sendi kepala (*pitch/roll/yaw*), kemiringan/recoil/ayunan torso, gestur lengan multi-fase Bezier (termasuk ayunan tangan alami saat berjalan), serta variasi ekspresi mulut & reaksi wajah yang sesuai emosi setiap beat.

7. **Kronologi Diegetik & Kontinuitas Visual:**
   - **Penunjuk Waktu Monoton:** Jam dinding, jam digital, layar perangkat, dan petunjuk waktu lainnya wajib maju secara konsisten lintas shot — dilarang melompat mundur tanpa alasan *flashback* eksplisit.
   - **Kausalitas Properti & Decal:** Jejak, noda, kerusakan, atau properti akibat peristiwa cerita DILARANG muncul di layar (termasuk di pantulan cermin/kaca) sebelum peristiwa pemicunya benar-benar terjadi.

8. **Panduan Teknis Lengkap:**
   - Ikuti resep teknis, formula UV, dan checklist detail di `.agents/skills/comic-prop-detailing/SKILL.md`.
