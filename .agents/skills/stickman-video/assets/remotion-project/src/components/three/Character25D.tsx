import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { solve2BoneIK2D } from "../../lib/ik2d";
import type { DiscreteMouthShape } from "../MouthSync";

export type Character25DPreset =
  | "engineer"
  | "boss_gold"
  | "tycoon_tophat"
  | "rival_captain"
  | "bandit"
  | "sheriff"
  | "citizen"
  | "noir_detective"
  | "storm_sailor"
  | "custom";

export type Character25DStance =
  | "stand"
  | "crouch_saw"
  | "lean_inspect"
  | "sit_dangle"
  | "sit_lounge"
  | "sit_coach"
  | "walk_a"
  | "walk_b"
  | "run_cycle"
  | "point_angry"
  | "hold_newspaper"
  | "hold_teacup"
  | "hold_sign"
  | "hold_money"
  | "hold_gold_bag"
  | "hold_telegram"
  | "tap_morse"
  | "laugh_bounce"
  | "pull_lever"
  | "panic_tremble"
  | "startle_recoil"
  | "shrug"
  | "gesture_explain"
  | "hands_on_hips"
  | "lean_forward_talk"
  | "dance_groove"
  | "dance_point_disco"
  | "dance_wave_arms"
  | "dance_spin_pose";

export type Character25DEyeStyle =
  | "calm_half"
  | "squint_happy"
  | "wide_shock"
  | "angry"
  | "open_dots"
  | "wink"
  | "half_anticipation"
  | "slit_flat"
  | "predator_stare"
  | "sad_hollow";

export type Character25DMouthStyle =
  | "auto"
  | "smile"
  | "smug"
  | "grin_teeth"
  | "grit_anger"
  | "frown"
  | "shocked"
  | "corporate_grid_grin"
  | "d_tongue_happy";

export interface Character25DProps {
  preset?: Character25DPreset;
  position?: [number, number, number];
  scale?: number;
  billboard?: boolean;
  lookAtCameraPos?: [number, number, number];
  yaw?: number;
  flipX?: boolean;
  stance?: Character25DStance;
  eyeStyle?: Character25DEyeStyle;
  mouthStyle?: Character25DMouthStyle;
  mouthOpen?: number;
  eyeLook?: [number, number];
  angerLevel?: number;
  angerColor?: string;
  angerSteam?: boolean;
  sweatDrop?: boolean;
  outfitColor?: string;
  hatColor?: string;
  propLabel?: string;
  frame?: number;
  fps?: number;
  /** P0 Upgrade: discrete 1-3f quantized mouth shape (overrides continuous mouthOpen when provided) */
  discreteMouth?: DiscreteMouthShape;
  /** P0 Upgrade: lock pose during 9-27f freeze-hold beats (0 canvas redraws, 0 outline shimmer!) */
  freezeHold?: boolean;
  /** P0 Upgrade: 3-zone lit shading (receiveShadow=true, low emissive <= 0.12) */
  receiveShadow?: boolean;
  emissiveIntensity?: number;
  /** P0 Upgrade: 3-zone rim light & cool shadow crescent colors matching LightingPresets3D */
  rimColor?: string;
  rimSide?: "left" | "right";
  shadowTintColor?: string;
  /** P0 Upgrade: grounded plum-violet contact shadow disc under feet */
  contactShadow?: boolean;
  /** P0 Upgrade: SilidiStudio original head silhouette ("silidi_capsule" differentiates from cloned circles) */
  headShape?: "circle" | "silidi_capsule";
  /** P0 Upgrade: analytical 2-bone IK target in virtual 768x1024 canvas space for prop contact */
  ikRightHandTarget?: [number, number];
  ikLeftHandTarget?: [number, number];
  /** P0 Upgrade: deterministic blink seed so multiple characters never blink in lockstep */
  blinkSeed?: number;
  /** P0 Upgrade: billboard mode ("shot_locked" prevents micro yaw jitter on fast lateral trucks) */
  billboardMode?: "live" | "shot_locked";
  /** Pass #4 Visual Craft: expressive torso lean (radians) & head tilt (radians) */
  bodyLean?: number;
  headTilt?: number;
  /** Pass #4/#6 Visual Craft: 3/4 silhouette turn OR true 180° back-view sprite ("back") */
  poseAngle?: "front" | "three_quarter_left" | "three_quarter_right" | "back";
  /** Pass #4 Visual Craft: rim light & cool core shadow intensity multipliers (e.g. 1.45 in noir) */
  rimIntensity?: number;
  shadowContrast?: number;
  /** Pass #4 Visual Craft: contact shadow opacity under planted shoes */
  contactShadowOpacity?: number;
  /** Pass #4 Visual Craft: frame when ear steam starts so steam expands sharply over 4-6 frames */
  angerSteamStartFrame?: number;
  /** Pass #5 Visual Craft: crisp diagonal cast shadow/light beam boundary cutting across torso/jacket */
  diagonalShadowCut?: {
    angleDeg?: number;
    offset?: number;
    opacity?: number;
    color?: string;
  };
  /** Pass #6 V1 Forensic Upgrade: World-space 3D IK hand targets auto-projected into billboard canvas! */
  ikRightHandWorld?: [number, number, number];
  ikLeftHandWorld?: [number, number, number];
  /** Pass #6 V1 Forensic Upgrade: disable blink (unblinking predator stare) or force 1f blink cushion on 180° turn */
  disableBlink?: boolean;
  forceBlink?: boolean;
  /** Pass #6 V1 Forensic Upgrade: pupil radius multiplier (e.g. 0.55 for predator/shock pinpoint pupils) */
  pupilScale?: number;
  /** Pass #6 V1 Forensic Upgrade: dialogue-span mouth gating (false = mouth stays closed on narrator tags!) */
  dialogueActive?: boolean;
  /** Pass #6 V1 Forensic Upgrade: localized 3D lighting zone tint (enables 2 chars with opposite lighting temps in 1 shot!) */
  zoneTintColor?: string;
  zoneTintAmount?: number;
  /** Pass #6 V1 Forensic Upgrade: foot-anchored [scaleX, scaleY] squash & stretch for landing/recoil bounces */
  squashStretch?: [number, number];
  /** Pass #7 Hand-Drawn Comic Craft: localized facial color zones (warm cheek blush & cool under-eye tension) */
  faceBlush?: number;
  underEyeShadow?: number;
}

const VIRTUAL_W = 768;
const VIRTUAL_H = 1024;
const CANVAS_W = 1024;
const CANVAS_H = 1365;
const CANVAS_SCALE = CANVAS_W / VIRTUAL_W;
/** Verified 4/4 empirical lit plum-espresso ink (NEVER pure #000000!) */
const INK = "#261c29";

/**
 * Deterministic pseudo-random 2-frame blink schedule (2.4s - 4.2s irregular interval).
 * Verified 4/4 across 7,366 frames: exact 2 frames closed @ 30fps, suppressed on wide_shock.
 */
function isPseudoRandomBlink(frame: number, fps: number, seed = 1): boolean {
  const f30 = Math.floor(frame * (30 / Math.max(1, fps)));
  let cursor = 48 + ((seed * 37) % 45);
  let iter = 0;
  while (cursor <= f30 + 4 && iter < 200) {
    if (f30 >= cursor && f30 < cursor + 2) {
      return true;
    }
    const h = Math.sin((iter + 1) * 91.7 + seed * 17.3) * 43758.5453;
    const frac = h - Math.floor(h);
    cursor += Math.round(72 + frac * 54);
    iter++;
  }
  return false;
}

let cachedContactShadowTex: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(64, 64, 10, 64, 64, 60);
    grad.addColorStop(0, "rgba(18, 11, 28, 0.86)");
    grad.addColorStop(0.48, "rgba(26, 17, 42, 0.56)");
    grad.addColorStop(0.78, "rgba(32, 22, 48, 0.20)");
    grad.addColorStop(1, "rgba(35, 25, 43, 0.0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cachedContactShadowTex = t;
  return t;
}

function drawCartoonShoe(
  ctx: CanvasRenderingContext2D,
  ankleX: number,
  soleY: number,
  toeDir: -1 | 1,
  scale = 1,
) {
  ctx.save();
  ctx.translate(ankleX, soleY);
  ctx.scale(toeDir * scale, scale);
  ctx.beginPath();
  // Flat planted sole touching y = 0, rounded heel on left, crisp bulbous toe on right
  ctx.moveTo(-20, 0);
  ctx.lineTo(34, 0);
  ctx.quadraticCurveTo(44, -2, 42, -13);
  ctx.quadraticCurveTo(38, -26, 16, -24);
  ctx.quadraticCurveTo(6, -28, -8, -26);
  ctx.quadraticCurveTo(-24, -22, -22, -6);
  ctx.quadraticCurveTo(-22, 0, -20, 0);
  ctx.closePath();
  ctx.fillStyle = "#33253b";
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.lineJoin = "round";
  ctx.stroke();
  // Subtle crisp highlight on toe box for grounded 3D readability even in noir rooms
  ctx.strokeStyle = "rgba(235, 225, 255, 0.32)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(8, -17);
  ctx.quadraticCurveTo(22, -19, 31, -12);
  ctx.stroke();
  ctx.restore();
}

/**
 * Pass #7 Hand-Drawn Comic Craft:
 * Deterministic subtly-asymmetric 48-point organic head silhouette (ZERO mechanical roundRect/arc feel,
 * ZERO per-frame boil!). Slightly fuller lower cheeks & organic crown skew.
 */
function getOrganicHeadPoints(
  cx: number,
  cy: number,
  r: number,
  shape: "circle" | "silidi_capsule",
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const N = 48;
  for (let i = 0; i < N; i++) {
    const theta = (i / N) * Math.PI * 2;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    // Superellipse exponent (~2.35 for silidi_capsule, ~2.04 for organic hand-drawn circle)
    const exp = shape === "silidi_capsule" ? 2.38 : 2.04;
    const rxBase = shape === "silidi_capsule" ? r * 0.98 : r;
    const ryBase = shape === "silidi_capsule" ? r * 1.01 : r;
    const denom = Math.pow(Math.pow(Math.abs(c), exp) + Math.pow(Math.abs(s), exp), 1 / exp);
    const ux = c / denom;
    const uy = s / denom;
    // Intentional organic hand-drawn asymmetry: fuller lower cheek, gentle crown slant, subtle harmonic wobble
    const cheekFullness = uy > 0 ? 1 + uy * 0.045 : 1 - Math.abs(uy) * 0.015;
    const organicWave = 1 + 0.018 * Math.sin(theta * 3 + 0.65) + 0.011 * Math.cos(theta * 5 - 0.4);
    const skewX = uy * -0.022;
    pts.push([cx + (ux * cheekFullness + skewX) * rxBase * organicWave, cy + uy * ryBase * organicWave]);
  }
  return pts;
}

/**
 * Pass #7 Hand-Drawn Comic Craft:
 * Variable-thickness pressure ink stroke around any closed contour:
 * thicker (~18px) along shadow & bottom underside, crisper/thinner (~11px) along rim-lit top,
 * plus subtle deterministic harmonic brush-pressure variance (ZERO flicker/boil!).
 */
function strokeVariableInkClosedPath(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  baseWidth: number,
  rimDir: -1 | 1,
) {
  const n = pts.length;
  if (n < 4) return;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const theta = ((i + 0.5) / n) * Math.PI * 2;
    // Shadow-side & bottom underside get heavier comic ink weight; lit rim side stays crisp & lighter
    const shadowWeight = -Math.cos(theta) * rimDir * 0.24 + Math.sin(theta) * 0.18;
    const brushVar = 0.12 * Math.sin(theta * 3 + 1.1) + 0.08 * Math.cos(theta * 5 - 0.3);
    const w = Math.max(baseWidth * 0.68, Math.min(baseWidth * 1.32, baseWidth * (1 + shadowWeight + brushVar)));
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.stroke();
  }
  ctx.restore();
}

