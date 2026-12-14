# 03 — Motion Physics & 30 FPS Frame Timing

**Empirical Basis:** 1-by-1 30 FPS zoom-in contact sheets across all 4 videos (`hook_0_3s`, `prop_interaction`, `expression_snap_peak`, `boss_purple_rage`, `sun_kink_buckle`, `dark_cell_rimlight`, `soup_blow_physics`).

---

## 1. The Core Rhythm Principle: **Snap-Then-Freeze + Continuous Camera**

The #1 secret behind the hypnotic fluidity of these videos at 30 FPS is **layer decoupling**:
- **Layer A (Camera):** Moves smoothly and continuously (`73–89%` of frames, `2.3–3.9 px/f`) so the frame never feels dead.
- **Layer B (Character Pose & Expression):** Uses **hyper-crisp discrete timing** (`1f` expression snap → `9–27f` complete freeze-hold), so every gag, emotion, and silhouette reads with 100% clarity while the camera glides.

---

## 2. Verified 30 FPS Timing Table (All 4 Videos)

| Motion Event | Exact Frame Duration (30 FPS) | Seconds | Verified Examples | Implementation Rule (`Remotion`) |
|---|---|---|---|---|
| **Expression Snap** | **`1 frame`** (instant state switch) | `0.033s` | V1 `F00088→89`, `F01254→55`; V2 `F00019→20`, `F00700→701`; V3 `F00510→511` | Never cross-fade eyebrows/eyes over 8 frames; snap cleanly on the exact beat frame (optional `1f` squash/stretch `scaleY: 1.04` accent). |
| **Post-Snap Freeze-Hold** | **`9–27 frames`** (sweet spot **`12–20 frames`**) | `0.30–0.90s` | V1 `F00051–63` (13f), `F00428–54` (27f), `F01755–75` (20f+); V2 `F00675–99` (25f); V3 `F00524–41` (18f); V4 `F01476–93` (18f) | Lock character pose & canvas redraw during holds; let `slow_push_in` carry visual momentum. |
| **Eye Blink** | **`2 frames`** closed (`1–2f` max) | `0.067s` | V1 `F01320–21`, `F01237`; V2 `F00712–13`; V3 `F00509–10` | Deterministic pseudo-random interval **`2.4–4.2s`** (NEVER fixed `timeSec % 3.1`), **exact `2f` closed**, suppress blink during shock/wide-eyed holds! |
| **Mouth Lip-Sync Swaps** | **`1–3 frames`** per discrete mouth sprite | `0.033–0.100s` | V1 `F00945–60` (`2f` open, `3f` closed, `1f` grit, `3f` open); V2 `F00702–10`; V3 `F00542–44` | Replace continuous sine-wave mouth stretching (`MouthSync.tsx`) with **Voice-RMS quantized discrete 5-shape sprite selector** (`closed`, `small_open`, `wide_open`, `teeth_grit`, `o_round`) quantized to **2-frame (`15 Hz`) step** so mouth shapes snap cleanly! |
| **Limb / Gesture Arc** (raise mug, swing spoon, bend torso) | **`6–8 frames`** (`Easing.out(Easing.back(1.3))` or cubic) | `0.20–0.27s` | V1 `F01323–30` (8f torso bend); V2 `F00005–10` (6f spoon hit), `F00701–07` (6f raise mug) | Fast, snappy eased arc into a crisp settled hold — never slow linear floaty limb drifts (`>15f`). |
| **Emotional Fluid Fill / Gauge** (purple rage flush) | **`8 frames`** bottom-to-top | `0.27s` | V3 `F00514–21` (8f chin-to-hat fill) + `3f` ear-steam pop (`F00524–26`) | Drive `angerLevel` `0 → 1` over `8f` with `Easing.inOut(Easing.quad)`, trigger steam pop 2–3 frames after peak. |
| **Comic Impact / Physics Snap** (button slam, sun kink, coin drop) | **`4–6 frames`** + **`3–4 frame`** sparkle/glint | `0.13–0.20s` | V1 `F00036–39` (4f chair launch), `F00929–32` (4f teeth glint); V3 `F01237–42` (6f coin drop) + `F01244–46` (3f glint), `F01851–56` (6f rail buckle) | Use overshoot curve (`back(1.6)`) + crisp 3–4f 4-point star sparkle or particle burst on exact impact frame. |
| **Short Cross-Dissolve** | **`5–9 frames`** (median **`7–8f`**; `9f` for *"You see..."*) | `0.17–0.30s` | V1 `6f/9f`, V2 `8f/9f`, V3 `7.5f/9f`, V4 `7f/8f/9f` | Exact linear/smoothstep alpha ramp between outgoing and incoming scene. |

---

## 3. Anti-Shaking & Determinism Contract (30 FPS / 60 FPS Ready)

1. **Zero Per-Frame Noise on Idle Characters:** Remove high-frequency sine/noise jitter (`idleMicro` / `breath` every frame) from `Character25D.tsx` when a character is in a `freeze_hold` beat — subtle breathing (`±1.5px`) may ONLY run during long relaxed dialogue (`> 2.5s`) and must quantize smoothly without triggering sub-pixel outline aliasing.
2. **2-Bone Analytical IK Port (`solve2BoneIK` in TypeScript):** Port SilidiStudio's proven `solve_2bone_ik` from `lit25d_rig.py` into `src/lib/ik2d.ts` (and `ik3d.ts`) so articulated hands lock deterministically onto 3D props (lever, mug, notebook, railing) over `6–8f` eased arcs with **zero hand drift** and **zero clipping**.
3. **Frame-Rate Independence:** Store all durations in canonical `30 FPS` frame units and scale via `Math.round(frames30 * (fps / 30))` so 60 FPS exports keep identical physical snap/hold timing.
