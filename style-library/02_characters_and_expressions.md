# 02 — Characters, Lit 2.5D Shading, Outlines & Expressions

**Empirical Basis:** 1:1 full-resolution pixel sampling & 30 FPS inspection across all 4 videos (`v1_japan_05`, `v1_japan_06`, `v1_japan_09`, `v2_prison_03`, `v2_prison_06`, `v3_rail_03`, `v3_rail_06`, `v4_storm_03`, `v4_storm_06`).

---

## 1. Hard Constants (4/4 Videos Verified)

| Attribute | Measured Value (4/4 Videos) | Why SilidiStudio Baseline Falls Short | Evidence |
|---|---|---|---|
| **Character Receives Real 3D Shadows** | **100% YES (4/4)**. Window light shafts, doorframes, and props cast crisp shadow edges directly across character face, shirt, and accessories. | Baseline `Character25D.tsx` has `receiveShadow={false}` and `emissiveIntensity={0.55}` (washes out directional lighting). | [v1_japan_05_lit_shadows_on_chars.jpg](./evidence/v1_japan_05_lit_shadows_on_chars.jpg), [v1_japan_06_prop_hand_toolbox.jpg](./evidence/v1_japan_06_prop_hand_toolbox.jpg), [v2_prison_03_dark_cell_3zone_lit.jpg](./evidence/v2_prison_03_dark_cell_3zone_lit.jpg) |
| **3-Zone Lit Character Shading** | 1) **Warm/Key Rim Light** (`~6–10px` inner edge highlight toward key light)<br>2) **Clean Lit Base Tone** (center)<br>3) **Cool Lavender/Plum Core Shadow** (away from key light) | Baseline draws flat 2D fills with zero rim light and no cool shadow gradient. | [v1_japan_05_lit_shadows_on_chars.jpg](./evidence/v1_japan_05_lit_shadows_on_chars.jpg), [v2_prison_03_dark_cell_3zone_lit.jpg](./evidence/v2_prison_03_dark_cell_3zone_lit.jpg), [v4_storm_03_storm_deck_pour_rimlight.jpg](./evidence/v4_storm_03_storm_deck_pour_rimlight.jpg) |
| **Lit Plum-Espresso Ink Outline (NEVER `#000000`)** | V1: `#1d1730` · V2: `#352a26` (lit) → `#1d1d5d` (shadow) · V3: `#39282f` · V4: `#2e1721` (storm) / `#271118` (galley). | Baseline `Character25D.tsx` uses flat `#1e1b1c` with emissive wash; `Stickman3D.tsx` uses flat `#0f172a`. | [v2_prison_03_dark_cell_3zone_lit.jpg](./evidence/v2_prison_03_dark_cell_3zone_lit.jpg), [v3_rail_06_heatwave_grade_chars.jpg](./evidence/v3_rail_06_heatwave_grade_chars.jpg), [v4_storm_03_storm_deck_pour_rimlight.jpg](./evidence/v4_storm_03_storm_deck_pour_rimlight.jpg) |
| **Outline Stability (Anti-Shaking / Anti-Shimmer)** | **0% visible jitter/shimmer** during both `slow_push_in` and `62–102 px/f` fast trucks/pans. | Baseline `Character25D.tsx` uses `LinearFilter` without mipmaps or anisotropy, re-draws the 768×1024 canvas every frame, and snaps Y-billboard without damping. | [v1_japan_04_fast_pan_sharp_outline.jpg](./evidence/v1_japan_04_fast_pan_sharp_outline.jpg), [v2_prison_06_bars_fast_truck_sharp.jpg](./evidence/v2_prison_06_bars_fast_truck_sharp.jpg) |
| **Clean Limb Arcs & Clipping Hiding** | Smooth curved tubular/Bezier limbs with simple rounded end-cap (`hand-dot`), **ZERO robotic elbow/knee sphere balls**. Clipping hidden by placing held props cleanly in front of torso or placing hand-dot on front surface of prop. | `Stickman3D.tsx` uses visible sphere joints (`radius * 1.06`) and lacks 2-bone IK prop contact. | [v1_japan_05_lit_shadows_on_chars.jpg](./evidence/v1_japan_05_lit_shadows_on_chars.jpg), [v1_japan_06_prop_hand_toolbox.jpg](./evidence/v1_japan_06_prop_hand_toolbox.jpg), [v3_rail_06_heatwave_grade_chars.jpg](./evidence/v3_rail_06_heatwave_grade_chars.jpg) |
| **1 Emotion Per Line Discipline** | Every spoken clause commits to **1 unmistakable macro expression** (deadpan, smug, shock, rage, manic grin), snapped in `1 frame` and held steady (`9–27 frames`) so eyes read instantaneously on mobile. | Continuous noisy idle wobbles/expressions dilute comedic timing. | [v1_japan_09_peak_meme_face_lighting.jpg](./evidence/v1_japan_09_peak_meme_face_lighting.jpg), [v3_rail_03_boss_orbit_purple_flush.jpg](./evidence/v3_rail_03_boss_orbit_purple_flush.jpg) |

