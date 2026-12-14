# Aturan World-Building 360°, Karakter 2.5D/3D, & Sinematografi (`lidi-3d` v4)

Dokumen ini menjadi standar baku produksi visual agar hasil render `lidi-3d` menyamai kualitas *Rick's Clips 3D* dan *Vox / Fern 3D Diorama* secara konsisten hingga level piksel.

---

## 1. Memilih Rig Karakter yang Tepat

| Karakteristik Gaya | Rig Pilihan | Alasan Teknis |
|---|---|---|
| **Gaya *Rick's Clips* (2D Cartoon di Dunia 360° 3D)** | **`Character25D.tsx`** | Digambar via HTML5 Canvas `768×1024` ke `CanvasTexture`: outline tinta tebal organik, torso kapsul membulat, lengan/kaki Bezier tanpa bola sendi robotik, pakaian berjahitan detail, pengisian warna emosi cair (*rising purple flush*), *billboard* Y-axis mulus, plus `customDepthMaterial` agar bayangan jatuh tepat mengikuti siluet karakter. |
| **Gaya Pure 3D / Diorama Miniatur** | **`Stickman3D.tsx`** | Geometri 3D penuh dengan *inverted-hull toon outline*, rig mata/alis/mulut 3D, topi/properti 3D, ideal bila kamera menembus ruang sempit *over-the-shoulder* dengan sudut vertikal ekstrem. |

---

## 2. Standar Dunia 360° (*360° World Integrity*)

1. **Bebas Area Kosong di Semua Sudut (`0°–360°`):**
   - Jangan pernah membangun set hanya di depan kamera (`-Z`) sementara belakang kamera (`+Z`) atau samping (`±X`) dibiarkan kosong.
   - Setiap set makro wajib memiliki:
     - **Sky Dome 360° (`SkyDome360`)** dengan `fog={false}` pada material langit, matahari, dan awan agar kabut tidak memucatkan langit.
     - **Cakrawala 360°:** cincin mesa/bukit/gedung/pepohonan di radius `55–90m` yang mengelilingi seluruh 360° sehingga saat kamera melakukan *orbit 360°* atau *whip pan*, selalu ada kedalaman atmosfer dan siluet latar.
     - **Geometri Tebing/Medan Organik:** gunakan *displaced vertex geometry* (`PlaneGeometry` / medan berbukit dengan `bumpMap`), bukan kubus polos rata.
2. **Material PBR + `bumpMap` pada Permukaan Dekat Kamera:**
   - Ballast rel kereta wajib memakai tekstur batu kerikil multi-warna + `bumpMap` (`getPebbleBallastTextures`).
   - Bantalan kayu, dinding batu, aspal, dan ubin wajib memiliki tekstur serat/sambungan + variasi roughness.
3. **Aset Hero Blender 5.3 (`.glb`) via MCP (`localhost:9876`) / `blender-export.ps1`:**
   - Bangun struktur kompleks di Blender 5.3 (lokomotif dengan jeruji cowcatcher, portal terowongan batu, jembatan rangka lengkung baja, gedung stasiun, interior gerbong), lalu muat via `<GlbAssetLoader anchorBottom normalizeHeight />`.

---

## 3. Efek Volumetrik, Partikel Lembut, & Post-Processing

1. **Asap & Ledakan Alpha Lembut (`SoftSmokePlume3D`):**
   - **Dilarang** memakai bola poligonal buram keras untuk asap kereta atau ledakan. Gunakan `InstancedMesh` sprite *billboard* dengan tekstur gradien radial halus (`getSoftPuffTexture`, `depthWrite={false}`) dan kurva skala/opasitas deterministik dari `frame`.
2. **Optical Radial Speed Blur & Bloom (`PostEffects3D.tsx`):**
   - Gunakan `<EffectComposer multisampling={0}>` (stabil di headless ANGLE Windows) dengan `<Bloom mipmapBlur />` untuk matahari, lampu lokomotif, rel membara, dan api.
   - Saat kamera melesat cepat (`fly-through` / *whip orbit*), aktifkan `radialBlurStrength` pada `RadialBlurEffect` GLSL (bukan Gaussian blur datar) agar tercipta efek garis kecepatan optik dari pusat layar.

---

## 4. Penyutradaraan Berkelanjutan (`Continuous3DWorld`) & Kebersihan Viewport

1. **Satu `<ThreeCanvas>` Sepanjang Episode (`engine_mode: "continuous_3d"`):**
   - Menghemat memori WebGL, mengeliminasi reload `.glb` antar-scene, dan memungkinkan kamera terbang mulus antar babak atau *cross-dissolve* tanpa jeda.
2. **Storytelling Diegetik (Zero Clutter):**
   - Sampaikan informasi waktu, suhu, berita, dan aturan lewat objek 3D nyata di adegan (kalender 1880, termometer, koran, jangka sorong, spanduk) — jangan tempelkan badge UI/kartu 2D di sudut atas bila memakai gaya sinematik penuh.
