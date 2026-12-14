---
name: comic-prop-detailing
description: >-
  Panduan dan resep teknis untuk memperkaya detail visual setiap objek 3D & 2D dalam pipeline
  animasi gaya komik (Rick's Clips x Marvel Ink): riset referensi autentik, tekstur bermotif &
  berlabel, warna terkurasi, garis border tinta komik unlit di semua elemen 3D/2D/arsitektur,
  pembedaan siluet karakter, dan audit kelengkapan properti cerita.
---

# Comic Prop Detailing & Surface Craft Skill

Gunakan skill ini saat merancang set, membuat tekstur properti, atau memoles visual episode agar setiap frame terlihat **kaya, hidup, autentik, dan kohesif seperti panel komik kelas studio** (bukan primitif 3D polos).

## 1. Fase Riset Referensi Lokal (Wajib Sebelum Modeling/Texturing)
Sebelum menulis skrip generator tekstur atau set:
1. **Audit Naskah 100% (`shot_timing_manifest.json`):** Buat tabel setiap kata benda & aksi yang disebut narator/dialog (contoh: *"menyambar tasnya"* → `Prop_Raka_Backpack` + animasi mengambil tas; *"membeli es batu"* → `Prop_IceBag`; *"melilit sendok kayu"* → `Pot_3D_LadleHandle`; *"soto bungkus"* → plastik bungkus + karet gelang merah).
2. **Riset 5–8 Detail Khas Latar Nyata:** Cari detail budaya/visual lokal yang langsung membangkitkan rasa nyata (contoh latar Warung Soto Indonesia: *Mangkok Cap Ayam Jago*, *Kaleng Kerupuk Seng* bertulisan + jendela kaca, *Gelas Belimbing* bergaris rusuk, botol *Kecap Manis* & *Sambal Rawit* berlabel, *Etalase Kaca* berstiker menu, *Tabung Gas LPG 3 kg hijau*, rak bumbu & centong gantung, jam dinding, poster jadul, kursi plastik merah/biru + bangku kayu panjang).

## 2. Standar Tekstur, Motif, Corak & Warna (Anti Primitif Polos)
Setiap objek yang masuk kamera wajib punya detail permukaan yang terbaca:
- **Mangkok / Wadah Keramik (`create_ceramic_bowl`):**
  - Gunakan wrap silindris **tegak**: `v = max(0.0, min(1.0, co.z / height))` (**JANGAN** dibalik `1.0 - ...` agar motif seperti Ayam Jago tidak terbalik!).
  - Gambar 4 pengulangan motif jelas di keliling mangkok + list rim warna tegas + garis tinta `#1c1220`.
- **Botol, Toples & Gelas (`create_cylinder(..., cyl_uv=True)`):**
  - Wajib aktifkan `cyl_uv=True` untuk setiap botol kecap, toples sambal, dan gelas bermotif agar label tulisan (`KECAP MANIS`, `SAMBAL RAWIT`) dan rusuk kaca (`Gelas Belimbing`) terbungkus rapi 360°.
- **Kaleng / Kotak Persegi (`Kaleng Kerupuk`, `Kotak Tisu`, `Etalase`):**
  - Tempelkan `create_uv_quad` label/jendela tegak (`2mm` di luar sisi `-Y`, `+Y`, `+X` menghadap kamera) agar tipografi (`KERUPUK PUTIH ASLI`, `Rp 2.000`, `SOTO DAGING BU MIRAH`) 100% tegak, tajam, dan tidak terdistorsi UV box.
- **Palet Warna Terkurasi:**
  - Kontraskan zona pencahayaan & warna set (mis. ruang makan hangat ochre/amber vs dapur lembap moss-teal vs luar jalan hujan biru malam) agar karakter selalu *pop* terhadap latar.

## 3. Resep Wajib Garis Border Komik Universal (`#1c1220`)
### A. Border 3D (`apply_world_comic_borders`)
- **Material WAJIB Unlit Emission** (anti pudar terkena cahaya lampu):
  - `ShaderNodeEmission`, Color = `(0.011, 0.007, 0.015, 1.0)` (`#1c1220`), Strength = `1.0`, `mat.use_backface_culling = True`.
- **Modifier `SOLIDIFY` Inverted-Hull:**
  - `offset = 1.0`, `use_flip_normals = True`, `material_offset = ink_slot`, `vertex_group = "ComicInkW"`, `thickness_vertex_group = 0.42`.
  - **Ketebalan adaptif proporsional diagonal objek (`diag`):**
    - Properti kecil meja (mangkok, botol bumbu, gorengan, gelas, tulang): `2.6 – 4.8 mm`.
    - Furnitur, meja, bangku, tirai berlipat: `5.5 – 8.0 mm`.
    - Properti hero besar (panci terlarang, kompor, tas ransel, tabung gas): `5.5 – 11.0 mm`.
  - **Daftar Pengecualian Minimal:** Hanya lewati efek transparan/partikel/bidang masif datar (`Rain`, `Steam`, `Fly`, `Broth`, `Glass`, `Flame`, `Hair`, `Beef`, `Scallion`, `Garnish`, `Tile_`, `Floor_`, `Ceiling_`, `Wall_`, `Bulb`, `ComicArchEdge`, `Label`, `SignFront`). **Jangan** kecualikan tirai (`Curtain_`), kain kafan (`Shroud`), tulang (`Bone`), tas, atau KTP 3D!

### B. Border 2D (Baked pada Tekstur PNG)
- Semua tekstur datar (`note_*`, `logbook_*`, `ktp_*`, `menu_board`, `calendar`, `banner_*`, `poster_*`) WAJIB diberi bingkai tinta `#1c1220` (`width = 12–18 px`) langsung pada PNG-nya.

### C. Border Sudut Arsitektur (`ComicArchEdge_*`)
- Tambahkan strip kotak unlit tipis (`2.4–2.8 cm`) berwarna tinta `#1c1220` di setiap sudut vertikal dinding ruangan dan garis pertemuan dinding–plafon sehingga dinding ruangan ikut berbingkai komik tanpa membuat `SOLIDIFY` raksasa pada tembok.

## 4. Standar Pembedaan Karakter, Opasitas Pakaian & Artikulasi Alami
- **Anti Karakter Kembar:** Sebelum render, buat contact sheet perbandingan seluruh karakter sejajar dan pastikan **masing-masing berbeda** pada:
  1. **Siluet rambut luar** (digambar **SETELAH** outline kepala agar jambul/poni/rambut jabrik/sanggul menyatu mulus tanpa garis potongan di dahi, baik tampak depan maupun belakang).
  2. **Warna kulit + ciri wajah** (kacamata, kantung mata permanen, anting, uban, guratan usia).
  3. **Baju + atribut khas** (jaket, handuk leher, batik/celemek, rompi kerja, kaus garis).
- **Guard Opasitas Pakaian (`alpha=255` Wajib):** Saat melukis lapisan detail baju di PIL/Pillow sebelum `t.paste(sl, (0, 0), mask)`, inisialisasi kanvas `sl` dengan warna dasar baju solid `(R, G, B, 255)` — **JANGAN** `(0, 0, 0, 0)` agar pakaian tidak menjadi tembus pandang! Wajib jalankan `assert np.array(t)[cy, cx, 3] == 255` pada beberapa titik interior torso sebelum menyimpan PNG.
- **Lengan & Kaki Komik Halus:** Gunakan kurva NURBS `Order-3` menerus (bagian lekukan siku ~`1.44–1.46×` lebih tebal, ujung tangan membulat tinta gelap senada lengan, dan pangkal bahu/pinggul terselip rapi di antara kartu torso depan & belakang agar 0 celah melayang).
- **Artikulasi Multi-Sendi Penuh (Anti Pose Kaku):** Setiap shot wajib menganimasikan seluruh sendi karakter secara halus (*auto-clamped Bezier*): rotasi kepala (*pitch/roll/yaw* untuk menoleh, menunduk, tersentak), kemiringan & goyangan torso (*lean/recoil/walk-sway*), gestur lengan multi-fase (termasuk ayunan tangan berlawanan fase saat berjalan), serta pergantian ekspresi mulut/wajah pada setiap beat emosional.

## 5. Anti-Roblox, Realisme Fisik & Perangkat Berlayar 1 Sisi
- **Bevel Halus & Rak Berongga 3D:** Seluruh furnitur, meja, lemari, dan kusen wajib diberi *bevel* (`segments=2–3`) dan *smooth shading*. Rak ritel, lemari buku, etalase, dan kabinet latar wajib dibangun **berongga multi-tingkat** lalu dipadati ratusan instansi properti 3D bervariasi (*lathe* botol/kaleng, *pouch* gembung, dus/kotak ber-*bevel*) dengan border komik di-bake langsung pada mesh template bersama agar hemat memori.
- **Perangkat Berlayar 1 Sisi:** Monitor komputer, terminal POS, TV, maupun papan layar hanya menampilkan layar pada **sisi operator/penonton**. Sisi belakang wajib berupa cangkang plastik/logam *matte* realistis (ventilasi, dudukan/engsel, kabel). Isi layar hanya tampil ketika kamera mengambil POV dari sisi operator.
- **Kronologi Diegetik Ketat:** Penunjuk waktu (jam dinding, layar, ponsel) wajib maju monoton lintas shot, dan properti/decal akibat kejadian cerita (jejak kaki, tumpahan, retakan) dilarang muncul sebelum peristiwa pemicunya terjadi.

## 6. Checklist Kepadatan Set & Sightline QA
- Ruang publik/komersial/interior: isi furnitur dan properti latar pada kepadatan yang masuk akal sesuai fungsi ruang, disusun dengan jalur gerak alami dan **bebas menghalangi kamera maupun wajah karakter** (uji seluruh shot di *storyboard contact sheet* lewat `read_file` sebelum render HD).
- Pastikan sudut belakang & dinding yang masuk frame kamera tidak kosong (isi rak, papan informasi, poster, kabel/lampu, plint lantai, *wainscoting*, serta detail plafon).
