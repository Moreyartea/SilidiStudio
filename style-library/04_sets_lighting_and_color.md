# 04 — Sets, Lighting, Color & Lightweight Three.js Shaders

**Empirical Basis:** Color/luma/saturation/warmth telemetry across all 7,366 frames + pixel-level HEX sampling across 4 radically different environments (bright office, dark prison, blazing desert canyon, midnight storm sea).

---

## 1. Universal Color & Lighting Hard Constants (4/4 Videos)

| Rule | Measured 4/4 Values | Why It Works | Evidence |
|---|---|---|---|
| **NEVER Muddy Grey/Black Shadows — Always Cool Plum-Violet / Indigo Tint** | V1: `#23192b` · V2: `#312c38` (dark: `#302236`–`#191c44`) · V3: `#382432` (trough: `#4023aa`) · V4: `#291722` (storm: `#2e0e4b`). | Warm golden/cream highlights against cool plum-violet shadows create instant 3D cinematic depth and mobile color separation without expensive GI/Cycles raytracing. | [v1_japan_05_lit_shadows_on_chars.jpg](./evidence/v1_japan_05_lit_shadows_on_chars.jpg), [v2_prison_01_hook_light_shafts_violet_shadow.jpg](./evidence/v2_prison_01_hook_light_shafts_violet_shadow.jpg), [v3_rail_07_canyon_dual_hue_haze.jpg](./evidence/v3_rail_07_canyon_dual_hue_haze.jpg), [v4_storm_09_stylized_waves_oil_halo.jpg](./evidence/v4_storm_09_stylized_waves_oil_halo.jpg) |
| **Beat-Driven Dramatic Lighting Shifts** | Every turning point (*"You see..."*, *"Then summer comes"*, soup analogy) triggers an immediate measurable shift: `Δluma = 32–74` or `Δwarmth = 0.35–1.00`. | Signals narrative shift visually within 0.3s even with sound muted. | [v1_japan_07_yousee_light_shift_before.jpg](./evidence/v1_japan_07_yousee_light_shift_before.jpg) → [v1_japan_08_yousee_light_shift_after.jpg](./evidence/v1_japan_08_yousee_light_shift_after.jpg), [v3_rail_04_timejump_calendar_thermometer.jpg](./evidence/v3_rail_04_timejump_calendar_thermometer.jpg), [v4_storm_05_yousee_porthole_transition.jpg](./evidence/v4_storm_05_yousee_porthole_transition.jpg) |
| **Diegetic 3D Information Storytelling** | Zero 2D floating HUD badges/cards. Time jumps, temperature, rules, and physics are 3D props inside the world (`CALENDAR 1880 MAY→JULY`, mercury thermometer, `FIRE EMPLOYEE` button, `CAREER DEVELOPMENT ROOM` scratched over `STORAGE`, `STORM OIL` tin). | Keeps >90% viewport clean and feels like an animated short film rather than a slideshow. | [v1_japan_01_hook_dof_button.jpg](./evidence/v1_japan_01_hook_dof_button.jpg), [v3_rail_04_timejump_calendar_thermometer.jpg](./evidence/v3_rail_04_timejump_calendar_thermometer.jpg), [v3_rail_05_macro_gap_caliper_coin.jpg](./evidence/v3_rail_05_macro_gap_caliper_coin.jpg), [v4_storm_06_galley_soup_blow_warm.jpg](./evidence/v4_storm_06_galley_soup_blow_warm.jpg) |
| **ANGLE D3D11 Light Budget (Intel UHD Guard)** | Max **1 shadow-casting `directionalLight`** (`2048×2048`, `shadow-bias: -0.0004`, `shadow-normalBias: 0.02`) + **1 `hemisphereLight`** + **1 unshadowed rim `directionalLight`** + **`<= 2` unshadowed `pointLight`** active simultaneously. | Guarantees zero D3D11 uniform overflow and fast frame render on Windows Intel UHD / ANGLE. | Verified from `threejs-remotion-rules.md` + `threejs-lighting` |

---

## 2. Four Standardized Three.js Lighting & Atmosphere Presets

| Preset ID | Inspired By | Key Directional | Hemisphere (Sky / Ground Shadow Fill) | Rim / Accent Light | Fog / Dual-Hue Haze | Target Luma / Sat |
|---|---|---|---|---|---|---|
| **`corporate_bright`** | V1 Office | `#fff4d6`, int `2.0`, low window angle `[12, 16, 10]` | Sky `#c8dcff`, Ground `#32244a` (plum shadow fill), int `0.95` | Warm window bounce `#ffd88a` int `0.55` | Subtle cool-lavender `#d4d8f2` (`near: 28, far: 95`) | Luma `170–190`, Sat `95–115` |
| **`noir_heist_dark`** | V1 *"You see..."* + V2 Prison | `#ffe4b5`, int `1.45` (tight window beam) | Sky `#2a3670`, Ground `#2b1c36` (deep plum-violet), int `0.62` | Warm amber sconce / under-hole `pointLight("#fbbf24", 2.2)` + cool moon rim `#7ba4ff` | Deep indigo `#1e2246` (`near: 14, far: 58`) | Luma `100–145`, Sat `75–100` |
| **`golden_outdoor_heat`** | V3 Canyon & Heatwave | `#fff0c4` (normal) → `#ffbc6e` (heatwave), int `2.35`, low sun `[26, 18, -20]` | Sky `#a8d4ff`, Ground `#4a2648` (plum-violet), int `0.90` | Cool sky-blue rim `#6fa8ff` int `0.65` | **Dual-Hue Haze:** Horizon `#efc7a0` + Trough `#4023aa` | Luma `155–185`, Sat `115–175` |
| **`storm_sea_dramatic`** | V4 Storm Ocean | `#b8d4ff` (cold storm key), int `1.55` | Sky `#2b3b8c`, Ground `#2e0e4b` (royal violet-indigo), int `0.78` | Warm brass lantern `pointLight("#f5c56b", 2.6)` on deck + lightning flash pulse | Cobalt-violet `#262e7a` (`near: 18, far: 90`) | Luma `130–175`, Sat `140–195` |