3. **Caption `clean_outline` (Pixel-Locked 4/4 Empirical `style-library/RULE.md`):**
   - Tampilkan 1–2 kata *sentence-case* (`Montserrat 900`, `fontSize: 66` @ 1080p → cap-height `~52px`) berwarna putih dengan stroke hitam **`8px`** (`paintOrder: stroke fill`, pop scale `<= 1.08`) di **`bottom: 27.7%`** (`Y_center ≈ 70.5%`) tanpa kotak background gelap, sinkron `±1 frame` terhadap VO, dan `meta.scene_pad_sec: 0.0` agar ritme narasi padat (*zero dead air `<= 380ms`*).
4. **Guard `RadialBlurEffect` & Transisi `short_dissolve`:**
   - Gunakan `ShotDirector3D.tsx` + `short_dissolve` `5–9f` (`8–9f` wajib di transisi *"You see..."*) sebagai transisi utama. `RadialBlurEffect` **dilarang** di pan/truck/orbit dan hanya aktif pada `shotPreset === "fpv_hyper_flythrough"` (`<= 24f`).

---

## 5. Aturan Produksi Dunia Penuh `300m×300m` & Blender 5.3 MCP (v5)

Aturan teknis wajib hasil verifikasi produksi penuh (`FullWorldTourStage`):

1. **Medan Geologi Tertutup Tanpa Jahitan (`TerrainHeightfield360`):**
   - Untuk dunia terbuka berskala tur multi-zona, gunakan **Dual-LOD heightfield** (`sampleTerrainHeight(x, z)`) yang menerapkan offset `centerZ` langsung di generator vertex sebelum sampling tinggi—**jangan** memindahkan `<mesh position={[0,0,z]}>` secara terpisah bila *inner* dan *outer skirt* berbagi koordinat jurang.
   - Turunkan elevasi *outer skirt* (`-4.5m`) di seluruh footprint *inner high-res mesh* agar tidak terjadi saling-potong poligon (*poke-through*) pada dinding jurang.
   - Pastikan radius `SkyDome360` (`>= 260m`) dan `fogFar` (`~235m`) melampaui pojok terjauh *outer terrain* (`420×420m`) agar horizon gunung tidak pernah tembus keluar *dome* langit.
   - Saring penempatan batu/flora `InstancedMesh` dengan toleransi kemiringan (`slopeCheck < 0.30`) supaya tidak ada objek melayang di tebing vertikal, serta rapatkan pangkal lengan kaktus *saguaro* menyatu ke batang.

2. **Standar Pemodelan & Ekspor Blender 5.3 MCP (`localhost:9876`):**
   - **DILARANG** memanggil `bpy.ops.wm.read_factory_settings()` di dalam skrip MCP karena akan mereset add-on MCP; selalu gunakan `bpy.ops.wm.read_homefile(use_empty=True)`.
   - Bangun seluruh geometri bersih lewat modul `bmesh` (menghindari ketergantungan `bpy.context.active_object` di konteks timer background) dan ekspor `.glb` lewat `with bpy.context.temp_override(window=win, screen=screen, area=view3d, region=region, active_object=anchor): bpy.ops.export_scene.gltf(...)`.
   - **Konvensi Sumbu & Busur:** Blender `+Z_up / -Y_front / +X_east` berubah menjadi Three.js `+Y_up / +Z_front / +X_east`. Untuk panel atap atau rusuk lengkung (*station skylight / stone arch*), hitung rotasi tangen `pitch = -math.atan2(z1 - z0, x1 - x0)` langsung dari segmen busur agar rapat sempurna.
   - **Aset Presisi & Terowongan Tembus:** Bangun lantai model tepat di `Z=0` dan muat di Three.js dengan **`anchorBottom={false}`** jika objek tidak simetris (stasiun ber-peron ganda, terowongan tembus, menara air bersaluran sisi) supaya sumbu `X=0` rel tidak tergeser oleh *bounding-box centering*. Pada terowongan tembus, pastikan envelope lorong (`|x| < 2.25m, z < 4.55m`) dijaga bersih dari displaced batu gunung.

3. **Pencahayaan Adaptif & Stabilitas Shader ANGLE:**
   - Saat kamera memasuki lorong terowongan atau interior gelap, modulasi `fog.color`, `fogNear/fogFar`, dan intensitas `hemisphereLight` secara halus berbasis koordinat kamera deterministik.
   - **Batas Aman `pointLight`:** Batasi jumlah `<pointLight>` aktif maksimal **`<= 2` buah** secara bersamaan di dalam scene yang memakai `EffectComposer` + shadow map + bump map (mis. dengan menggeser 2 *pointLight* lentera secara dinamis mengikuti posisi kamera di lorong) agar compiler D3D11/ANGLE Windows tidak mengalami kelebihan seragam shader (*uniform overflow*).