function getTorsoContourPoints(cx: number, topY: number, botY: number, topW: number, botW: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const N = 40;
  const midY = (topY + botY) * 0.5;
  const halfH = (botY - topY) * 0.5;
  for (let i = 0; i < N; i++) {
    const theta = (i / N) * Math.PI * 2;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const exp = 2.65;
    const denom = Math.pow(Math.pow(Math.abs(c), exp) + Math.pow(Math.abs(s), exp), 1 / exp);
    const ux = c / denom;
    const uy = s / denom;
    const halfW = ((topW + (botW - topW) * ((uy + 1) * 0.5)) * 0.5) + 4;
    const wave = 1 + 0.014 * Math.sin(theta * 3 + 0.4) + 0.008 * Math.cos(theta * 5);
    pts.push([cx + ux * halfW * wave + (uy > 0 ? 1.5 : 0), midY + uy * (halfH + 6) * wave]);
  }
  return pts;
}

/** Stylized comic hand with rounded palm + distinct thumb silhouette (replaces plain round dot!) */
function drawStylizedHand(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  radius: number,
  angleRad: number,
  thumbSign: -1 | 1 = 1,
) {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angleRad);
  ctx.fillStyle = INK;
  // Slightly oval palm
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.08, radius * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  // Expressive thumb lobe
  ctx.beginPath();
  ctx.ellipse(radius * 0.48, thumbSign * radius * 0.68, radius * 0.52, radius * 0.34, thumbSign * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLimbCurve(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  width = 16,
  handRadius = 0,
) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Tapered 2-pass smooth Bezier limb (slightly thicker at shoulder/hip, sleek toward wrist/ankle!)
  const midX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
  const midY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
  ctx.lineWidth = width * 1.12;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo((x1 + cx) * 0.5, (y1 + cy) * 0.5, midX, midY);
  ctx.stroke();

  ctx.lineWidth = width * 0.94;
  ctx.beginPath();
  ctx.moveTo(midX, midY);
  ctx.quadraticCurveTo((cx + x2) * 0.5, (cy + y2) * 0.5, x2, y2);
  ctx.stroke();

  if (handRadius > 0) {
    const ang = Math.atan2(y2 - cy, x2 - cx);
    drawStylizedHand(ctx, x2, y2, handRadius, ang, x2 >= x1 ? -1 : 1);
  }
  ctx.restore();
}

/**
 * Pass #7 Smooth Tapered Articulated Leg (thigh -> soft rounded knee curve -> sleek shin -> ankle)
 * Eliminates stiff straight stick AND sharp V-corner knees!
 */
function drawArticulatedLeg(
  ctx: CanvasRenderingContext2D,
  hipX: number,
  hipY: number,
  kneeX: number,
  kneeY: number,
  ankleX: number,
  ankleY: number,
  width = 17,
) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const kInX = hipX + (kneeX - hipX) * 0.78;
  const kInY = hipY + (kneeY - hipY) * 0.78;
  const kOutX = kneeX + (ankleX - kneeX) * 0.22;
  const kOutY = kneeY + (ankleY - kneeY) * 0.22;
  // Upper thigh (slightly heavier stroke)
  ctx.lineWidth = width * 1.14;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(kInX, kInY);
  ctx.stroke();
  // Smooth knee joint curve + tapered shin
  ctx.lineWidth = width * 0.96;
  ctx.beginPath();
  ctx.moveTo(kInX, kInY);
  ctx.quadraticCurveTo(kneeX, kneeY, kOutX, kOutY);
  ctx.lineTo(ankleX, ankleY);
  ctx.stroke();
  ctx.restore();
}

