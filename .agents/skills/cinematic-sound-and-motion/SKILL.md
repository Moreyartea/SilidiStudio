---
name: cinematic-sound-and-motion
description: >-
  Universal studio runbook for cinema-grade 3-tier sound design (TTS human vocal foley + real CC0
  field-recording SFX via Wikimedia Commons/Internet Archive/Freesound + electronic-only DSP),
  living world micro-dynamics in Blender 5.3 (continuous multi-layer falling rain/precipitation,
  1Hz blinking digital clocks, blinking LEDs, exterior light sweeps), 3-beat pull-back camera
  choreography, and context-motivated shot transitions in Remotion/FFmpeg. Use whenever designing
  audio, weather/living set details, long-take camera movement, or shot transitions for any episode.
---

# Cinematic Sound Design, Living World Micro-Dynamics & Camera Choreography

Gunakan skill universal ini pada setiap proyek animasi (horor, drama, komedi, *thriller*, edukasi, maupun historis) agar dunia terasa **benar-benar hidup**, tata suara **kaya & realistis**, gerakan kamera **bernafas secara spasial**, dan transisi **bermotivasi sesuai emosi**.

---

## 1. Arsitektur Tata Suara 3-Tier (Anti SFX Miskin / Sintetis)

Jangan pernah menggunakan *white noise* atau *sine wave* mentah untuk suara organik. Bangun audio setiap episode dengan 3 tier terpisah:

### Tier 1 — Human Vocal Foley (via Gemini TTS Karakter)
Suara fisiologis manusia (napas terengah-engah, *gasp*/tersentak, menelan ludah, helaan napas lega, bisikan, batuk) wajib dihasilkan dari suara manusia nyata menggunakan TTS yang sudah terpasang, bukan *bandpass noise*:
- Gunakan arahan akting eksplisit pada prompt TTS tanpa kata-kata lisan (contoh: *"[heavy anxious breathing, short panicked panting inhales and exhales, quiet close-mic, no spoken words]"* atau *"[long quiet sigh of relief followed by soft calm breath, no words]"*).
- Proses pasca-rekam FFmpeg: `highpass=f=110,lowpass=f=6800,aecho=0.8:0.75:18:0.18` lalu tempatkan di layer karakter dengan *sidechain ducking* halus (`-6 dB` saat narasi bicara).

### Tier 2 — Real Field-Recorded CC0 SFX Cache (`assets/sfx_cc0/`)
Gunakan skrip studio siap pakai [sfx_cc0_fetcher.py](./scripts/sfx_cc0_fetcher.py) untuk mengunduh rekaman lapangan **CC0 / Public Domain** asli dan menyimpannya ke cache lokal studio (`assets/sfx_cc0/`) dalam format standar `48 kHz WAV` sehingga dapat dipakai ulang lintas proyek:
1. **Wikimedia Commons Action API** (tanpa API key, filter ketat `CC0` / `Public Domain`).
2. **Internet Archive Audio Effects API** (tanpa API key, `licenseurl:*publicdomain*`).
3. **Freesound API v2** (opsional jika `FREESOUND_API_KEY` tersedia di `.env`, filter `license:"Creative Commons 0"`).

Contoh pemakaian CLI:
```powershell
python ".agents/skills/cinematic-sound-and-motion/scripts/sfx_cc0_fetcher.py" --query "rain on window glass" --name "amb_rain_glass_real"
python ".agents/skills/cinematic-sound-and-motion/scripts/sfx_cc0_fetcher.py" --query "car passing wet road" --name "world_vehicle_pass_wet"
python ".agents/skills/cinematic-sound-and-motion/scripts/sfx_cc0_fetcher.py" --query "refrigerator door open close" --name "foley_fridge_door_real"
python ".agents/skills/cinematic-sound-and-motion/scripts/sfx_cc0_fetcher.py" --query "footsteps ceramic tile" --name "foley_steps_tile_real"
```

### Tier 3 — Procedural DSP Khusus Elektronik Murni
Sintesis NumPy/FFmpeg hanya digunakan untuk bunyi elektronik/digital murni (bunyi *beep* scanner, bel pintu elektrik, getar ponsel, alarm digital, atau *sub-bass tension drone*).

### Checklist Wajib 4-Layer Stereo Soundstage per Adegan
Setiap adegan (di luar *dead silence* dramatis) wajib memuat minimal 4 layer aktif:
1. **Layer 1 — Room & Weather Bed:** *Room tone* + cuaca luar (hujan/angin/kota) dengan *low-pass* realistis bila berada di dalam ruangan.
2. **Layer 2 — Periodic Living-World Events:** Suara dunia luar yang datang sesekali tiap `15–28s` (kendaraan lewat dengan *Doppler stereo pan* `-0.85 → +0.85`, guntur jauh, burung, keramaian samar) agar latar tidak terasa hampa.
3. **Layer 3 — Character Physiological & Movement:** Napas karakter sesuai detak emosi (tenang → tertahan → terengah-engah), gesekan pakaian, dan langkah kaki sesuai material lantai.
4. **Layer 4 — Precision Action Micro-Foley:** Setiap aksi visual (pintu dibuka/ditutup, engsel, cairan menetes, benda disentuh/diletakkan, klik tombol) punya bunyi sinkron tepat ke frame kejadian (`cue_sync_map.json`).

---

## 2. Detail Kecil Dunia Dinamis (Blender 5.3 — `living_dynamics.py`)

Gunakan modul studio [living_dynamics.py](./scripts/living_dynamics.py) agar seluruh elemen mikro bergerak mulus per-frame (tidak kaku/statis):

