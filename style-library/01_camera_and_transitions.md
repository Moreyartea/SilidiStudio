# 01 — Camera Grammar & Transitions (`Shot Director` × `@remotion/three`)

**Empirical Basis:** 4 reference videos, **7,366 native 30 FPS frames** (`1080×1920`), verified via dense Farneback optical flow + linear cross-dissolve R² regression + frame-by-frame visual inspection.

---

## 1. Hard Constants (4/4 Videos Verified) vs Genre Adaptations

### Hard Constants (LOCKED 4/4)
| Rule | Measured 4/4 Range (Min / Med / Max) | Engineering Spec (`@remotion/three` / Remotion) | Evidence |
|---|---|---|---|
| **Primary Scene Transition: Short Cross-Dissolve** | `3–9 frames` (`0.10–0.30s`), **median `6–8 frames` (`0.20–0.27s`)**, linear blend `R² = 0.84–0.992`. 12–19 dissolves/video. | Implement deterministic alpha/opacity cross-fade (`6–8f` default, `8–9f` for emotional/mood shifts) between shot compositions or dual-FBO camera views inside `Continuous3DWorld`. | [v1_japan_03_dissolve_mid50pct.jpg](./evidence/v1_japan_03_dissolve_mid50pct.jpg), [v2_prison_05_dissolve_9f_mid50pct.jpg](./evidence/v2_prison_05_dissolve_9f_mid50pct.jpg), [v4_storm_08_soup_to_ocean_8f_dissolve.jpg](./evidence/v4_storm_08_soup_to_ocean_8f_dissolve.jpg) |
| **"You see..." Turning-Point Dissolve** | **Exact `8–9 frames` (`0.27–0.30s`)** paired with continuous camera motion + dramatic lighting/warmth shift (`Δluma ≥ 40` or `Δwarmth ≥ 0.50`). | Mandatory `9f` cross-dissolve preset (`PRESET_YOU_SEE_SHIFT`) syncing camera pull-out/match-frame with instant lighting preset swap. | [v1_japan_07_yousee_light_shift_before.jpg](./evidence/v1_japan_07_yousee_light_shift_before.jpg) → [v1_japan_08_yousee_light_shift_after.jpg](./evidence/v1_japan_08_yousee_light_shift_after.jpg), [v2_prison_07_yousee_9f_dissolve_cctv.jpg](./evidence/v2_prison_07_yousee_9f_dissolve_cctv.jpg), [v4_storm_05_yousee_porthole_transition.jpg](./evidence/v4_storm_05_yousee_porthole_transition.jpg) |
| **Motion Blur Policy (ZERO Pan Blur)** | Normal pans/trucks/pull-outs up to `102.5 px/f` have **0% directional blur** (`sharpness` & outlines stay crisp). | **Disable** motion blur on all pans, trucks, tilts, orbits, and push-ins (`radialBlurStrength = 0`). | [v1_japan_04_fast_pan_sharp_outline.jpg](./evidence/v1_japan_04_fast_pan_sharp_outline.jpg), [v2_prison_06_bars_fast_truck_sharp.jpg](./evidence/v2_prison_06_bars_fast_truck_sharp.jpg) |
| **Radial Speed Blur Exception** | Used **ONLY 1× across all 7,366 frames**: V3 `F00294–F00314` (`21f / 0.70s`) hyper-speed forward FPV flythrough, easing smoothly to `0` on arrival. | Restrict `RadialBlurEffect` in `PostEffects3D.tsx` strictly to `shotPreset === "fpv_hyper_flythrough"` (`15–24f` burst, smooth ease-out to `0.0` at landing). | [v3_rail_02_hyper_flythrough_radial_blur.jpg](./evidence/v3_rail_02_hyper_flythrough_radial_blur.jpg) |
| **Shot Pacing Rhythm** | Mean `2.30–2.42s` (V1–V2); action/physics cuts drop to `0.5–1.5s` micro-beats during hook/climax. | Target **`1.8–3.0s`** core exposition shots, **`0.5–1.2s`** hook/climax punch shots, never exceed `5.5s` without a camera move or visual state change. | All 4 `*_metrics.json` |
| **Frame 0 = Poster Frame** | All 4 videos open at `F00000` on a fully composed, brightly readable hero action frame (never black or fade-in from black). | Enforce `frame === 0` crisp hero framing; forbid black fade-in (`opacity: 0 → 1`) at video start. | [v1_japan_01_hook_dof_button.jpg](./evidence/v1_japan_01_hook_dof_button.jpg), [v2_prison_01_hook_light_shafts_violet_shadow.jpg](./evidence/v2_prison_01_hook_light_shafts_violet_shadow.jpg), [v3_rail_01_hook_sawing_violet_shadow.jpg](./evidence/v3_rail_01_hook_sawing_violet_shadow.jpg), [v4_storm_01_hook_oil_pour_lit_char.jpg](./evidence/v4_storm_01_hook_oil_pour_lit_char.jpg) |