---

## 3. Lightweight Three.js Shader Blueprints (Intel UHD iGPU Friendly)

### A. Dual-Hue Atmospheric Haze (Height + Distance Fog — ~6 GLSL Ops)
Replaces flat `<fog>` in outdoor/canyon scenes ([v3_rail_07_canyon_dual_hue_haze.jpg](./evidence/v3_rail_07_canyon_dual_hue_haze.jpg)):
- Inject via `material.onBeforeCompile` (or custom terrain/world shader chunk) using `vWorldPos.y` and `vFogDepth`:
```glsl
// Horizon warm haze (#efc7a0) at high Y, deep canyon violet fog (#4023aa) at low Y
float heightT = smoothstep(uTroughY, uHorizonY, vWorldPos.y);
vec3 dualFogColor = mix(uTroughFogColor, uHorizonFogColor, heightT);
float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
gl_FragColor.rgb = mix(gl_FragColor.rgb, dualFogColor, fogFactor * uFogStrength);
```
- **Cost:** Zero extra render pass, zero extra draw calls — runs directly in fragment shader at <0.1ms on Intel UHD.

### B. Volumetric Light Shafts / God Rays (Additive Depth-Soft Cones — Zero Raymarching)
Replaces heavy Blender `Principled Volume` ([v2_prison_01_hook_light_shafts_violet_shadow.jpg](./evidence/v2_prison_01_hook_light_shafts_violet_shadow.jpg), [v4_storm_10_giant_wave_light_shafts.jpg](./evidence/v4_storm_10_giant_wave_light_shafts.jpg)):
- Low-poly open-ended `CylinderGeometry` / angled `PlaneGeometry` with `ShaderMaterial`:
  - `transparent: true`, `depthWrite: false`, `blending: THREE.AdditiveBlending`, `side: THREE.DoubleSide`.
  - Fragment alpha = `pow(abs(dot(vNormal, vViewDir)), 1.6) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.15, vUv.y) * uOpacity` (`uOpacity: 0.14–0.28`), plus subtle scrolling 2D dust-mote sparkle `InstancedMesh` (`40–80` soft sprites, deterministic from `frame / fps`).

### C. Stylized Storm Water + Oil Halo Damping Shader (~20 GLSL Ops)
Replicates [v4_storm_09_stylized_waves_oil_halo.jpg](./evidence/v4_storm_09_stylized_waves_oil_halo.jpg) cleanly in Three.js:
- **Vertex shader:** Sum 3 deterministic Gerstner/sine waves (`frame / fps`), multiplied by `dampMask = smoothstep(uOilRadius * 0.7, uOilRadius * 1.35, length(worldXZ - uOilCenter))` so waves go **dead-flat inside the oil slick** and crash sharply outside!
- **Fragment shader:** Mix `uTroughColor (#2e0e4b)` → `uMidWater (#26349a)` → `uCrestColor (#4a78e8)` by wave height, add crisp thresholded Voronoi/noise caustic foam (`step(0.76, foamNoise) * dampMask`), and blend radial golden oil glow `uOilColor (#f5c56b) * (1.0 - dampMask) * 0.65` with subtle `<Bloom>` trigger.

### D. Post-Processing Stack (`PostEffects3D.tsx`)
- Keep `<EffectComposer multisampling={0}>` (mandatory for Windows ANGLE stability):
  1. `<Bloom mipmapBlur luminanceThreshold={0.84} intensity={0.42} />` (glows on sun, lanterns, glowing rails, oil halo, fire).
  2. `<RadialBlurEffect />` — **`uStrength = 0.0` by default**, enabled **ONLY** on `fpv_hyper_flythrough` shots (`<= 24 frames`).
  3. Subtle optional `<Vignette offset={0.32} darkness={0.34} />` tinted dark-indigo on noir/storm shots.
  4. **Shallow DOF Rack Focus (Lightweight Option):** For hero close-ups like V1's button hook ([v1_japan_01_hook_dof_button.jpg](./evidence/v1_japan_01_hook_dof_button.jpg)), use either CSS-composited background blur layer or low-cost bokeh/depth blur ONLY on isolated hook/macro shots (`<= 1–2 shots/video`).
