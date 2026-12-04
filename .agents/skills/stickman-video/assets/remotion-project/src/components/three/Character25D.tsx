import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

export type Character25DPreset =
  | "engineer"
  | "boss_gold"
  | "tycoon_tophat"
  | "rival_captain"
  | "bandit"
  | "sheriff"
  | "citizen"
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
  | "shrug";

export type Character25DEyeStyle =
  | "calm_half"
  | "squint_happy"
  | "wide_shock"
  | "angry"
  | "open_dots"
  | "wink";

export type Character25DMouthStyle =
  | "auto"
  | "smile"
  | "smug"
  | "grin_teeth"
  | "grit_anger"
  | "frown"
  | "shocked";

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
}

const CANVAS_W = 768;
const CANVAS_H = 1024;
const INK = "#1e1b1c";

function drawRoundedCapsule(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  botY: number,
  topW: number,
  botW: number,
) {
  const halfTop = topW * 0.5;
  const halfBot = botW * 0.5;
  const midY = (topY + botY) * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx - halfTop, topY + 26);
  ctx.quadraticCurveTo(cx, topY - 12, cx + halfTop, topY + 26);
  ctx.quadraticCurveTo(cx + Math.max(halfTop, halfBot) + 10, midY, cx + halfBot, botY - 26);
  ctx.quadraticCurveTo(cx, botY + 18, cx - halfBot, botY - 26);
  ctx.quadraticCurveTo(cx - Math.max(halfTop, halfBot) - 10, midY, cx - halfTop, topY + 26);
  ctx.closePath();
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
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.stroke();
  if (handRadius > 0) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x2, y2, handRadius, 0, Math.PI * 2);
    ctx.fill();
  }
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
  > & { outfitColor?: string; hatColor?: string },
) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const timeSec = props.frame / Math.max(1, props.fps);
  const breath = Math.sin(timeSec * Math.PI * 1.4) * 3;

  ctx.save();
  if (props.flipX) {
    ctx.translate(CANVAS_W, 0);
    ctx.scale(-1, 1);
  }

  const cx = CANVAS_W * 0.5;
  const isCrouch = props.stance === "crouch_saw";
  const isLean = props.stance === "lean_inspect" || props.stance === "tap_morse";
  const isSit = props.stance === "sit_dangle" || props.stance === "sit_lounge" || props.stance === "sit_coach";
  const isRun = props.stance === "run_cycle";
  const isLaugh = props.stance === "laugh_bounce";
  const isPull = props.stance === "pull_lever";
  const isPanic = props.stance === "panic_tremble";
  const isStartle = props.stance === "startle_recoil";

  const runCycle = timeSec * 12.0;
  const runBob = isRun ? -Math.abs(Math.sin(runCycle)) * 28 : 0;
  const laughBob = isLaugh ? -Math.abs(Math.sin(timeSec * 14.0)) * 22 : 0;
  const panicShakeX = isPanic ? Math.sin(timeSec * 36.0) * 8 : 0;
  const pullLean = isPull ? -0.22 - Math.sin(timeSec * 5.0) * 0.08 : 0;
  const idleMicro = Math.sin(timeSec * 3.4) * 5;

  const torsoOffsetY =
    (isCrouch ? 120 : isLean ? 55 : isSit ? 68 : isPull ? 32 : 0) + breath + runBob + laughBob;
  const torsoTilt = isCrouch
    ? -0.24
    : isLean
      ? 0.16
      : isRun
        ? 0.22
        : isStartle
          ? -0.18
          : isPull
            ? pullLean
            : isSit
              ? -0.04
              : 0;
  const headCenterX = cx + panicShakeX + (isCrouch ? 36 : isRun ? 24 : isLean ? -12 : isPull ? -24 : 0);
  const headCenterY = 308 + torsoOffsetY * 0.85;
  const headR = 136;

  // 1. LEGS (anchored cleanly around ground y = 960 when standing)
  const hipY = 678 + torsoOffsetY;
  const hipX = cx + panicShakeX + (isCrouch ? -18 : 0);
  if (isCrouch) {
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 75, hipY + 75, hipX - 18, 955, 17);
    drawLimbCurve(ctx, hipX + 20, hipY, hipX - 25, hipY + 95, hipX + 52, 955, 17);
  } else if (isRun) {
    const stride = Math.sin(runCycle);
    const kneeA = Math.max(0, -stride) * 42;
    const kneeB = Math.max(0, stride) * 42;
    drawLimbCurve(ctx, hipX - 18, hipY, hipX - stride * 70, hipY + 125 - kneeA, hipX - stride * 125, 945 - kneeA, 17);
    drawLimbCurve(ctx, hipX + 18, hipY, hipX + stride * 70, hipY + 125 - kneeB, hipX + stride * 125, 945 - kneeB, 17);
  } else if (props.stance === "sit_coach") {
    // Seated forward-bent legs resting on coach floor
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 68, hipY + 18, hipX - 62, 920, 16);
    drawLimbCurve(ctx, hipX + 24, hipY, hipX + 68, hipY + 18, hipX + 62, 920, 16);
  } else if (props.stance === "sit_dangle") {
    const swingA = Math.sin(timeSec * 3.1) * 26;
    const swingB = Math.sin(timeSec * 3.1 + Math.PI) * 26;
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 20, hipY + 120, hipX - 18 + swingA, 945, 16);
    drawLimbCurve(ctx, hipX + 24, hipY, hipX + 26, hipY + 120, hipX + 24 + swingB, 945, 16);
  } else if (isPanic) {
    const kw = Math.sin(timeSec * 32.0) * 20;
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 58 + kw, hipY + 135, hipX - 64, 955, 17);
    drawLimbCurve(ctx, hipX + 24, hipY, hipX + 58 - kw, hipY + 135, hipX + 66, 955, 17);
  } else if (isPull) {
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 75, hipY + 125, hipX - 96, 955, 17);
    drawLimbCurve(ctx, hipX + 24, hipY, hipX + 18, hipY + 130, hipX + 54, 955, 17);
  } else if (props.stance === "walk_a") {
    drawLimbCurve(ctx, hipX - 20, hipY, hipX - 58, hipY + 135, hipX - 92, 952, 17);
    drawLimbCurve(ctx, hipX + 20, hipY, hipX + 54, hipY + 130, hipX + 94, 955, 17);
  } else if (props.stance === "walk_b") {
    drawLimbCurve(ctx, hipX - 20, hipY, hipX + 46, hipY + 130, hipX + 78, 955, 17);
    drawLimbCurve(ctx, hipX + 20, hipY, hipX - 48, hipY + 135, hipX - 78, 952, 17);
  } else {
    drawLimbCurve(ctx, hipX - 24, hipY, hipX - 42, hipY + 140, hipX - 66, 955, 17);
    drawLimbCurve(ctx, hipX + 24, hipY, hipX + 44, hipY + 140, hipX + 68, 955, 17);
  }

  // 2. TORSO & COSTUME
  ctx.save();
  ctx.translate(cx, 565 + torsoOffsetY);
  ctx.rotate(torsoTilt);
  const localCx = 0;
  const topY = -124;
  const botY = 126;

  const vestFill =
    props.outfitColor ??
    (props.preset === "engineer"
      ? "#14b8a6"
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

  drawRoundedCapsule(ctx, localCx, topY, botY, 152, 178);
  const torsoGrad = ctx.createLinearGradient(-85, 0, 85, 0);
  torsoGrad.addColorStop(0, vestFill);
  torsoGrad.addColorStop(1, vestFill);
  ctx.fillStyle = torsoGrad;
  ctx.fill();

  // Subtle shadow curve on bottom hip/pants
  ctx.save();
  ctx.clip();
  ctx.fillStyle = "rgba(24, 20, 18, 0.25)";
  ctx.fillRect(-120, botY - 34, 240, 44);

  if (props.preset === "engineer") {
    // Suspenders + stitched seams + brass buckles + pocket
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(-52, topY, 22, 230);
    ctx.fillRect(30, topY, 22, 230);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3;
    ctx.strokeRect(-50, topY + 26, 18, 12);
    ctx.strokeRect(32, topY + 26, 18, 12);
    ctx.strokeRect(-50, botY - 46, 18, 12);
    ctx.strokeRect(32, botY - 46, 18, 12);
    // White buttons
    ctx.fillStyle = "#f8fafc";
    for (const by of [-34, 28]) {
      ctx.beginPath();
      ctx.arc(0, by, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pocket
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.strokeRect(-72, -10, 32, 42);
    // Red polka-dot bandana around neck
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.moveTo(-42, topY - 4);
    ctx.lineTo(42, topY - 4);
    ctx.lineTo(0, topY + 58);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    for (const [dx, dy] of [
      [-14, topY + 14],
      [14, topY + 14],
      [0, topY + 30],
    ]) {
      ctx.beginPath();
      ctx.arc(dx, dy, 4.5, 0, Math.PI * 2);
      ctx.fill();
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
  }
  ctx.restore();

  // Thick cartoon outline around torso
  drawRoundedCapsule(ctx, localCx, topY, botY, 152, 178);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.restore();

  // 3. ARMS & HELD PROPS
  const shY = 488 + torsoOffsetY;
  const shL = cx - 72;
  const shR = cx + 72;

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
  } else if (props.stance === "shrug") {
    drawLimbCurve(ctx, shL, shY, cx - 110, shY + 55, cx - 138, shY - 12 + idleMicro, 14, 11);
    drawLimbCurve(ctx, shR, shY, cx + 110, shY + 55, cx + 138, shY - 12 - idleMicro, 14, 11);
  } else {
    drawLimbCurve(ctx, shL, shY, cx - 112, shY + 68, cx - 72, shY + 138 + idleMicro, 14, 10);
    drawLimbCurve(ctx, shR, shY, cx + 112, shY + 68, cx + 72, shY + 138 - idleMicro, 14, 10);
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

  // 4. HEAD + RISING PURPLE LIQUID ANGER FILL
  ctx.save();
  ctx.beginPath();
  ctx.arc(headCenterX, headCenterY, headR, 0, Math.PI * 2);
  const headGrad = ctx.createRadialGradient(
    headCenterX - 36,
    headCenterY - 40,
    24,
    headCenterX,
    headCenterY,
    headR,
  );
  headGrad.addColorStop(0, "#ffffff");
  headGrad.addColorStop(1, "#e2e8f0");
  ctx.fillStyle = headGrad;
  ctx.fill();

  if (props.angerLevel > 0.02) {
    ctx.save();
    ctx.clip();
    const fillTop = headCenterY + headR - props.angerLevel * (headR * 2);
    const wave = Math.sin(timeSec * 8) * 5;
    const pGrad = ctx.createLinearGradient(0, fillTop, 0, headCenterY + headR);
    pGrad.addColorStop(0, "#a855f7");
    pGrad.addColorStop(1, props.angerColor);
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.moveTo(headCenterX - headR - 10, fillTop + wave);
    ctx.quadraticCurveTo(headCenterX, fillTop - wave, headCenterX + headR + 10, fillTop + wave);
    ctx.lineTo(headCenterX + headR + 10, headCenterY + headR + 10);
    ctx.lineTo(headCenterX - headR - 10, headCenterY + headR + 10);
    ctx.closePath();
    ctx.fill();
    // Crisp bright edge on rising purple flush
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(headCenterX - headR, fillTop + wave);
    ctx.quadraticCurveTo(headCenterX, fillTop - wave, headCenterX + headR, fillTop + wave);
    ctx.stroke();
    ctx.restore();
  }

  // Hair Tufts (inside/around head edge)
  ctx.save();
  ctx.clip();
  ctx.fillStyle = props.preset === "engineer" ? "#6b4423" : "#4b5563";
  if (props.preset === "engineer") {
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
  ctx.restore();

  // Head crisp dark outline
  ctx.strokeStyle = INK;
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.arc(headCenterX, headCenterY, headR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 5. EXPRESSIVE 2D FACE (Eyes, Brows, Mouth, Sweat)
  if (props.preset === "bandit") {
    // Sleek black outlaw domino eye mask behind expressive eyes
    ctx.save();
    ctx.fillStyle = "#111827";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(headCenterX - 96, headCenterY - 40, 192, 56, 26);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const lookX = Math.max(-8, Math.min(8, props.eyeLook[0] * 8));
  const lookY = Math.max(-6, Math.min(6, props.eyeLook[1] * 6));
  const blinkCycle = timeSec % 3.1;
  const isBlinking = props.eyeStyle !== "wide_shock" && blinkCycle > 2.97;
  const eyeY = headCenterY - 12;

  for (const side of [-1, 1]) {
    const ex = headCenterX + side * 42;
    const isWink = props.eyeStyle === "wink" && side === 1;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineCap = "round";

    if (isBlinking || isWink || props.eyeStyle === "squint_happy") {
      ctx.lineWidth = 10;
      ctx.beginPath();
      if (isWink || props.eyeStyle === "squint_happy") {
        ctx.arc(ex, eyeY + 4, 20, Math.PI * 1.1, Math.PI * 1.9);
      } else {
        ctx.moveTo(ex - 20, eyeY);
        ctx.lineTo(ex + 20, eyeY);
      }
      ctx.stroke();
    } else if (props.eyeStyle === "open_dots") {
      ctx.beginPath();
      ctx.ellipse(ex + lookX * 0.5, eyeY + lookY * 0.5, 13, 18, 0, 0, Math.PI * 2);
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
      ctx.arc(ex + lookX * 0.4, eyeY + lookY * 0.4, 9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // calm_half or angry
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 4, 20, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.5, eyeY + 4 + lookY * 0.5, 11, 0, Math.PI * 2);
      ctx.fill();
      // Crisp upper eyelid bar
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

  // Mouth
  const my = headCenterY + 54;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (props.mouthStyle === "grit_anger" || props.mouthStyle === "grin_teeth") {
    const mw = 68;
    const mh = 34;
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(headCenterX - mw * 0.5, my - mh * 0.5, mw, mh, 12);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(headCenterX - mw * 0.5, my);
    ctx.lineTo(headCenterX + mw * 0.5, my);
    for (const tx of [-16, 0, 16]) {
      ctx.moveTo(headCenterX + tx, my - mh * 0.5);
      ctx.lineTo(headCenterX + tx, my + mh * 0.5);
    }
    ctx.stroke();
  } else if (props.mouthStyle === "smile" || props.mouthStyle === "smug") {
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(headCenterX, my - 10, 26, 0.25, Math.PI - 0.25);
    ctx.stroke();
    if (props.mouthOpen > 0.2) {
      ctx.fillStyle = "#7f1d1d";
      ctx.beginPath();
      ctx.arc(headCenterX, my - 4, 16 * (0.4 + props.mouthOpen * 0.7), 0, Math.PI);
      ctx.fill();
    }
  } else if (props.mouthStyle === "frown") {
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(headCenterX, my + 16, 22, Math.PI + 0.35, -0.35);
    ctx.stroke();
  } else {
    const h = 10 + props.mouthOpen * 22;
    ctx.beginPath();
    ctx.ellipse(headCenterX, my, 20, h, 0, 0, Math.PI * 2);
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

  // 2D Anger Steam Clouds from Left/Right Ears (unified solid white cartoon cloud, zero internal strokes)
  if (props.angerSteam) {
    for (const side of [-1, 1]) {
      const cycle = (timeSec * 1.45) % 1;
      const anchorX = headCenterX + side * (headR + 10);
      const anchorY = headCenterY - 22;
      const lobes = [
        { dx: side * 20, dy: -6 - cycle * 12, r: 22 },
        { dx: side * (46 + cycle * 18), dy: -18 - cycle * 22, r: 30 },
        { dx: side * (74 + cycle * 26), dy: -36 - cycle * 30, r: 34 },
        { dx: side * (102 + cycle * 32), dy: -22 - cycle * 34, r: 26 },
        { dx: side * (86 + cycle * 24), dy: -56 - cycle * 34, r: 24 },
      ];
      ctx.save();
      // Pass 1: subtle warm-gray outer contour behind all lobes
      ctx.fillStyle = "#cbd5e1";
      ctx.globalAlpha = 0.92;
      for (const l of lobes) {
        ctx.beginPath();
        ctx.arc(anchorX + l.dx, anchorY + l.dy, l.r + 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Pass 2: pure bright white overlapping lobes so shapes fuse seamlessly
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = 0.98;
      for (const l of lobes) {
        ctx.beginPath();
        ctx.arc(anchorX + l.dx, anchorY + l.dy, l.r, 0, Math.PI * 2);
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
  ctx.restore();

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
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const { camera } = useThree();

  const { texture, depthMaterial } = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    const depthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: tex,
      alphaTest: 0.45,
    });
    return { texture: tex, depthMaterial: depthMat };
  }, []);

  useEffect(() => {
    return () => {
      texture.dispose();
      depthMaterial.dispose();
    };
  }, [depthMaterial, texture]);

  useLayoutEffect(() => {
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
      });
      texture.needsUpdate = true;
    }

    if (groupRef.current) {
      if (billboard) {
        const camX = lookAtCameraPos ? lookAtCameraPos[0] : camera.position.x;
        const camZ = lookAtCameraPos ? lookAtCameraPos[2] : camera.position.z;
        const dx = camX - position[0];
        const dz = camZ - position[2];
        groupRef.current.rotation.set(0, Math.atan2(dx, dz), 0);
      } else {
        groupRef.current.rotation.set(0, yaw, 0);
      }
    }
  }, [
    angerColor,
    angerLevel,
    angerSteam,
    billboard,
    camera.position.x,
    camera.position.z,
    eyeLook,
    eyeStyle,
    flipX,
    fps,
    frame,
    hatColor,
    lookAtCameraPos,
    mouthOpen,
    mouthStyle,
    outfitColor,
    position,
    preset,
    propLabel,
    stance,
    sweatDrop,
    texture,
    yaw,
  ]);

  const planeH = 2.08;
  const planeW = planeH * (CANVAS_W / CANVAS_H);
  // Feet sit at canvas y=955/1024 -> offset plane up so bottom of feet touches position[1]
  const footMarginNorm = (CANVAS_H - 955) / CANVAS_H;
  const centerY = planeH * (0.5 - footMarginNorm);

  return (
    <group ref={groupRef} position={position} scale={scale}>
      <mesh
        position={[0, centerY, 0]}
        castShadow
        receiveShadow={false}
        customDepthMaterial={depthMaterial}
      >
        <planeGeometry args={[planeW, planeH]} />
        <meshStandardMaterial
          map={texture}
          transparent={false}
          alphaTest={0.45}
          side={THREE.DoubleSide}
          roughness={0.85}
          metalness={0.02}
          emissive="#ffffff"
          emissiveMap={texture}
          emissiveIntensity={0.55}
        />
      </mesh>
    </group>
  );
};