1. **Hujan / Presipitasi Jatuh Kontinyu Multi-Lapis (`build_and_animate_falling_rain`):**
   - Buat **3 lapis kedalaman** (*near / mid / far*) dengan streak miring mengikuti arah angin (`6–12°`) dan variasi ketebalan/opasitas.
   - Gunakan teknik **Seamless Dual-Tile Vertical Loop**: setiap lapis memiliki 2 salinan mesh vertikal bertumpuk (`z` dan `z + tile_height`) yang digerakkan **setiap 1 frame** (atau *modulo wrap* mulus per frame, kecepatan `0,35–0,45 m/frame` ≈ `10,5–13,5 m/s` pada 30fps, interpolasi `LINEAR` per siklus) sehingga air hujan benar-benar jatuh deras tanpa pernah berhenti atau melompat mundur.
   - Tambahkan kilau tetesan/aliran air tipis pada permukaan kaca jendela bila kamera melihat ke luar.

2. **Jam Digital Berdetak `1 Hz` (`animate_blinking_clock_colon`):**
   - Setiap jam digital wajib memisahkan titik dua tengah (`:`) — baik lewat pasangan tekstur `clock_XXXX_on.png` / `clock_XXXX_off.png` pada node switch maupun objek 3D emissive `Clock_Colon` di depan layar jam.
   - Keyframe `15` frame nyala / `15` frame mati (`0,5s ON / 0,5s OFF` pada 30fps) dengan interpolasi **`CONSTANT`** di sepanjang durasi shot.

3. **Kehidupan Sekunder Latar:**
   - **Sapuan Lampu Kendaraan Luar (`animate_exterior_headlight_sweep`):** Lampu `SPOT` hangat di luar jendela yang menyapu kaca & dinding ruangan selama `1,5–2,2s` — wajib disinkronkan dengan *timestamp* SFX kendaraan lewat (*Doppler pan*).
   - **LED Status Berkedip (`animate_status_led_pulse`):** LED merah CCTV, router, atau indikator perangkat berkedip konstan (`1 Hz` atau `0,5 Hz`).
   - **Ayunan Sekunder Halus (`animate_subtle_sway`):** Papan gantung, tirai, kabel, atau dedaunan berayun lembut (`±0,8–1,8°` sinus lambat) agar frame tidak mati.

---

## 3. Koreografi Kamera *3-Beat Spatial Pull-Back* (`build_pullback_arc_keys`)

Saat memindahkan kamera dalam satu *continuous long-take* dari subjek dekat (mis. catatan, layar, atau meja kerja) menuju subjek jauh di sudut lain ruangan (mis. cermin, pintu, atau jendela), **DILARANG** langsung menukik lurus menembus *foreground*. Gunakan helper `build_pullback_arc_keys()` di [living_dynamics.py](./scripts/living_dynamics.py) dengan pola 3 fase:

1. **Fase 1 — Spatial Pull-Back (`18–26 frame`):** Kamera mundur perlahan (`0,35–0,70 m` berlawanan arah pandang) sambil menahan bidikan sejenak untuk memberi ruang napas, membersihkan halangan *foreground*, dan memperkenalkan geografi ruang.
2. **Fase 2 — Smooth Bezier Sweep (`32–55 frame`):** Kamera mengayun melengkung (*arc/pedestal* dengan *auto-clamped Bezier S-curve*) melewati jalur bebas rintangan menuju koridor pandang target baru.
3. **Fase 3 — Deliberate Push-In & Settle (`24–40 frame`):** Kamera melambat halus (*ease-out*) sambil mendekat dan mengunci fokus (*rack-focus DoF*) tepat di permukaan target baru.

---

## 4. Katalog Transisi Bermotivasi (Remotion / FFmpeg)

Pilih transisi antar-shot berdasarkan perubahan waktu, ruang, dan emosi — jangan seragamkan semua potongan menjadi *hard cut* mentah:

| Jenis Transisi | Durasi | Kapan Dipakai | Implementasi |
|---|---|---|---|
| **J-Cut / L-Cut Audio** | `0,4–1,0s` | Perpindahan shot dalam satu adegan kontinu agar ritme mengalir natural | Audio foley/dialog shot berikutnya masuk lebih dulu (J-Cut) atau ekor ambience shot sebelumnya mengalir ke shot baru (L-Cut). |
| **Soft Dip-to-Black** | `0,25–0,40s` | Lompatan waktu atau perpindahan lokasi jelas | Overlay opacity hitam segitiga halus (`0 → 1 → 0`) di Remotion tepat di sambungan clip. |
| **Diegetic Flicker / Blackout Cut** | `4–8 frame` | Momen horor, ketegangan listrik, atau kemunculan/perubahan mendadak | Sinkronkan 2–4 frame gelap + *buzz* listrik tepat sebelum/pada perubahan shot atau refleksi. |
| **Match Cut (Gerak / Bentuk)** | `0 frame` | Menghubungkan dua adegan lewat arah gerak kamera atau siluet objek serupa | Pertahankan arah vektor kecepatan kamera yang sama pada akhir shot A dan awal shot B. |
| **Hard Smash-Cut + Vakum Audio** | `40ms` vakum | Puncak kejutan klimaks atau *cut to black* akhir episode | Putus seluruh bed audio dengan *exponential fade* `40ms` tepat sebelum *hard cut* ke gelap. |

## 5. Validasi Wajib
- Verifikasi file SFX CC0 hasil unduhan melalui `ffprobe` (`48000 Hz`, tidak korup, durasi sesuai) sebelum dicampur.
- Uji animasi hujan jatuh & detak jam `1 Hz` melalui `--probe` minimal 3 frame berurutan (`f`, `f+1`, `f+15`) dan inspeksi lewat `read_file` untuk memastikan posisi tetesan hujan bergeser nyata setiap frame dan titik dua jam berganti ON/OFF.