### Genre / Mood Camera Adaptations
| Genre / Mood | Moving vs Static % | Median Flow (1080p) | Dominant `Shot Director` Moves | Hard Cut vs Dissolve Ratio |
|---|---|---|---|---|
| **Workplace / Dialogue Explainer** (V1) | `72.8%` moving / `27.2%` static | `2.3 px/f` | `slow_push_in` (39%), `static_hold` (23%), `pull_out` (22%), Shallow DOF Rack Focus | `79%` dissolve (`19×`) / `21%` hard cut (`5×`) |
| **Heist / Interior Action** (V2) | `88.5%` moving / `11.5%` static | `3.9 px/f` | `tilt_up` / crane cutaway (30%), `slow_push_in` (28%), `glide_truck` (32%) | `74%` dissolve (`17×`) / `26%` hard cut (`6×`) |
| **Outdoor Epic / Physics** (V3) | `85.1%` moving / `14.9%` static | `3.5 px/f` | `slow_push_in` (54%), `glide_pan/truck` (27%), `storytelling_orbit 45°`, `1× FPV flythrough` | `59%` dissolve (`16×`) / `41%` hard cut (`11×`) |
| **Storm / High-Intensity Action** (V4) | `86.3%` moving / `13.7%` static | `2.8 px/f` | `slow_push_in` (32%), `tilt_up` (19%), `glide_truck` (23%), `match_dissolve` | `38%` dissolve (`12×`) / `62%` hard cut (`20×`) |

---

## 2. Executable `Shot Director` Presets for `@remotion/three`

Every shot in SilidiStudio `continuous_3d` or `scene_blocks` MUST choose **1 primary move** (at most 2 joined by a narrative trigger) from this standardized library — replacing unmotivated continuous drone splines:

```ts
export type SilidiShotPreset =
  | "slow_push_in"          // Default (32–54% of frames): 1.5–4.0 px/f dolly toward face/prop; FOV 46–52°
  | "pull_out_reveal"       // 12–22%: dolly back to expose environment/cutaway/scale ruler
  | "static_hold"           // 10–27%: locked tripod while character/prop snaps or punchline lands
  | "glide_truck_parallax"  // Lateral truck with foreground occlusion (bars, doorframe, posts) for depth
  | "storytelling_orbit_45" // 35–55° arc around character switching background mood (blue sky -> red cliff)
  | "rack_focus_macro"      // Foreground prop sharp -> background character (or vice versa) in 4–8f
  | "cutaway_crane_pullout" // Pull straight back through 3D diorama cutaway wall/soil cross-section
  | "fpv_hyper_flythrough"; // ONLY preset allowed to drive RadialBlurEffect (15–24f, ease to 0 on landing)
```

### Mandatory Camera Parameter Specs (9:16 Portrait `1080×1920`)
1. **FOV Range:** `44°–54°` for character/dialogue shots (prevents fish-eye distortion on vertical faces); `54°–60°` only for wide architectural/canyon scale shots.
2. **Velocity Envelope:** Steady `slow_push_in` = `0.35–0.85 m/s` world dolly (`~2.0–4.0 px/f` at 1080p); fast reveal pan/truck = `12–20 frames` (`0.40–0.67s`) with `Easing.inOut(Easing.cubic)` and **zero motion blur**.
3. **One-Shot Composition Safety Zone:** Keep primary character head/eyes in **`Y ∈ [22%, 52%]`** of frame height so the **`Y = 69%–72.3%`** (`bottom: 27.7%`) subtitle band NEVER overlaps the eyes or primary hand-prop interaction!
4. **Match-Cut Dissolve Geometry Alignment:** For `match_dissolve` transitions (V1 red button `F00071–76`; V4 brass porthole `F01282–90` and soup-oil → ship-oil `F01571–78`), align the hero anchor object's projected NDC `(x, y)` within **`±4%`** between outgoing shot end and incoming shot start across the `6–9f` cross-fade.