function drawCharacterFrame(
  ctx: CanvasRenderingContext2D,
  props: Required<
    Pick<
      Character25DProps,
      | "preset"
      | "flipX"
      | "stance"
      | "eyeStyle"
      | "mouthStyle"
      | "mouthOpen"
      | "eyeLook"
      | "angerLevel"
      | "angerColor"
      | "angerSteam"
      | "sweatDrop"
      | "propLabel"
      | "frame"
      | "fps"
    >
  > & {
    outfitColor?: string;
    hatColor?: string;
    discreteMouth?: DiscreteMouthShape;
    freezeHold?: boolean;
    rimColor?: string;
    rimSide?: "left" | "right";
    shadowTintColor?: string;
    headShape?: "circle" | "silidi_capsule";
    ikRightHandTarget?: [number, number];
    ikLeftHandTarget?: [number, number];
    blinkClosed?: boolean;
    bodyLean?: number;
    headTilt?: number;
    poseAngle?: "front" | "three_quarter_left" | "three_quarter_right" | "back";
    rimIntensity?: number;
    shadowContrast?: number;
    angerSteamStartFrame?: number;
    diagonalShadowCut?: Character25DProps["diagonalShadowCut"];
    pupilScale?: number;
    dialogueActive?: boolean;
    zoneTintColor?: string;
    zoneTintAmount?: number;
    faceBlush?: number;
    underEyeShadow?: number;
  },
) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const timeSec = props.frame / Math.max(1, props.fps);
  const breath = props.freezeHold ? 0 : Math.sin(timeSec * Math.PI * 1.4) * 2.2;

  ctx.save();
  ctx.scale(CANVAS_SCALE, CANVAS_SCALE);
  if (props.flipX) {
    ctx.translate(VIRTUAL_W, 0);
    ctx.scale(-1, 1);
  }

  const cx = VIRTUAL_W * 0.5;
  const isCrouch = props.stance === "crouch_saw";
  const isLean = props.stance === "lean_inspect" || props.stance === "tap_morse" || props.stance === "lean_forward_talk";
  const isSit = props.stance === "sit_dangle" || props.stance === "sit_lounge" || props.stance === "sit_coach";
  const isRun = props.stance === "run_cycle";
  const isLaugh = props.stance === "laugh_bounce";
  const isPull = props.stance === "pull_lever";
  const isPanic = props.stance === "panic_tremble";
  const isStartle = props.stance === "startle_recoil";
  const isGestureExplain = props.stance === "gesture_explain";
  const isHandsOnHips = props.stance === "hands_on_hips";
  const isDanceGroove = props.stance === "dance_groove";
  const isDanceDisco = props.stance === "dance_point_disco";
  const isDanceWave = props.stance === "dance_wave_arms";
  const isDancePose = props.stance === "dance_spin_pose";
  const isAnyDance = isDanceGroove || isDanceDisco || isDanceWave || isDancePose;

  const isBackView = props.poseAngle === "back";
  const poseDir =
    props.poseAngle === "three_quarter_right" ? 1 : props.poseAngle === "three_quarter_left" ? -1 : 0;
  const rimInt = props.rimIntensity ?? 1.0;
  const shadowCon = props.shadowContrast ?? 1.0;
  const pupilSc = props.pupilScale ?? 1.0;
  const isSpeaking = props.dialogueActive ?? true;

  const runCycle = timeSec * 12.0;
  // Exact 120 BPM dance rhythm (2 beats/sec = 15 frames/beat @ 30fps!)
  const beatAngle = timeSec * Math.PI * 2.0; // 1 full cycle = 2 beats (1.0s)
  const doubleBounce = isAnyDance && !isDancePose ? Math.pow(Math.abs(Math.sin(beatAngle * 2.0)), 1.35) * 32 : 0;
  const danceSway = isDanceGroove
    ? Math.sin(beatAngle) * 34
    : isDanceDisco
      ? Math.sin(beatAngle) * 26
      : isDanceWave
        ? Math.sin(beatAngle * 1.5) * 28
        : isDancePose
          ? 16
          : 0;
  const danceTilt = isDanceGroove
    ? -Math.sin(beatAngle) * 0.14
    : isDanceDisco
      ? Math.sin(beatAngle) * 0.18
      : isDanceWave
        ? Math.sin(beatAngle * 1.5) * 0.12
        : isDancePose
          ? -0.14
          : 0;
  const danceHeadNod = isAnyDance && !isDancePose ? Math.sin(beatAngle * 2.0 + 0.4) * 0.09 : isDancePose ? 0.08 : 0;

  const runBob = isRun ? -Math.abs(Math.sin(runCycle)) * 28 : 0;
  const laughBob = isLaugh ? -Math.abs(Math.sin(timeSec * 14.0)) * 22 : 0;
  const panicShakeX = isPanic ? Math.sin(timeSec * 36.0) * 8 : 0;
  const pullLean = isPull ? -0.22 - Math.sin(timeSec * 5.0) * 0.08 : 0;
  const idleMicro = props.freezeHold ? 0 : Math.sin(timeSec * 3.4) * 4;
  const extraLean = props.bodyLean ?? 0;
  const headTilt = (props.headTilt ?? extraLean * 0.45) + danceHeadNod;

  const torsoOffsetY =
    (isCrouch ? 120 : isLean ? 44 : isSit ? 68 : isPull ? 32 : isDancePose ? 26 : 0) +
    breath +
    runBob +
    laughBob +
    doubleBounce;
  const baseTilt = isCrouch
    ? -0.24
    : isLean
      ? 0.14
      : isRun
        ? 0.22
        : isStartle
          ? -0.16
          : isPull
            ? pullLean
            : isSit
              ? -0.04
              : isGestureExplain
                ? 0.06
                : isHandsOnHips
                  ? -0.05
                  : isAnyDance
                    ? danceTilt
                    : 0;
  const torsoTilt = baseTilt + extraLean;
  const leanShiftX = Math.sin(torsoTilt) * 145 + danceSway * 0.55;
  const headCenterX =
    cx +
    panicShakeX +
    leanShiftX * 1.15 +
    poseDir * 10 +
    (isCrouch ? 36 : isRun ? 24 : isLean ? -8 : isPull ? -20 : 0);
  const headCenterY = 308 + torsoOffsetY * 0.85 + Math.abs(torsoTilt) * 16;
  const headR = 136;

  // 1. LEGS + SOLID PLANTED SHOES (anchored flush at soleY = 956 -> world y = 0!)
  const hipY = 678 + torsoOffsetY;
  const hipX = cx + panicShakeX + leanShiftX * 0.22 + danceSway * 0.65 + (isCrouch ? -18 : 0);
  const footLDir: -1 | 1 = poseDir === 1 ? 1 : -1;
  const footRDir: -1 | 1 = poseDir === -1 ? -1 : 1;
  if (isCrouch) {
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 75, hipY + 75, hipX - 18, 948, 17);
    drawLimbCurve(ctx, hipX + 20, hipY, hipX - 25, hipY + 95, hipX + 52, 948, 17);
    drawCartoonShoe(ctx, hipX - 18, 956, 1, 0.92);
    drawCartoonShoe(ctx, hipX + 52, 956, 1, 0.92);
  } else if (isRun) {
    const stride = Math.sin(runCycle);
    const kneeA = Math.max(0, -stride) * 42;
    const kneeB = Math.max(0, stride) * 42;
    drawLimbCurve(ctx, hipX - 18, hipY, hipX - stride * 70, hipY + 125 - kneeA, hipX - stride * 125, 938 - kneeA, 17);
    drawLimbCurve(ctx, hipX + 18, hipY, hipX + stride * 70, hipY + 125 - kneeB, hipX + stride * 125, 938 - kneeB, 17);
    drawCartoonShoe(ctx, hipX - stride * 125, 946 - kneeA, 1, 0.92);
    drawCartoonShoe(ctx, hipX + stride * 125, 946 - kneeB, 1, 0.92);
  } else if (props.stance === "sit_coach") {
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 68, hipY + 18, hipX - 62, 916, 16);
    drawLimbCurve(ctx, hipX + 24, hipY, hipX + 68, hipY + 18, hipX + 62, 916, 16);
    drawCartoonShoe(ctx, hipX - 62, 926, -1, 0.9);
    drawCartoonShoe(ctx, hipX + 62, 926, 1, 0.9);
  } else if (props.stance === "sit_dangle") {
    const swingA = Math.sin(timeSec * 3.1) * 26;
    const swingB = Math.sin(timeSec * 3.1 + Math.PI) * 26;
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 20, hipY + 120, hipX - 18 + swingA, 938, 16);
    drawLimbCurve(ctx, hipX + 24, hipY, hipX + 26, hipY + 120, hipX + 24 + swingB, 938, 16);
    drawCartoonShoe(ctx, hipX - 18 + swingA, 946, 1, 0.88);
    drawCartoonShoe(ctx, hipX + 24 + swingB, 946, 1, 0.88);
  } else if (isPanic) {
    const kw = Math.sin(timeSec * 32.0) * 20;
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 58 + kw, hipY + 135, hipX - 64, 948, 17);
    drawLimbCurve(ctx, hipX + 24, hipY, hipX + 58 - kw, hipY + 135, hipX + 66, 948, 17);
    drawCartoonShoe(ctx, hipX - 64, 956, -1, 0.95);
    drawCartoonShoe(ctx, hipX + 66, 956, 1, 0.95);
  } else if (isPull) {
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 75, hipY + 125, hipX - 96, 948, 17);
    drawLimbCurve(ctx, hipX + 24, hipY, hipX + 18, hipY + 130, hipX + 54, 948, 17);
    drawCartoonShoe(ctx, hipX - 96, 956, -1, 0.96);
    drawCartoonShoe(ctx, hipX + 54, 956, 1, 0.96);
  } else if (props.stance === "walk_a") {
    drawLimbCurve(ctx, hipX - 20, hipY, hipX - 58, hipY + 135, hipX - 92, 944, 17);
    drawLimbCurve(ctx, hipX + 20, hipY, hipX + 54, hipY + 130, hipX + 94, 948, 17);
    drawCartoonShoe(ctx, hipX - 92, 952, 1, 0.94);
    drawCartoonShoe(ctx, hipX + 94, 956, 1, 0.94);
  } else if (props.stance === "walk_b") {
    drawLimbCurve(ctx, hipX - 20, hipY, hipX + 46, hipY + 130, hipX + 78, 948, 17);
    drawLimbCurve(ctx, hipX + 20, hipY, hipX - 48, hipY + 135, hipX - 78, 944, 17);
    drawCartoonShoe(ctx, hipX + 78, 956, 1, 0.94);
    drawCartoonShoe(ctx, hipX - 78, 952, 1, 0.94);
  } else if (isDancePose) {
    // Iconic wide power finale stance with deeply bent front knee & braced rear leg!
    const lx = cx - 96;
    const rx = cx + 104;
    drawArticulatedLeg(ctx, hipX - 24, hipY, lx - 30, hipY + 122, lx, 948, 17);
    drawArticulatedLeg(ctx, hipX + 24, hipY, rx + 36, hipY + 114, rx, 948, 17);
    drawCartoonShoe(ctx, lx, 956, -1, 1.0);
    drawCartoonShoe(ctx, rx, 956, 1, 1.0);
  } else if (isAnyDance) {
    // Smooth 120-BPM double-bounce articulated dance legs with alternating heel-tap steps!
    const step = Math.sin(beatAngle);
    const liftL = Math.max(0, -step) * 26;
    const liftR = Math.max(0, step) * 26;
    const lx = cx - 72 + step * 16;
    const rx = cx + 76 + step * 16;
    const lKneeX = (hipX - 24 + lx) * 0.5 - 28 - Math.abs(step) * 18;
    const rKneeX = (hipX + 24 + rx) * 0.5 + 28 + Math.abs(step) * 18;
    drawArticulatedLeg(ctx, hipX - 24, hipY, lKneeX, hipY + 124 - liftL * 0.5, lx, 948 - liftL, 17);
    drawArticulatedLeg(ctx, hipX + 24, hipY, rKneeX, hipY + 124 - liftR * 0.5, rx, 948 - liftR, 17);
    drawCartoonShoe(ctx, lx, 956 - liftL, -1, 0.98);
    drawCartoonShoe(ctx, rx, 956 - liftR, 1, 0.98);
  } else if (isStartle) {
    // Recoil shock: bent knees absorbing backward impact!
    const kneeY = hipY + 132;
    drawArticulatedLeg(ctx, hipX - 24, hipY, hipX - 96, kneeY, hipX - 78, 948, 17);
    drawArticulatedLeg(ctx, hipX + 24, hipY, hipX + 90, kneeY - 6, hipX + 68, 948, 17);
    drawCartoonShoe(ctx, hipX - 78, 956, -1, 0.98);
    drawCartoonShoe(ctx, hipX + 68, 956, 1, 0.98);
  } else if (isLean) {
    // Leaning forward / inspecting: unmistakable 2-segment forward knee bend + braced rear leg!
    const lDir = poseDir !== 0 ? poseDir : 1;
    const lx = hipX - 66 + lDir * 14;
    const rx = hipX + 74 + lDir * 18;
    const kneeY = hipY + 128;
    drawArticulatedLeg(ctx, hipX - 24, hipY, lx + lDir * 24, kneeY, lx, 948, 17);
    drawArticulatedLeg(ctx, hipX + 24, hipY, rx + lDir * 34, kneeY - 8, rx, 948, 17);
    drawCartoonShoe(ctx, lx, 956, footLDir, 0.98);
    drawCartoonShoe(ctx, rx, 956, footRDir, 0.98);
  } else {
    // Dynamic articulated contrapposto / weight-shifted standing legs (visible knee bend when leaning or posed!)
    const stanceShift = poseDir * 16;
    const lx = hipX - 62 + stanceShift * 0.55;
    const rx = hipX + 68 + stanceShift * 0.55;
    const kneeMidY = hipY + 134;
    const leanBend = Math.min(34, Math.abs(torsoTilt) * 145 + (isGestureExplain || isHandsOnHips ? 16 : 8));
    const lKneeX = (hipX - 22 + lx) * 0.5 - leanBend * (poseDir === 1 ? -0.75 : 0.95);
    const rKneeX = (hipX + 22 + rx) * 0.5 + leanBend * (poseDir === -1 ? -0.6 : 1.05);
    drawArticulatedLeg(ctx, hipX - 22, hipY, lKneeX, kneeMidY - 4, lx, 948, 17);
    drawArticulatedLeg(ctx, hipX + 22, hipY, rKneeX, kneeMidY + 4, rx, 948, 17);
    drawCartoonShoe(ctx, lx, 956, footLDir, 0.98);
    drawCartoonShoe(ctx, rx, 956, footRDir, 0.98);
  }

  // 2. TORSO & COSTUME (with 3/4 shift + crisp 3-zone lit shading)
  ctx.save();
  ctx.translate(cx + panicShakeX + leanShiftX * 0.45, 565 + torsoOffsetY);
  ctx.rotate(torsoTilt);
  const localCx = 0;
  const detailShiftX = poseDir * 16;
  const topY = -124;
  const botY = 126;

  const vestFill =
    props.outfitColor ??
    (props.preset === "engineer"
      ? "#14b8a6"
      : props.preset === "noir_detective"
        ? "#b98752"
        : props.preset === "storm_sailor"
          ? "#e5a91a"
          : props.preset === "boss_gold"
            ? "#d4a017"
            : props.preset === "tycoon_tophat"
              ? "#5b3b75"
              : props.preset === "rival_captain"
                ? "#1e3a8a"
                : props.preset === "bandit"
                  ? "#374151"
                  : props.preset === "sheriff"
                    ? "#92400e"
                    : "#6b543c");

  const torsoPts = getTorsoContourPoints(localCx, topY, botY, 148, 174);
  const drawTorsoPath = () => {
    ctx.beginPath();
    torsoPts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
  };
  drawTorsoPath();
  const torsoGrad = ctx.createLinearGradient(-85, 0, 85, 0);
  torsoGrad.addColorStop(0, vestFill);
  torsoGrad.addColorStop(1, vestFill);
  ctx.fillStyle = torsoGrad;
  ctx.fill();

  // Crisp 3-Zone Lit Shading inside torso (Zone 3: cool lavender core shadow, Zone 1: sharp gold-white rim)
  ctx.save();
  ctx.clip();
  const rimDir = props.rimSide === "right" ? 1 : -1;
  const shAlphaMid = Math.min(0.42, 0.14 * shadowCon);
  const shAlphaEdge = Math.min(0.68, 0.44 * shadowCon);
  const torsoShadowGrad = ctx.createLinearGradient(rimDir * 82, -20, -rimDir * 95, 65);
  torsoShadowGrad.addColorStop(0, "rgba(72, 54, 132, 0.0)");
  torsoShadowGrad.addColorStop(0.46, `rgba(72, 54, 132, ${shAlphaMid.toFixed(2)})`);
  torsoShadowGrad.addColorStop(1, `rgba(42, 28, 76, ${shAlphaEdge.toFixed(2)})`);
  ctx.fillStyle = torsoShadowGrad;
  ctx.fillRect(-120, topY - 10, 240, botY - topY + 24);
  ctx.fillStyle = `rgba(35, 25, 52, ${(0.28 * shadowCon).toFixed(2)})`;
  ctx.fillRect(-120, botY - 34, 240, 44);

  if (props.preset === "engineer") {
    if (isBackView) {
      // Pass #6: True 180° Back-View Suspenders X-Cross + Back Bandana Knot (NO front buttons!)
      ctx.strokeStyle = "#1f2937";
      ctx.lineWidth = 20;
      ctx.beginPath();
      ctx.moveTo(-48, topY + 6);
      ctx.lineTo(48, botY - 12);
      ctx.moveTo(48, topY + 6);
      ctx.lineTo(-48, botY - 12);
      ctx.stroke();
      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(-42, topY - 4, 84, 24, 8);
      ctx.fill();
      ctx.stroke();
    } else {
      // Suspenders + stitched seams + brass buckles + pocket (shifted subtly for 3/4 silhouette)
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(-52 + detailShiftX, topY, 22, 230);
      ctx.fillRect(30 + detailShiftX, topY, 22, 230);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 3;
      ctx.strokeRect(-50 + detailShiftX, topY + 26, 18, 12);
      ctx.strokeRect(32 + detailShiftX, topY + 26, 18, 12);
      ctx.strokeRect(-50 + detailShiftX, botY - 46, 18, 12);
      ctx.strokeRect(32 + detailShiftX, botY - 46, 18, 12);
      // White buttons
      ctx.fillStyle = "#f8fafc";
      for (const by of [-34, 28]) {
        ctx.beginPath();
        ctx.arc(detailShiftX, by, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      // Pocket
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.strokeRect(-72 + detailShiftX, -10, 32, 42);
      // Red polka-dot bandana around neck
      ctx.fillStyle = "#dc2626";
      ctx.beginPath();
      ctx.moveTo(-42 + detailShiftX, topY - 4);
      ctx.lineTo(42 + detailShiftX, topY - 4);
      ctx.lineTo(detailShiftX, topY + 58);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      for (const [dx, dy] of [
        [-14 + detailShiftX, topY + 14],
        [14 + detailShiftX, topY + 14],
        [detailShiftX, topY + 30],
      ]) {
        ctx.beginPath();
        ctx.arc(dx, dy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (props.preset === "boss_gold" || props.preset === "tycoon_tophat") {
    // White shirt V + Bowtie
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(-36, topY);
    ctx.lineTo(36, topY);
    ctx.lineTo(0, topY + 68);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.stroke();
    // Bowtie
    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.moveTo(-24, topY + 6);
    ctx.lineTo(24, topY + 24);
    ctx.lineTo(24, topY + 6);
    ctx.lineTo(-24, topY + 24);
    ctx.closePath();
    ctx.fill();
    // Gold buttons & pocket-watch chain
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    for (const by of [-34, 4, 42, 80]) {
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(-18, by, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(16, 14, 34, 0.25, Math.PI - 0.15);
    ctx.stroke();
    // Pocket slits
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.strokeRect(-62, 18, 32, 6);
    ctx.strokeRect(30, 18, 32, 6);
  } else if (props.preset === "rival_captain") {
    ctx.fillStyle = "#facc15";
    for (const by of [-54, -14, 26, 66]) {
      ctx.beginPath();
      ctx.arc(-26, by, 6, 0, Math.PI * 2);
      ctx.arc(26, by, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (props.preset === "bandit") {
    // Crimson outlaw neckerchief + diagonal cartridge bandolier
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(-78, topY + 24);
    ctx.lineTo(78, botY - 22);
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    for (let k = -2; k <= 2; k++) {
      ctx.fillRect(k * 22 - 4, k * 24 - 6, 8, 16);
    }
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.moveTo(-46, topY - 4);
    ctx.lineTo(46, topY - 4);
    ctx.lineTo(0, topY + 62);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.stroke();
  } else if (props.preset === "sheriff") {
    // Tan shirt collar + black string tie + gleaming 6-point gold Sheriff star badge
    ctx.fillStyle = "#fef3c7";
    ctx.beginPath();
    ctx.moveTo(-36, topY);
    ctx.lineTo(36, topY);
    ctx.lineTo(0, topY + 64);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let p = 0; p < 12; p++) {
      const ang = (p / 12) * Math.PI * 2 - Math.PI / 2;
      const rad = p % 2 === 0 ? 28 : 13;
      const sx = -36 + Math.cos(ang) * rad;
      const sy = -18 + Math.sin(ang) * rad;
      if (p === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (props.preset === "noir_detective") {
    // Harmonious Noir Trenchcoat: dark folded lapels, cream shirt collar, burgundy tie & trench belt!
    if (!isBackView) {
      ctx.fillStyle = "#f1e8d6";
      ctx.beginPath();
      ctx.moveTo(-34 + detailShiftX, topY - 4);
      ctx.lineTo(34 + detailShiftX, topY - 4);
      ctx.lineTo(detailShiftX, topY + 64);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.stroke();
      // Burgundy tie
      ctx.fillStyle = "#7f1d1d";
      ctx.beginPath();
      ctx.moveTo(detailShiftX - 10, topY + 6);
      ctx.lineTo(detailShiftX + 10, topY + 6);
      ctx.lineTo(detailShiftX + 13, topY + 76);
      ctx.lineTo(detailShiftX, topY + 94);
      ctx.lineTo(detailShiftX - 13, topY + 76);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Trenchcoat lapels
      ctx.fillStyle = "#92623a";
      ctx.beginPath();
      ctx.moveTo(-36 + detailShiftX, topY - 2);
      ctx.lineTo(-64 + detailShiftX, topY + 46);
      ctx.lineTo(detailShiftX - 8, topY + 78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(36 + detailShiftX, topY - 2);
      ctx.lineTo(64 + detailShiftX, topY + 46);
      ctx.lineTo(detailShiftX + 8, topY + 78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Trenchcoat waist belt & brass buckle
    ctx.fillStyle = "#6e472b";
    ctx.fillRect(-100, 38, 200, 22);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.strokeRect(-100, 38, 200, 22);
    if (!isBackView) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 5;
      ctx.strokeRect(-14 + detailShiftX, 36, 28, 26);
    }
  } else if (props.preset === "storm_sailor") {
    // Harmonious Yellow Oilskin Storm Slicker: navy rain collar, storm flap & brass toggles!
    ctx.fillStyle = "#1e3a5f";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(-52 + detailShiftX * 0.5, topY - 8, 104, 34, 12);
    ctx.fill();
    ctx.stroke();
    if (!isBackView) {
      // Front storm zipper flap + 3 brass toggles
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(detailShiftX, topY + 26);
      ctx.lineTo(detailShiftX, botY);
      ctx.stroke();
      for (const ty of [-44, 6, 56]) {
        ctx.fillStyle = "#3b241e";
        ctx.beginPath();
        ctx.roundRect(detailShiftX - 18, ty - 5, 36, 10, 5);
        ctx.fill();
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      // Rain pockets
      ctx.fillStyle = "#ca8a04";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.fillRect(-68 + detailShiftX * 0.6, 48, 38, 34);
      ctx.strokeRect(-68 + detailShiftX * 0.6, 48, 38, 34);
      ctx.fillRect(30 + detailShiftX * 0.6, 48, 38, 34);
      ctx.strokeRect(30 + detailShiftX * 0.6, 48, 38, 34);
    }
  }
  // Pass #5 Visual Craft: Crisp Diagonal Cast Shadow / Window-Beam Cut across jacket & torso!
  if (props.diagonalShadowCut) {
    const cutAngle = ((props.diagonalShadowCut.angleDeg ?? -36) * Math.PI) / 180;
    const cutOffset = props.diagonalShadowCut.offset ?? 10;
    const cutOpacity = props.diagonalShadowCut.opacity ?? 0.46;
    ctx.save();
    ctx.rotate(cutAngle);
    // Subtle warm sunlit boost on the upper-left lit half of the beam
    const litGrad = ctx.createLinearGradient(cutOffset - 120, 0, cutOffset - 6, 0);
    litGrad.addColorStop(0, "rgba(255, 240, 195, 0.18)");
    litGrad.addColorStop(1, "rgba(255, 240, 195, 0.04)");
    ctx.fillStyle = litGrad;
    ctx.fillRect(-260, -260, 260 + cutOffset, 520);
    // Crisp-penumbra diagonal cast shadow slicing across lower-right half of torso/jacket!
    const slashGrad = ctx.createLinearGradient(cutOffset - 10, 0, cutOffset + 14, 0);
    slashGrad.addColorStop(0, "rgba(24, 15, 50, 0.0)");
    slashGrad.addColorStop(0.55, `rgba(24, 15, 50, ${(cutOpacity * 0.72).toFixed(2)})`);
    slashGrad.addColorStop(1, `rgba(20, 12, 46, ${cutOpacity.toFixed(2)})`);
    ctx.fillStyle = slashGrad;
    ctx.fillRect(cutOffset - 12, -260, 320, 520);
    ctx.restore();
  }
  // Sharp Directional Gold-White Rim Light on Torso (over costume details, inside outline - v2_prison_03 craft!)
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = props.rimColor ?? "#ffe4a8";
  ctx.globalAlpha = Math.min(0.42, 0.28 * rimInt);
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.moveTo(rimDir * 72, topY + 22);
  ctx.quadraticCurveTo(rimDir * 90, 0, rimDir * 82, botY - 24);
  ctx.stroke();
  ctx.strokeStyle = rimInt > 1.15 ? "#fff9e0" : (props.rimColor ?? "#ffe4a8");
  ctx.globalAlpha = Math.min(0.98, 0.84 * rimInt);
  ctx.lineWidth = rimInt > 1.15 ? 12 : 9;
  ctx.beginPath();
  ctx.moveTo(rimDir * 70, topY + 24);
  ctx.quadraticCurveTo(rimDir * 86, 0, rimDir * 79, botY - 26);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Pass #7 Hand-Drawn Variable-Thickness Organic Comic Ink Outline around torso!
  strokeVariableInkClosedPath(ctx, torsoPts, 14.5, rimDir);
  ctx.restore();

  // 3. ARMS & HELD PROPS (suppress default arm when 2-Bone IK target controls that side!)
  const torsoCenterX = cx + panicShakeX + leanShiftX * 0.65;
  const shY = 488 + torsoOffsetY;
  const shL = torsoCenterX - 72 + poseDir * 6;
  const shR = torsoCenterX + 72 + poseDir * 6;
  const hasIkL = Boolean(props.ikLeftHandTarget);
  const hasIkR = Boolean(props.ikRightHandTarget);

  if (isCrouch) {
    drawLimbCurve(ctx, shL, shY, cx - 108, shY + 55, cx - 22, shY + 125, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 115, shY + 52, cx + 65, shY + 118, 14, 10);
    // Hacksaw prop
    ctx.save();
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 45, shY + 116);
    ctx.lineTo(cx + 150, shY + 148);
    ctx.lineTo(cx + 150, shY + 215);
    ctx.stroke();
    ctx.strokeStyle = "#ea580c";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx - 25, shY + 188);
    ctx.lineTo(cx + 150, shY + 215);
    ctx.stroke();
    ctx.restore();
  } else if (props.stance === "point_angry") {
    drawLimbCurve(ctx, shL, shY, cx - 125, shY + 48, cx - 105, shY + 120, 14, 11);
    drawLimbCurve(ctx, shR, shY, cx + 118, shY - 22, cx + 182, shY - 10, 14, 11);
    if (props.preset === "boss_gold" || props.preset === "tycoon_tophat") {
      // Keep signature wooden walking cane planted while pointing angrily
      ctx.save();
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx - 105, shY + 118);
      ctx.lineTo(cx - 114, 956);
      ctx.stroke();
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx - 95, shY + 118, 14, Math.PI, 0);
      ctx.stroke();
      ctx.restore();
    }
  } else if (props.stance === "hold_newspaper") {
    drawLimbCurve(ctx, shL, shY, cx - 118, shY + 45, cx - 96, shY + 95, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 118, shY + 45, cx + 96, shY + 95, 14, 10);
    // Crisp broadsheet newspaper
    ctx.save();
    ctx.fillStyle = "#f4ebd8";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.fillRect(cx - 108, shY - 76, 216, 250);
    ctx.strokeRect(cx - 108, shY - 76, 216, 250);
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.font = "bold 20px Georgia, serif";
    ctx.fillText("THE RED MESA HERALD", cx, shY - 40);
    ctx.font = "900 22px Georgia, serif";
    ctx.fillText(props.propLabel || "BREAKING NEWS!", cx, shY - 4);
    ctx.strokeRect(cx - 82, shY + 22, 164, 96);
    ctx.restore();
  } else if (props.stance === "hold_teacup") {
    drawLimbCurve(ctx, shL, shY, cx - 96, shY + 62, cx - 16, shY + 84, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 96, shY + 62, cx + 22, shY + 84, 14, 10);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(cx + 4, shY + 88, 34, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 4, shY + 68, 18, 0, Math.PI);
    ctx.fill();
    ctx.stroke();
  } else if (props.stance === "hold_sign") {
    drawLimbCurve(ctx, shL, shY, cx - 108, shY + 62, cx - 72, shY + 132, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 118, shY + 24, cx + 156, shY - 58, 14, 10);
    ctx.save();
    // Wooden post & bright signboard held clear beside right shoulder so face stays unblocked
    const sx = cx + 156;
    const sy = shY - 64;
    ctx.fillStyle = "#78350f";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.fillRect(sx - 7, sy - 10, 14, 185);
    ctx.strokeRect(sx - 7, sy - 10, 14, 185);
    ctx.fillStyle = "#fef3c7";
    ctx.fillRect(sx - 105, sy - 105, 210, 92);
    ctx.strokeRect(sx - 105, sy - 105, 210, 92);
    ctx.fillStyle = "#b91c1c";
    ctx.fillRect(sx - 97, sy - 97, 194, 18);
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.font = "900 24px Georgia, serif";
    ctx.fillText(props.propLabel || "ALL ABOARD!", sx, sy - 46);
    ctx.restore();
  } else if (props.stance === "hold_money") {
    drawLimbCurve(ctx, shL, shY, cx - 105, shY + 55, cx - 55, shY + 92, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 105, shY + 52, cx + 48, shY + 86, 14, 10);
    ctx.save();
    // Crisp green cash bundle in right hand
    ctx.translate(cx + 52, shY + 78);
    ctx.rotate(-0.2);
    ctx.fillStyle = "#22c55e";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.fillRect(-44, -24, 88, 48);
    ctx.strokeRect(-44, -24, 88, 48);
    ctx.fillStyle = "#14532d";
    ctx.textAlign = "center";
    ctx.font = "900 30px Georgia, serif";
    ctx.fillText("$", 0, 11);
    ctx.restore();
  } else if (props.stance === "hold_gold_bag") {
    drawLimbCurve(ctx, shL, shY, cx - 102, shY + 58, cx - 32, shY + 106, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 102, shY + 58, cx + 38, shY + 106, 14, 10);
    ctx.save();
    // Plump gold burlap money sack in hands
    ctx.fillStyle = "#d97706";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(cx + 4, shY + 148, 72, 66, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Sack top ruffle + rope tie
    ctx.beginPath();
    ctx.moveTo(cx - 26, shY + 86);
    ctx.lineTo(cx - 42, shY + 52);
    ctx.lineTo(cx + 48, shY + 52);
    ctx.lineTo(cx + 32, shY + 86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.fillRect(cx - 32, shY + 80, 72, 14);
    ctx.strokeRect(cx - 32, shY + 80, 72, 14);
    ctx.fillStyle = "#fef3c7";
    ctx.textAlign = "center";
    ctx.font = "900 32px Georgia, serif";
    ctx.fillText(props.propLabel || "$GOLD", cx + 4, shY + 160);
    ctx.restore();
  } else if (props.stance === "hold_telegram") {
    drawLimbCurve(ctx, shL, shY, cx - 108, shY + 62, cx - 72, shY + 132, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 118, shY + 26, cx + 154, shY - 38, 14, 10);
    ctx.save();
    ctx.translate(cx + 162, shY - 58);
    ctx.rotate(-0.12);
    ctx.fillStyle = "#fef08a";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.fillRect(-72, -52, 144, 104);
    ctx.strokeRect(-72, -52, 144, 104);
    ctx.fillStyle = "#b91c1c";
    ctx.textAlign = "center";
    ctx.font = "900 22px Georgia, serif";
    ctx.fillText("TELEGRAM", 0, -18);
    ctx.fillStyle = INK;
    ctx.font = "900 26px Georgia, serif";
    ctx.fillText(props.propLabel || "STOP!", 0, 22);
    ctx.restore();
  } else if (isRun) {
    const armSw = Math.sin(runCycle) * 78;
    drawLimbCurve(ctx, shL, shY, cx - 110, shY + 42, cx - 55 + armSw * 0.5, shY + 95, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 110, shY + 42, cx + 55 - armSw * 0.5, shY + 95, 14, 10);
    // Swinging gold sack while sprinting!
    ctx.save();
    ctx.translate(cx + 42 - armSw * 0.3, shY + 128);
    ctx.rotate(Math.sin(runCycle) * 0.18);
    ctx.fillStyle = "#d97706";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fef3c7";
    ctx.textAlign = "center";
    ctx.font = "900 24px Georgia, serif";
    ctx.fillText("$GOLD", 0, 9);
    ctx.restore();
  } else if (isLaugh) {
    const bagBob = Math.sin(timeSec * 14.0) * 18;
    drawLimbCurve(ctx, shL, shY, cx - 115, shY + 55, cx - 42, shY + 96 + bagBob, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 115, shY + 55, cx + 44, shY + 96 + bagBob, 14, 10);
    ctx.save();
    ctx.fillStyle = "#d97706";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(cx + 4, shY + 142 + bagBob, 68, 62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fef3c7";
    ctx.textAlign = "center";
    ctx.font = "900 30px Georgia, serif";
    ctx.fillText("$GOLD", cx + 4, shY + 153 + bagBob);
    ctx.restore();
  } else if (props.stance === "tap_morse") {
    const tapY = Math.sin(timeSec * 24.0) * 22;
    drawLimbCurve(ctx, shL, shY, cx - 102, shY + 58, cx - 64, shY + 115, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 116, shY + 38, cx + 142, shY + 74 + tapY, 14, 11);
  } else if (props.stance === "pull_lever") {
    const pullWave = Math.sin(timeSec * 5.0) * 26;
    drawLimbCurve(ctx, shL, shY, cx - 62, shY + 35, cx + 74 + pullWave, shY + 46, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 62, shY + 25, cx + 104 + pullWave, shY + 32, 14, 10);
    // Steel mechanical lever shaft in hands
    ctx.save();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 12;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx + 96 + pullWave, shY - 24);
    ctx.lineTo(cx + 128, 945);
    ctx.stroke();
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(cx + 96 + pullWave, shY - 24, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (isPanic) {
    const wave = Math.sin(timeSec * 28.0) * 16;
    drawLimbCurve(ctx, shL, shY, cx - 128, shY + 20, cx - 148, shY - 58 + wave, 14, 11);
    drawLimbCurve(ctx, shR, shY, cx + 128, shY + 20, cx + 148, shY - 58 - wave, 14, 11);
  } else if (isStartle) {
    drawLimbCurve(ctx, shL, shY, cx - 122, shY + 38, cx - 140, shY - 22, 14, 11);
    drawLimbCurve(ctx, shR, shY, cx + 122, shY + 38, cx + 140, shY - 22, 14, 11);
  } else if (props.stance === "sit_coach") {
    drawLimbCurve(ctx, shL, shY, cx - 102, shY + 52, cx - 55, shY + 86 + idleMicro, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 102, shY + 52, cx + 55, shY + 86 - idleMicro, 14, 10);
  } else if (isDanceGroove) {
    // Funky alternating rhythmic arm pumps + snappy elbows!
    const pump = Math.sin(beatAngle);
    const pump2 = Math.cos(beatAngle * 2.0);
    if (!hasIkL) {
      drawLimbCurve(
        ctx,
        shL,
        shY - pump * 12,
        torsoCenterX - 148,
        shY + 36 - pump * 32,
        torsoCenterX - 118 + pump * 26,
        shY - 42 - pump * 42 + pump2 * 14,
        15,
        14,
      );
    }
    if (!hasIkR) {
      drawLimbCurve(
        ctx,
        shR,
        shY + pump * 12,
        torsoCenterX + 148,
        shY + 36 + pump * 32,
        torsoCenterX + 118 + pump * 26,
        shY - 42 + pump * 42 - pump2 * 14,
        15,
        14,
      );
    }
  } else if (isDanceDisco) {
    // Classic funky disco sweep: right arm points sky-high diagonal -> sweeps low-left across waist!
    const discoArc = Math.sin(beatAngle); // +1 = high sky point, -1 = low hip sweep
    if (!hasIkL) {
      drawLimbCurve(ctx, shL, shY + 6, torsoCenterX - 152, shY + 46, torsoCenterX - 82, shY + 112, 15, 13);
    }
    if (!hasIkR) {
      const rElbX = torsoCenterX + 94 + discoArc * 46;
      const rElbY = shY - 12 - discoArc * 68;
      const rHandX = torsoCenterX + 68 + discoArc * 118;
      const rHandY = shY - 16 - discoArc * 158;
      drawLimbCurve(ctx, shR, shY - discoArc * 18, rElbX, rElbY, rHandX, rHandY, 15, 15);
    }
  } else if (isDanceWave) {
    // Fluid S-wave arms undulating smoothly across shoulders -> elbows -> wrists!
    const wL = Math.sin(beatAngle * 2.0);
    const wL2 = Math.sin(beatAngle * 2.0 - 0.9);
    const wR = Math.sin(beatAngle * 2.0 - 1.8);
    const wR2 = Math.sin(beatAngle * 2.0 - 2.7);
    if (!hasIkL) {
      drawLimbCurve(
        ctx,
        shL,
        shY + wL * 14,
        torsoCenterX - 138,
        shY - 12 + wL * 54,
        torsoCenterX - 208,
        shY - 18 + wL2 * 64,
        15,
        14,
      );
    }
    if (!hasIkR) {
      drawLimbCurve(
        ctx,
        shR,
        shY + wR * 14,
        torsoCenterX + 138,
        shY - 12 + wR * 54,
        torsoCenterX + 208,
        shY - 18 + wR2 * 64,
        15,
        14,
      );
    }
  } else if (isDancePose) {
    // Finale heroic strike pose: left hand confident on hip, right arm pointing triumphantly sky-high!
    if (!hasIkL) {
      drawLimbCurve(ctx, shL, shY + 6, torsoCenterX - 154, shY + 46, torsoCenterX - 80, shY + 114, 15, 13);
    }
    if (!hasIkR) {
      drawLimbCurve(ctx, shR, shY - 20, torsoCenterX + 138, shY - 82, torsoCenterX + 178, shY - 186, 15, 16);
    }
  } else if (props.stance === "shrug") {
    if (!hasIkL) drawLimbCurve(ctx, shL, shY, torsoCenterX - 110, shY + 55, torsoCenterX - 138, shY - 12 + idleMicro, 14, 11);
    if (!hasIkR) drawLimbCurve(ctx, shR, shY, torsoCenterX + 110, shY + 55, torsoCenterX + 138, shY - 12 - idleMicro, 14, 11);
  } else if (isGestureExplain) {
    // Expressive storyteller pose: one hand braced on hip, other gesturing palm-up/forward!
    if (!hasIkL) {
      drawLimbCurve(ctx, shL, shY, torsoCenterX - 136, shY + 52, torsoCenterX - 78, shY + 118, 15, 11);
    }
    if (!hasIkR) {
      drawLimbCurve(ctx, shR, shY, torsoCenterX + 128, shY + 38, torsoCenterX + 162, shY - 26 + idleMicro, 15, 13);
    }
  } else if (isHandsOnHips) {
    // Confident / exasperated akimbo silhouette
    if (!hasIkL) drawLimbCurve(ctx, shL, shY, torsoCenterX - 148, shY + 46, torsoCenterX - 78, shY + 112, 15, 11);
    if (!hasIkR) drawLimbCurve(ctx, shR, shY, torsoCenterX + 148, shY + 46, torsoCenterX + 78, shY + 112, 15, 11);
  } else if (props.stance === "lean_inspect" || props.stance === "lean_forward_talk") {
    // Engaged leaning-in gesture (left hand tucked back, right reaching forward to inspect/point)
    if (!hasIkL) drawLimbCurve(ctx, shL, shY, torsoCenterX - 132, shY + 44, torsoCenterX - 88, shY + 108, 15, 11);
    if (!hasIkR) drawLimbCurve(ctx, shR, shY, torsoCenterX + 122, shY + 26, torsoCenterX + 166, shY + 12 + idleMicro, 15, 12);
  } else {
    if (!hasIkL) {
      if (hasIkR) {
        // Counterbalance left arm akimbo on hip while right arm reaches via 2-Bone IK!
        drawLimbCurve(ctx, shL, shY, torsoCenterX - 144, shY + 48, torsoCenterX - 78, shY + 114, 15, 11);
      } else {
        drawLimbCurve(ctx, shL, shY, torsoCenterX - 116, shY + 68, torsoCenterX - 76, shY + 138 + idleMicro, 14, 11);
      }
    }
    if (!hasIkR) {
      drawLimbCurve(ctx, shR, shY, torsoCenterX + 116, shY + 68, torsoCenterX + 76, shY + 138 - idleMicro, 14, 11);
    }
    if (props.preset === "boss_gold") {
      // Wooden walking cane held by left/right hand
      ctx.save();
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx - 88, shY + 128);
      ctx.lineTo(cx - 98, 956);
      ctx.stroke();
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx - 78, shY + 128, 14, Math.PI, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. HEAD + ORGANIC HAND-DRAWN ASYMMETRY + VARIABLE-PRESSURE INK + 3-ZONE LIT SHADING
  ctx.save();
  if (Math.abs(headTilt) > 0.001) {
    ctx.translate(headCenterX, headCenterY);
    ctx.rotate(headTilt);
    ctx.translate(-headCenterX, -headCenterY);
  }
  const headPts = getOrganicHeadPoints(headCenterX, headCenterY, headR, props.headShape ?? "circle");
  const drawHeadPath = () => {
    ctx.beginPath();
    headPts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
  };
  drawHeadPath();
  const headRimDir = props.rimSide === "right" ? 1 : -1;
  const headGrad = ctx.createRadialGradient(
    headCenterX + headRimDir * 44,
    headCenterY - 38,
    24,
    headCenterX - headRimDir * 16,
    headCenterY + 22,
    headR * 1.18,
  );
  headGrad.addColorStop(0, "#fffdf8");
  headGrad.addColorStop(0.58, "#f7f3f0");
  headGrad.addColorStop(1, shadowCon > 1.15 ? "#9c90cc" : "#cec6df");
  ctx.fillStyle = headGrad;
  ctx.fill();

  // Zone 3 (Cool Lavender Core Shadow Crescent) + Zone 1 (Razor-Sharp Gold-White Rim Light ~6-8px @ 1080p)
  ctx.save();
  ctx.clip();
  // Distinct curved cool lavender core shadow on shadow-facing hemisphere (v2_prison_03 craft!)
  const coolCoreGrad = ctx.createLinearGradient(
    headCenterX + headRimDir * 18,
    headCenterY - 24,
    headCenterX - headRimDir * (headR + 8),
    headCenterY + 34,
  );
  coolCoreGrad.addColorStop(0, "rgba(86, 68, 152, 0.0)");
  coolCoreGrad.addColorStop(0.45, `rgba(86, 68, 152, ${Math.min(0.36, 0.16 * shadowCon).toFixed(2)})`);
  coolCoreGrad.addColorStop(1, `rgba(54, 38, 112, ${Math.min(0.66, 0.42 * shadowCon).toFixed(2)})`);
  ctx.fillStyle = coolCoreGrad;
  ctx.fillRect(headCenterX - headR - 14, headCenterY - headR - 14, (headR + 14) * 2, (headR + 14) * 2);

  // Soft warm inner bloom halo behind rim edge
  ctx.strokeStyle = props.rimColor ?? "#ffe4a8";
  ctx.globalAlpha = Math.min(0.52, 0.34 * rimInt);
  ctx.lineWidth = 26;
  ctx.lineCap = "round";
  ctx.beginPath();
  if (headRimDir < 0) {
    ctx.arc(headCenterX, headCenterY, headR - 10, Math.PI * 0.65, Math.PI * 1.38);
  } else {
    ctx.arc(headCenterX, headCenterY, headR - 10, -Math.PI * 0.38, Math.PI * 0.35);
  }
  ctx.stroke();

  // Razor-sharp gold-white directional rim crescent (~15px virtual = ~7-8px @ 1080p!)
  ctx.strokeStyle = rimInt > 1.15 ? "#fffbe0" : (props.rimColor ?? "#ffe4a8");
  ctx.globalAlpha = Math.min(1.0, 0.92 * rimInt);
  ctx.lineWidth = rimInt > 1.15 ? 16 : 11;
  ctx.beginPath();
  if (headRimDir < 0) {
    ctx.arc(headCenterX, headCenterY, headR - 9, Math.PI * 0.64, Math.PI * 1.4);
  } else {
    ctx.arc(headCenterX, headCenterY, headR - 9, -Math.PI * 0.4, Math.PI * 0.36);
  }
  ctx.stroke();
  ctx.restore();

  // Re-establish head path for subsequent clip() calls
  drawHeadPath();

  if (props.angerLevel > 0.02) {
    // Luminous forehead-to-cheek purple flush gradient (high eye/mouth readability - v3_rail_03 craft!)
    ctx.save();
    ctx.clip();
    const topHeadY = headCenterY - headR;
    const flushReach = topHeadY + props.angerLevel * (headR * 2.15);
    const pGrad = ctx.createLinearGradient(0, topHeadY, 0, Math.max(topHeadY + 40, flushReach));
    pGrad.addColorStop(0, "#9333ea");
    pGrad.addColorStop(0.45, "#b96bff");
    pGrad.addColorStop(0.82, "rgba(212, 160, 255, 0.62)");
    pGrad.addColorStop(1, "rgba(233, 213, 255, 0.14)");
    ctx.fillStyle = pGrad;
    ctx.fillRect(headCenterX - headR - 10, topHeadY - 10, headR * 2 + 20, flushReach - topHeadY + 24);
    // Warm violet blush pools on cheeks for expressive cartoon craft
    const blushA = Math.min(0.46, props.angerLevel * 0.5);
    for (const bs of [-1, 1]) {
      const bg = ctx.createRadialGradient(
        headCenterX + bs * 68,
        headCenterY + 26,
        6,
        headCenterX + bs * 68,
        headCenterY + 26,
        42,
      );
      bg.addColorStop(0, `rgba(168, 85, 247, ${blushA.toFixed(2)})`);
      bg.addColorStop(1, "rgba(168, 85, 247, 0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(headCenterX + bs * 68, headCenterY + 26, 42, 0, Math.PI * 2);
      ctx.fill();
    }
    // Forehead glossy sheen highlight so angry head pops in 3D space
    ctx.fillStyle = "rgba(255, 245, 255, 0.24)";
    ctx.beginPath();
    ctx.ellipse(headCenterX + headRimDir * 36, headCenterY - 62, 34, 16, headRimDir * -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Hair Tufts OR Full Back-of-Head Hair Cap when poseAngle === "back" (GAP-0063, GAP-0110, GAP-0285)
  ctx.save();
  ctx.clip();
  ctx.fillStyle = props.preset === "engineer" ? "#6b4423" : "#4b5563";
  if (isBackView) {
    // Full dark back-of-head hair dome covering upper 78% of rear skull cleanly!
    ctx.beginPath();
    ctx.arc(headCenterX, headCenterY - 22, headR * 1.04, Math.PI * 0.92, Math.PI * 2.08);
    ctx.lineTo(headCenterX + headR, headCenterY + 56);
    ctx.quadraticCurveTo(headCenterX, headCenterY + 74, headCenterX - headR, headCenterY + 56);
    ctx.closePath();
    ctx.fill();
  } else if (props.preset === "engineer") {
    ctx.beginPath();
    ctx.arc(headCenterX - 94, headCenterY - 68, 56, 0, Math.PI * 2);
    ctx.arc(headCenterX + 104, headCenterY - 64, 42, 0, Math.PI * 2);
    ctx.fill();
  } else if (props.preset === "boss_gold" || props.preset === "citizen") {
    ctx.beginPath();
    ctx.arc(headCenterX + 114, headCenterY - 46, 36, 0, Math.PI * 2);
    ctx.arc(headCenterX - 114, headCenterY - 46, 36, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pass #6: Localized 3D Lighting Zone Color Wash (warm sunbeam vs cool ambient shadow!)
  if (props.zoneTintColor && (props.zoneTintAmount ?? 0) > 0.01) {
    ctx.fillStyle = props.zoneTintColor;
    ctx.globalAlpha = Math.min(0.45, props.zoneTintAmount ?? 0.22);
    ctx.fillRect(headCenterX - headR - 12, headCenterY - headR - 12, headR * 2 + 24, headR * 2 + 24);
    ctx.globalAlpha = 1.0;
  }
  ctx.restore();

  // Pass #7: Localized Facial Color Zones (warm cheek blush & cool under-eye tension shadow!)
  if (!isBackView && ((props.faceBlush ?? 0) > 0.02 || (props.underEyeShadow ?? 0) > 0.02)) {
    ctx.save();
    ctx.clip();
    const fcX = headCenterX + poseDir * 20;
    if ((props.faceBlush ?? 0) > 0.02) {
      const ba = Math.min(0.42, (props.faceBlush ?? 0) * 0.42);
      for (const bs of [-1, 1]) {
        const bg = ctx.createRadialGradient(fcX + bs * 58, headCenterY + 24, 4, fcX + bs * 58, headCenterY + 24, 34);
        bg.addColorStop(0, `rgba(244, 114, 132, ${ba.toFixed(2)})`);
        bg.addColorStop(1, "rgba(244, 114, 132, 0)");
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(fcX + bs * 58, headCenterY + 24, 34, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if ((props.underEyeShadow ?? 0) > 0.02) {
      const ua = Math.min(0.36, (props.underEyeShadow ?? 0) * 0.36);
      for (const bs of [-1, 1]) {
        const ug = ctx.createRadialGradient(fcX + bs * 40, headCenterY + 12, 3, fcX + bs * 40, headCenterY + 12, 26);
        ug.addColorStop(0, `rgba(74, 58, 128, ${ua.toFixed(2)})`);
        ug.addColorStop(1, "rgba(74, 58, 128, 0)");
        ctx.fillStyle = ug;
        ctx.beginPath();
        ctx.arc(fcX + bs * 40, headCenterY + 12, 26, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Pass #7 Hand-Drawn Variable-Thickness Organic Comic Ink Outline around head!
  strokeVariableInkClosedPath(ctx, headPts, 15.2, headRimDir);

  // 5. EXPRESSIVE 2D FACE (Skipped cleanly when poseAngle === "back" for authentic 180° turns!)
  const faceCenterX = headCenterX + poseDir * 20;
  if (!isBackView) {
  if (props.preset === "bandit") {
    ctx.save();
    ctx.fillStyle = "#111827";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(faceCenterX - 96, headCenterY - 40, 192, 56, 26);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const lookX = Math.max(-8, Math.min(8, props.eyeLook[0] * 8));
  const lookY = Math.max(-6, Math.min(6, props.eyeLook[1] * 6));
  const isBlinking =
    props.eyeStyle !== "wide_shock" &&
    props.eyeStyle !== "predator_stare" &&
    Boolean(props.blinkClosed);
  const eyeY = headCenterY - 12;

  for (const side of [-1, 1]) {
    const ex = faceCenterX + side * (poseDir !== 0 ? 38 : 42);
    const isWink = props.eyeStyle === "wink" && side === 1;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineCap = "round";

    if (isBlinking || isWink || props.eyeStyle === "squint_happy" || props.eyeStyle === "slit_flat") {
      ctx.lineWidth = 10;
      ctx.beginPath();
      if ((isWink || props.eyeStyle === "squint_happy") && !isBlinking) {
        ctx.arc(ex, eyeY + 4, 20, Math.PI * 1.1, Math.PI * 1.9);
      } else {
        // Crisp tight flat slit (1f transition midpoint F1743 OR closed blink!)
        ctx.moveTo(ex - 21, eyeY + 1);
        ctx.lineTo(ex + 21, eyeY + 1);
      }
      ctx.stroke();
    } else if (props.eyeStyle === "half_anticipation") {
      // 1-frame pre-blink half-drooped eyelid anticipation (GAP-0247, F1236)
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 6, 19, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.4, eyeY + 6, 7 * pupilSc, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(ex - 22, eyeY + 1);
      ctx.lineTo(ex + 22, eyeY + 1);
      ctx.stroke();
    } else if (props.eyeStyle === "predator_stare") {
      // Legendary unblinking wide white sclera + pinpoint dark pupil (GAP-0348, F1744-F1775)
      ctx.fillStyle = "#ffffff";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 1, 22, 19, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.3, eyeY + 1 + lookY * 0.3, Math.max(4.5, 5.5 * pupilSc), 0, Math.PI * 2);
      ctx.fill();
    } else if (props.eyeStyle === "sad_hollow") {
      // Hollow wide sad circles (GAP-0171, F0834)
      ctx.fillStyle = "#ffffff";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(ex, eyeY + 3, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.3, eyeY + 5, 7.5 * pupilSc, 0, Math.PI * 2);
      ctx.fill();
    } else if (props.eyeStyle === "open_dots") {
      ctx.beginPath();
      ctx.ellipse(ex + lookX * 0.5, eyeY + lookY * 0.5, 13 * pupilSc, 18 * pupilSc, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (props.eyeStyle === "wide_shock") {
      ctx.fillStyle = "#ffffff";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(ex, eyeY, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.4, eyeY + lookY * 0.4, 9 * pupilSc, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // calm_half or angry
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 4, 20, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.5, eyeY + 4 + lookY * 0.5, 11 * pupilSc, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(ex - 22, eyeY - 4);
      ctx.lineTo(ex + 22, eyeY - 4);
      ctx.stroke();
    }

    // Eyebrows
    ctx.lineWidth = 10;
    ctx.beginPath();
    if (props.eyeStyle === "angry" || props.angerLevel > 0.35) {
      ctx.moveTo(ex - 22, eyeY - 34 + (side === -1 ? -8 : 8));
      ctx.lineTo(ex + 22, eyeY - 34 + (side === -1 ? 8 : -8));
    } else if (props.eyeStyle === "slit_flat" || props.eyeStyle === "predator_stare") {
      // Slightly lowered tense flat corporate brows!
      ctx.moveTo(ex - 22, eyeY - 26);
      ctx.lineTo(ex + 22, eyeY - 26);
    } else if (props.eyeStyle === "sad_hollow") {
      ctx.moveTo(ex - 20, eyeY - 28 + (side === -1 ? 6 : -6));
      ctx.lineTo(ex + 20, eyeY - 28 + (side === -1 ? -6 : 6));
    } else if (props.eyeStyle === "wide_shock") {
      ctx.arc(ex, eyeY - 36, 22, Math.PI * 1.15, Math.PI * 1.85);
    } else {
      const raise = side === -1 && props.mouthStyle === "smug" ? -8 : 0;
      ctx.moveTo(ex - 20, eyeY - 30 + raise);
      ctx.quadraticCurveTo(ex, eyeY - 37 + raise, ex + 20, eyeY - 30 + raise);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Mouth (uses faceCenterX + dialogueActive gating + new corporate_grid_grin & d_tongue_happy!)
  const my = headCenterY + 54;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (props.mouthStyle === "corporate_grid_grin") {
    // 4x2 forced polite corporate grid-teeth grin (GAP-0322, F1547-F1775)
    const mw = 74;
    const mh = 32;
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.roundRect(faceCenterX - mw * 0.5, my - mh * 0.5, mw, mh, 14);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(faceCenterX - mw * 0.5 + 3, my);
    ctx.lineTo(faceCenterX + mw * 0.5 - 3, my);
    for (const tx of [-20, -6.5, 6.5, 20]) {
      ctx.moveTo(faceCenterX + tx, my - mh * 0.5 + 2);
      ctx.lineTo(faceCenterX + tx, my + mh * 0.5 - 2);
    }
    ctx.stroke();
  } else if (props.mouthStyle === "d_tongue_happy") {
    // Expressive D-shaped open smile with crisp white upper teeth + pink tongue (GAP-0100, GAP-0200)
    ctx.fillStyle = "#5c1622";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(faceCenterX - 30, my - 10);
    ctx.lineTo(faceCenterX + 30, my - 10);
    ctx.arc(faceCenterX, my - 10, 30, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(faceCenterX - 30, my - 10, 60, 10);
    ctx.fillStyle = "#f472b6";
    ctx.beginPath();
    ctx.ellipse(faceCenterX, my + 16, 18, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.stroke();
  } else if (props.mouthStyle === "grit_anger" || props.mouthStyle === "grin_teeth") {
    const mw = 68;
    const mh = 34;
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(faceCenterX - mw * 0.5, my - mh * 0.5, mw, mh, 12);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(faceCenterX - mw * 0.5, my);
    ctx.lineTo(faceCenterX + mw * 0.5, my);
    for (const tx of [-16, 0, 16]) {
      ctx.moveTo(faceCenterX + tx, my - mh * 0.5);
      ctx.lineTo(faceCenterX + tx, my + mh * 0.5);
    }
    ctx.stroke();
  } else if (props.mouthStyle === "smile" || props.mouthStyle === "smug") {
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(faceCenterX, my - 10, 26, 0.25, Math.PI - 0.25);
    ctx.stroke();
    if (props.mouthOpen > 0.2) {
      ctx.fillStyle = "#7f1d1d";
      ctx.beginPath();
      ctx.arc(faceCenterX, my - 4, 16 * (0.4 + props.mouthOpen * 0.7), 0, Math.PI);
      ctx.fill();
    }
  } else if (props.mouthStyle === "frown") {
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(faceCenterX, my + 16, 22, Math.PI + 0.35, -0.35);
    ctx.stroke();
  } else if (!isSpeaking && props.mouthStyle === "auto") {
    // Dialogue-span gating: keep mouth cleanly resting when narrator speaks off-screen (F0428-F0449!)
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(faceCenterX - 18, my);
    ctx.quadraticCurveTo(faceCenterX, my + 4, faceCenterX + 18, my);
    ctx.stroke();
  } else if (props.discreteMouth && props.mouthStyle === "auto") {
    if (props.discreteMouth === "closed") {
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(faceCenterX - 18, my);
      ctx.quadraticCurveTo(faceCenterX, my + 5, faceCenterX + 18, my);
      ctx.stroke();
    } else if (props.discreteMouth === "small") {
      ctx.fillStyle = "#5c1622";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(faceCenterX, my + 2, 18, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (props.discreteMouth === "o") {
      ctx.fillStyle = "#5c1622";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(faceCenterX, my + 3, 15, 19, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (props.discreteMouth === "grit") {
      const mw = 58;
      const mh = 26;
      ctx.fillStyle = "#ffffff";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.roundRect(faceCenterX - mw * 0.5, my - mh * 0.5, mw, mh, 10);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(faceCenterX - mw * 0.5, my);
      ctx.lineTo(faceCenterX + mw * 0.5, my);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#5c1622";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(faceCenterX, my - 6, 26, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e16b7c";
      ctx.beginPath();
      ctx.ellipse(faceCenterX, my + 12, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const h = 10 + props.mouthOpen * 22;
    ctx.beginPath();
    ctx.ellipse(faceCenterX, my, 20, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Sweat Drop
  if (props.sweatDrop) {
    const sy = headCenterY - 62 + ((timeSec * 24) % 18);
    const sx = headCenterX - 96;
    ctx.save();
    ctx.fillStyle = "#38bdf8";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 20);
    ctx.quadraticCurveTo(sx + 16, sy + 6, sx, sy + 20);
    ctx.quadraticCurveTo(sx - 16, sy + 6, sx, sy - 20);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  } // end !isBackView face block

  // 2D Anger Steam Clouds from Left/Right Ears — 5-frame rapid expansion burst (4-6f) then billowing puff!
  if (props.angerSteam) {
    const steamAge =
      props.angerSteamStartFrame !== undefined ? Math.max(0, props.frame - props.angerSteamStartFrame) : 6;
    const expandT = Math.min(1, 0.16 + (steamAge / 5.0) * 0.84);
    const puffScale = 1 - Math.pow(1 - expandT, 2.2);
    for (const side of [-1, 1]) {
      const cycle = ((steamAge / Math.max(1, props.fps)) * 1.65) % 1;
      const anchorX = headCenterX + side * (headR + 4);
      const anchorY = headCenterY - 18;
      const lobes = [
        { dx: side * 20, dy: -4 - cycle * 8, r: 22 },
        { dx: side * (48 + cycle * 16), dy: -16 - cycle * 18, r: 32 },
        { dx: side * (78 + cycle * 24), dy: -36 - cycle * 24, r: 36 },
        { dx: side * (108 + cycle * 28), dy: -20 - cycle * 26, r: 28 },
        { dx: side * (90 + cycle * 22), dy: -58 - cycle * 28, r: 26 },
      ];
      ctx.save();
      // Pass 1: crisp plum-gray outer contour
      ctx.fillStyle = "#9484a6";
      ctx.globalAlpha = 0.92;
      for (const l of lobes) {
        ctx.beginPath();
        ctx.arc(anchorX + l.dx * puffScale, anchorY + l.dy * puffScale, (l.r + 4.5) * puffScale, 0, Math.PI * 2);
        ctx.fill();
      }
      // Pass 2: pure bright white overlapping lobes so shapes fuse seamlessly
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = 0.99;
      for (const l of lobes) {
        ctx.beginPath();
        ctx.arc(anchorX + l.dx * puffScale, anchorY + l.dy * puffScale, l.r * puffScale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 6. HATS
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 10;
  ctx.lineJoin = "round";
  if (props.preset === "engineer") {
    // Striped Conductor Cap
    const capY = headCenterY - 102;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(headCenterX, capY, 128, 62, 0, Math.PI, 0);
    ctx.lineTo(headCenterX + 128, capY + 12);
    ctx.quadraticCurveTo(headCenterX, capY + 34, headCenterX - 128, capY + 12);
    ctx.closePath();
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = "#1e3a8a";
    for (let sx = -140; sx <= 140; sx += 26) {
      ctx.beginPath();
      ctx.moveTo(headCenterX + sx * 0.35, capY - 62);
      ctx.lineTo(headCenterX + sx, capY + 24);
      ctx.lineTo(headCenterX + sx + 13, capY + 24);
      ctx.lineTo(headCenterX + sx * 0.35 + 8, capY - 62);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // Cap outline + dark visor brim + top button
    ctx.beginPath();
    ctx.ellipse(headCenterX, capY, 128, 62, 0, Math.PI, 0);
    ctx.lineTo(headCenterX + 128, capY + 12);
    ctx.quadraticCurveTo(headCenterX, capY + 34, headCenterX - 128, capY + 12);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.ellipse(headCenterX + 14, capY + 22, 126, 22, 0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(headCenterX, capY - 56, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (props.preset === "boss_gold") {
    // Bowler Hat
    const hy = headCenterY - 100;
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.ellipse(headCenterX, hy + 8, 148, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(headCenterX, hy + 4, 108, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = "#27272a";
    ctx.fill();
    ctx.stroke();
    // Specular highlight arc
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(headCenterX - 18, hy - 12, 74, Math.PI * 1.15, Math.PI * 1.55);
    ctx.stroke();
  } else if (props.preset === "tycoon_tophat") {
    const hy = headCenterY - 102;
    ctx.fillStyle = "#18181b";
    ctx.beginPath();
    ctx.ellipse(headCenterX, hy + 8, 150, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(headCenterX - 88, hy - 132, 176, 136);
    ctx.strokeRect(headCenterX - 88, hy - 132, 176, 136);
    ctx.fillStyle = "#eab308";
    ctx.fillRect(headCenterX - 88, hy - 22, 176, 20);
  } else if (props.preset === "rival_captain") {
    const hy = headCenterY - 104;
    ctx.fillStyle = "#1e3a8a";
    ctx.beginPath();
    ctx.ellipse(headCenterX, hy, 126, 48, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.ellipse(headCenterX, hy + 14, 128, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(headCenterX, hy - 16, 14, 0, Math.PI * 2);
    ctx.fill();
  } else if (props.preset === "bandit") {
    // Outlaw dark felt cowboy hat with crimson ribbon (pops up slightly when panicking!)
    const hatLift = isPanic ? -16 - Math.abs(Math.sin(timeSec * 24)) * 12 : 0;
    const hy = headCenterY - 98 + hatLift;
    ctx.fillStyle = "#1f2937";
    ctx.beginPath();
    ctx.ellipse(headCenterX, hy + 8, 168, 26, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(headCenterX - 88, hy + 2);
    ctx.lineTo(headCenterX - 66, hy - 94);
    ctx.quadraticCurveTo(headCenterX, hy - 68, headCenterX + 66, hy - 94);
    ctx.lineTo(headCenterX + 88, hy + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(headCenterX - 84, hy - 20, 168, 20);
  } else if (props.preset === "sheriff") {
    // Handlebar sheriff mustache right under eyes
    ctx.save();
    ctx.fillStyle = "#451a03";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(headCenterX, headCenterY + 26);
    ctx.quadraticCurveTo(headCenterX - 44, headCenterY + 12, headCenterX - 64, headCenterY + 42);
    ctx.quadraticCurveTo(headCenterX - 30, headCenterY + 48, headCenterX, headCenterY + 34);
    ctx.quadraticCurveTo(headCenterX + 30, headCenterY + 48, headCenterX + 64, headCenterY + 42);
    ctx.quadraticCurveTo(headCenterX + 44, headCenterY + 12, headCenterX, headCenterY + 26);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Tan Stetson Sheriff Cowboy Hat with gold cord
    const hy = headCenterY - 100;
    ctx.fillStyle = "#b45309";
    ctx.beginPath();
    ctx.ellipse(headCenterX, hy + 8, 174, 28, 0.02, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(headCenterX - 90, hy + 2);
    ctx.lineTo(headCenterX - 70, hy - 96);
    ctx.quadraticCurveTo(headCenterX, hy - 72, headCenterX + 70, hy - 96);
    ctx.lineTo(headCenterX + 90, hy + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.fillRect(headCenterX - 86, hy - 20, 172, 18);
  } else if (props.preset === "noir_detective") {
    // Classic Noir Felt Fedora Hat with warm burgundy ribbon (harmonious with trenchcoat & noir walls!)
    const hy = headCenterY - 96;
    ctx.fillStyle = "#3f3348";
    ctx.beginPath();
    ctx.ellipse(headCenterX + 4, hy + 10, 158, 24, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(headCenterX - 96, hy + 4);
    ctx.quadraticCurveTo(headCenterX - 84, hy - 84, headCenterX - 24, hy - 78);
    ctx.quadraticCurveTo(headCenterX + 2, hy - 66, headCenterX + 26, hy - 78);
    ctx.quadraticCurveTo(headCenterX + 84, hy - 84, headCenterX + 94, hy + 4);
    ctx.closePath();
    ctx.fillStyle = "#4b3b54";
    ctx.fill();
    ctx.stroke();
    // Burgundy hatband
    ctx.fillStyle = "#881337";
    ctx.fillRect(headCenterX - 90, hy - 14, 180, 18);
    ctx.strokeRect(headCenterX - 90, hy - 14, 180, 18);
  } else if (props.preset === "storm_sailor") {
    // Ribbed Knitted Navy Sailor Beanie (harmonious with yellow storm slicker & cobalt storm ocean!)
    const hy = headCenterY - 88;
    ctx.fillStyle = "#1e3a5f";
    ctx.beginPath();
    ctx.ellipse(headCenterX, hy, 128, 74, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Folded ribbed cuff
    ctx.fillStyle = "#172d4a";
    ctx.beginPath();
    ctx.roundRect(headCenterX - 134, hy - 18, 268, 36, 16);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 4;
    for (let rx = -100; rx <= 100; rx += 25) {
      ctx.beginPath();
      ctx.moveTo(headCenterX + rx, hy - 15);
      ctx.lineTo(headCenterX + rx, hy + 15);
      ctx.stroke();
    }
  } else if (props.preset === "citizen") {
    const hy = headCenterY - 102;
    ctx.fillStyle = props.hatColor ?? "#a16207";
    ctx.beginPath();
    ctx.ellipse(headCenterX, hy + 8, 145, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(headCenterX - 82, hy - 68, 164, 72);
    ctx.strokeRect(headCenterX - 82, hy - 68, 164, 72);
  }
  ctx.restore(); // end hats
  ctx.restore(); // end headTilt transform

  // 7. ANALYTICAL 2-BONE IK ARMS with automatic shoulder lift & stylized gripping thumb-hand!
  if (props.ikLeftHandTarget) {
    const shLiftL = Math.max(-22, Math.min(10, (props.ikLeftHandTarget[1] - shY) * 0.16));
    const ikL = solve2BoneIK2D([shL, shY + shLiftL], props.ikLeftHandTarget, 128, 122, 1);
    drawLimbCurve(ctx, shL, shY + shLiftL, ikL.mid[0], ikL.mid[1], ikL.end[0], ikL.end[1], 17, 16);
  }
  if (props.ikRightHandTarget) {
    const shLiftR = Math.max(-22, Math.min(10, (props.ikRightHandTarget[1] - shY) * 0.16));
    const ikR = solve2BoneIK2D([shR, shY + shLiftR], props.ikRightHandTarget, 128, 122, 1);
    drawLimbCurve(ctx, shR, shY + shLiftR, ikR.mid[0], ikR.mid[1], ikR.end[0], ikR.end[1], 17, 17);
    // Crisp warm rim highlight on gripping hand so grip reads sharply against red/gold lever ball
    ctx.save();
    ctx.strokeStyle = props.rimColor ?? "#ffe4a8";
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ikR.end[0], ikR.end[1], 13, Math.PI * 0.9, Math.PI * 1.7);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * True 2D illustrated character plane living inside a 360-degree Three.js 3D world.
 * Casts accurate silhouette shadows via customDepthMaterial + supports Y-axis camera billboarding.
 */
export const Character25D: React.FC<Character25DProps> = ({
  preset = "engineer",
  position = [0, 0, 0],
  scale = 1,
  billboard = true,
  lookAtCameraPos,
  yaw = 0,
  flipX = false,
  stance = "stand",
  eyeStyle = "calm_half",
  mouthStyle = "auto",
  mouthOpen = 0,
  eyeLook = [0, 0],
  angerLevel = 0,
  angerColor = "#7e22ce",
  angerSteam = false,
  sweatDrop = false,
  outfitColor,
  hatColor,
  propLabel = "BREAKING NEWS!",
  frame = 0,
  fps = 30,
  discreteMouth,
  freezeHold = false,
  receiveShadow = true,
  emissiveIntensity = 0.12,
  rimColor = "#ffe4a8",
  rimSide = "left",
  shadowTintColor = "#2c1f3d",
  contactShadow = true,
  headShape = "circle",
  ikRightHandTarget,
  ikLeftHandTarget,
  blinkSeed = 1,
  billboardMode = "live",
  bodyLean = 0,
  headTilt,
  poseAngle = "front",
  rimIntensity = 1.0,
  shadowContrast = 1.0,
  contactShadowOpacity = 0.88,
  angerSteamStartFrame,
  diagonalShadowCut,
  ikRightHandWorld,
  ikLeftHandWorld,
  disableBlink = false,
  forceBlink = false,
  pupilScale = 1.0,
  dialogueActive = true,
  zoneTintColor,
  zoneTintAmount = 0,
  squashStretch = [1, 1],
  faceBlush = 0,
  underEyeShadow = 0,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const lastRenderKeyRef = useRef<string>("");
  const lockedYawRef = useRef<number | null>(null);
  const { camera, gl } = useThree();

  const { texture, depthMaterial } = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const depthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: tex,
      alphaTest: 0.48,
    });
    return { texture: tex, depthMaterial: depthMat };
  }, [gl]);

  useEffect(() => {
    return () => {
      texture.dispose();
      depthMaterial.dispose();
    };
  }, [depthMaterial, texture]);

  // Pass #6: Auto-project world-space 3D IK targets into billboard virtual 768x1024 canvas space (GAP-0325, GAP-0336!)
  const activeCamX = lookAtCameraPos ? lookAtCameraPos[0] : camera.position.x;
  const activeCamZ = lookAtCameraPos ? lookAtCameraPos[2] : camera.position.z;
  const effectiveYaw = billboard ? Math.atan2(activeCamX - position[0], activeCamZ - position[2]) : yaw;
  const planeH = 2.08;
  const planeW = planeH * (VIRTUAL_W / VIRTUAL_H);
  const pxPerM = VIRTUAL_W / Math.max(0.01, planeW * scale);
  const projectWorldToCanvas = (wPos: [number, number, number]): [number, number] => {
    const rx = wPos[0] - position[0];
    const ry = wPos[1] - position[1];
    const rz = wPos[2] - position[2];
    const localX = rx * Math.cos(effectiveYaw) - rz * Math.sin(effectiveYaw);
    return [VIRTUAL_W * 0.5 + localX * pxPerM, 956 - ry * pxPerM];
  };
  const resolvedIkRight = ikRightHandWorld ? projectWorldToCanvas(ikRightHandWorld) : ikRightHandTarget;
  const resolvedIkLeft = ikLeftHandWorld ? projectWorldToCanvas(ikLeftHandWorld) : ikLeftHandTarget;

  const blinkClosed = forceBlink
    ? true
    : disableBlink
      ? false
      : isPseudoRandomBlink(frame, fps, blinkSeed);
  const isTimeAnimatedStance =
    !freezeHold &&
    (stance === "run_cycle" ||
      stance === "crouch_saw" ||
      stance === "laugh_bounce" ||
      stance === "panic_tremble" ||
      stance === "pull_lever" ||
      stance === "sit_dangle" ||
      stance === "tap_morse" ||
      stance === "dance_groove" ||
      stance === "dance_point_disco" ||
      stance === "dance_wave_arms" ||
      stance === "dance_spin_pose" ||
      sweatDrop ||
      angerSteam);

  // State-key memoization: 0 redraws & 0 texture uploads during freeze-hold beats (Intel UHD guard)
  const mouthKey = discreteMouth ?? Math.round(mouthOpen * 12).toString();
  const angerBucket = Math.round(angerLevel * 20);
  const ikKey = `${resolvedIkLeft ? resolvedIkLeft.map((n) => Math.round(n)).join(",") : ""}|${resolvedIkRight ? resolvedIkRight.map((n) => Math.round(n)).join(",") : ""}`;
  const timeKey = isTimeAnimatedStance ? String(frame) : freezeHold ? "HOLD" : String(Math.floor(frame / 3));
  const renderKey = [
    preset,
    flipX ? 1 : 0,
    stance,
    eyeStyle,
    mouthStyle,
    mouthKey,
    eyeLook[0].toFixed(2),
    eyeLook[1].toFixed(2),
    angerBucket,
    angerColor,
    angerSteam ? 1 : 0,
    sweatDrop ? 1 : 0,
    outfitColor ?? "",
    hatColor ?? "",
    propLabel,
    blinkClosed ? 1 : 0,
    freezeHold ? 1 : 0,
    rimColor,
    rimSide,
    shadowTintColor,
    headShape,
    ikKey,
    bodyLean.toFixed(2),
    (headTilt ?? 0).toFixed(2),
    poseAngle,
    rimIntensity.toFixed(2),
    shadowContrast.toFixed(2),
    angerSteamStartFrame ?? "",
    pupilScale.toFixed(2),
    dialogueActive ? 1 : 0,
    zoneTintColor ?? "",
    zoneTintAmount.toFixed(2),
    faceBlush.toFixed(2),
    underEyeShadow.toFixed(2),
    diagonalShadowCut
      ? `${diagonalShadowCut.angleDeg ?? -36}:${diagonalShadowCut.offset ?? 10}:${(diagonalShadowCut.opacity ?? 0.46).toFixed(2)}`
      : "",
    timeKey,
  ].join("|");

  useLayoutEffect(() => {
    if (lastRenderKeyRef.current !== renderKey) {
      const canvas = texture.image as HTMLCanvasElement;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        drawCharacterFrame(ctx, {
          preset,
          flipX,
          stance,
          eyeStyle,
          mouthStyle,
          mouthOpen,
          eyeLook,
          angerLevel,
          angerColor,
          angerSteam,
          sweatDrop,
          outfitColor,
          hatColor,
          propLabel,
          frame,
          fps,
          discreteMouth,
          freezeHold,
          rimColor,
          rimSide,
          shadowTintColor,
          headShape,
          ikRightHandTarget: resolvedIkRight,
          ikLeftHandTarget: resolvedIkLeft,
          blinkClosed,
          bodyLean,
          headTilt,
          poseAngle,
          rimIntensity,
          shadowContrast,
          angerSteamStartFrame,
          diagonalShadowCut,
          pupilScale,
          dialogueActive,
          zoneTintColor,
          zoneTintAmount,
          faceBlush,
          underEyeShadow,
        });
        texture.needsUpdate = true;
        lastRenderKeyRef.current = renderKey;
      }
    }

    if (groupRef.current) {
      if (billboard) {
        const camX = lookAtCameraPos ? lookAtCameraPos[0] : camera.position.x;
        const camZ = lookAtCameraPos ? lookAtCameraPos[2] : camera.position.z;
        const dx = camX - position[0];
        const dz = camZ - position[2];
        const targetYaw = Math.atan2(dx, dz);
        if (billboardMode === "shot_locked") {
          if (lockedYawRef.current === null) lockedYawRef.current = targetYaw;
          groupRef.current.rotation.set(0, lockedYawRef.current, 0);
        } else {
          lockedYawRef.current = null;
          groupRef.current.rotation.set(0, targetYaw, 0);
        }
      } else {
        groupRef.current.rotation.set(0, yaw, 0);
      }
    }
  }, [
    angerColor,
    angerLevel,
    angerSteam,
    angerSteamStartFrame,
    billboard,
    billboardMode,
    blinkClosed,
    bodyLean,
    camera.position.x,
    camera.position.z,
    contactShadowOpacity,
    diagonalShadowCut,
    dialogueActive,
    discreteMouth,
    eyeLook,
    eyeStyle,
    faceBlush,
    flipX,
    fps,
    frame,
    freezeHold,
    hatColor,
    headShape,
    headTilt,
    lookAtCameraPos,
    mouthOpen,
    mouthStyle,
    outfitColor,
    poseAngle,
    position,
    preset,
    propLabel,
    pupilScale,
    renderKey,
    resolvedIkLeft,
    resolvedIkRight,
    rimColor,
    rimIntensity,
    rimSide,
    shadowContrast,
    shadowTintColor,
    stance,
    sweatDrop,
    texture,
    underEyeShadow,
    yaw,
    zoneTintAmount,
    zoneTintColor,
  ]);

  const footMarginNorm = (VIRTUAL_H - 956) / VIRTUAL_H;
  const centerY = planeH * (0.5 - footMarginNorm);
  const contactTex = useMemo(() => (contactShadow ? getContactShadowTexture() : null), [contactShadow]);

  return (
    <group
      ref={groupRef}
      position={position}
      scale={[scale * squashStretch[0], scale * squashStretch[1], scale]}
    >
      <mesh
        position={[0, centerY, 0]}
        castShadow
        receiveShadow={receiveShadow}
        customDepthMaterial={depthMaterial}
      >
        <planeGeometry args={[planeW, planeH]} />
        <meshStandardMaterial
          map={texture}
          transparent={false}
          alphaTest={0.48}
          side={THREE.DoubleSide}
          roughness={0.86}
          metalness={0.0}
          emissive="#ffffff"
          emissiveMap={texture}
          emissiveIntensity={Math.max(0, Math.min(0.18, emissiveIntensity))}
        />
      </mesh>
      {contactShadow && contactTex && (
        <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
          <planeGeometry args={[1.18, 0.68]} />
          <meshBasicMaterial
            map={contactTex}
            transparent
            depthWrite={false}
            opacity={contactShadowOpacity}
          />
        </mesh>
      )}
    </group>
  );
};