---

## 2. Lightweight Three.js Shader Spec: 3-Zone Lit 2.5D Character Material (Intel UHD Friendly)

Instead of unlit emissive planes (`emissiveIntensity={0.55}`), upgrade `Character25D.tsx` and the new articulated Three.js `Lit25DCharacter` with:

1. **Texture Anti-Shaking & Anti-Shimmer Settings:**
   - Canvas resolution **`1024×1365`** (up from `768×1024`) with **state-key memoization** — ONLY redraw canvas & set `texture.needsUpdate = true` when discrete visual state (`poseKey`, `mouthFrame`, `blinkState`, `angerBucket`) actually changes! During `11–27f` freeze-holds, **0 canvas redraws occur**, guaranteeing bit-exact zero outline shimmer!
   - Enable **`tex.generateMipmaps = true`**, **`tex.minFilter = THREE.LinearMipmapLinearFilter`**, **`tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())`**, and premultiplied/clean alpha bleed padding (`alphaTest = 0.50`) to eliminate white halo fringes.
   - **Y-Billboard Stabilization:** Lock billboard yaw to **shot-level camera anchor** or smoothly clamp angular velocity (`maxYawDeltaPerFrame <= 0.04 rad`) so fast lateral trucks never cause sub-pixel plane edge wobble.
2. **Non-Emissive Lit Shading + Rim Light (`onBeforeCompile` on `MeshStandardMaterial`):**
   - Set `receiveShadow={true}`, `castShadow={true}`, `emissiveIntensity={0.08}` (just enough to keep faces readable in pitch-dark scenes, never washing out shadows), `roughness={0.86}`, `metalness={0.0}`.
   - Inject a lightweight **spherical proxy normal** across the 2.5D head/torso UVs + **View-space Rim Light + Cool Shadow Tint** inside `MeshStandardMaterial.onBeforeCompile`:
     - Uses a cheap 2-instruction Fresnel/edge mask (`smoothstep(0.68, 0.92, rimFactor)`) tinted by scene `rimColor` (e.g. `#ffe0a8` warm key or `#b9d4ff` storm rim).
     - Shifts shadow regions (`N·L < 0.25`) toward scene `shadowTint` (`#2c1f3d` plum-violet) instead of desaturating to grey.
   - **Ink Outline Colorization:** Draw base outlines in **`#261c29`** (deep plum-espresso, NOT `#000000`), which naturally warms to `#39282f` under golden sun and cools to `#1d1d5d` under midnight indigo lighting when `emissiveIntensity <= 0.08`!
3. **Grounded Contact Shadow Disc:**
   - Attach a lightweight radial-gradient `PlaneGeometry` contact shadow (`opacity: 0.38`, tinted `#23192b`, `depthWrite={false}`) at `y = 0.008` right under each character's feet so characters stay 100% grounded on floors, gravel, desks, and decks even when shadow map texels are coarse.
4. **SilidiStudio Original Identity Guard (Anti-Cloning):**
   - **NEVER copy Rick's Clips circular white-egg head or exact stick silhouette.** Apply this **Lit 2.5D + 3-Zone Shading + 2-Bone Analytical IK** rendering grammar directly to **SilidiStudio's original articulated character designs** (e.g., SilidiStudio's stylized rounded-square/capsule Detective/Narrator proportions, distinct facial geometry, layered coats/vests, and modular 3D headwear).
