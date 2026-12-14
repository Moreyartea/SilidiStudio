import React, { useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import { Easing } from "remotion";
import * as THREE from "three";
import type { LightingMoodPreset } from "./LightingPresets3D";

export type SilidiShotPreset =
  | "slow_push_in"
  | "pull_out_reveal"
  | "static_hold"
  | "glide_truck_parallax"
  | "storytelling_orbit_45"
  | "rack_focus_macro"
  | "cutaway_crane_pullout"
  | "fpv_hyper_flythrough";

export type SilidiTransitionType = "open" | "hard_cut" | "short_dissolve" | "match_dissolve";

export interface DirectorShotSpec {
  id: string;
  startFrame: number;
  endFrame: number;
  preset: SilidiShotPreset;
  /** Starting camera position [x, y, z] */
  startPos: [number, number, number];
  /** Optional ending camera position (if omitted, computed automatically from preset + target) */
  endPos?: [number, number, number];
  /** Starting lookAt target [x, y, z] */
  startTarget: [number, number, number];
  /** Optional ending lookAt target */
  endTarget?: [number, number, number];
  /** Vertical FOV in degrees (default 48 for portrait characters) */
  fov?: number;
  endFov?: number;
  /** Orbit angle in degrees for storytelling_orbit_45 (default 45) */
  orbitDeg?: number;
  /** Push/pull distance in meters when endPos is omitted */
  dollyMeters?: number;
  /** Lateral truck distance in meters when endPos is omitted */
  truckMeters?: number;
  /** Transition entering this shot */
  transitionIn?: SilidiTransitionType;
  /** Exact short dissolve blend length in frames (5-9f verified, default 8f) */
  dissolveFrames?: number;
  /** Lighting preset active during this shot */
  lightingPreset?: LightingMoodPreset;
  /** Optional easing curve */
  easing?: "linear" | "cubic" | "quad_out";
  /** Pass #6 V1 Forensic Upgrade (GAP-0003, GAP-0021): Dynamic Optical Bokeh Rack Focus */
  focusDistance?: number;
  endFocusDistance?: number;
  focusRange?: number;
  bokehScale?: number;
  endBokehScale?: number;
  /** Pass #6 V1 Forensic Upgrade (GAP-0051, GAP-0144, GAP-0215): Multi-beat continuous one-take waypoints */
  waypoints?: Array<{
    t: number;
    pos: [number, number, number];
    target: [number, number, number];
    fov?: number;
    focusDistance?: number;
    bokehScale?: number;
  }>;
}

export interface EvaluatedShotDirector {
  activeShot: DirectorShotSpec;
  outgoingShot: DirectorShotSpec | null;
  shotIndex: number;
  localFrame: number;
  shotProgress: number;
  camPos: [number, number, number];
  camTarget: [number, number, number];
  fov: number;
  /** Strictly 0 unless preset === "fpv_hyper_flythrough" (RULE.md #22 guard) */
  radialBlurStrength: number;
  /** 0..1 progress through incoming short_dissolve (1 = fully settled on activeShot) */
  dissolveProgress: number;
  isDissolving: boolean;
  /** Pass #6 Dynamic Optical Rack Focus outputs */
  focusDistance?: number;
  focusRange: number;
  bokehScale: number;
}

function resolveEasing(kind: DirectorShotSpec["easing"] = "cubic"): (t: number) => number {
  if (kind === "linear") return (t) => t;
  if (kind === "quad_out") return Easing.out(Easing.quad);
  return Easing.inOut(Easing.cubic);
}

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function computeShotCamera(
  shot: DirectorShotSpec,
  tRaw: number,
): {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  blur: number;
  focusDistance?: number;
  focusRange: number;
  bokehScale: number;
} {
  const t = Math.max(0, Math.min(1, tRaw));
  const ease = resolveEasing(shot.easing ?? (shot.preset === "slow_push_in" ? "linear" : "cubic"));
  const u = ease(t);

  const startTarget = shot.startTarget;
  const endTarget = shot.endTarget ?? shot.startTarget;
  let target = lerp3(startTarget, endTarget, u);
  const baseFov = shot.fov ?? 48;
  let fov = shot.endFov !== undefined ? baseFov + (shot.endFov - baseFov) * u : baseFov;

  let focusDistance =
    shot.focusDistance !== undefined
      ? shot.endFocusDistance !== undefined
        ? shot.focusDistance + (shot.endFocusDistance - shot.focusDistance) * u
        : shot.focusDistance
      : undefined;
  const focusRange = shot.focusRange ?? 2.6;
  let bokehScale =
    shot.bokehScale !== undefined
      ? shot.endBokehScale !== undefined
        ? shot.bokehScale + (shot.endBokehScale - shot.bokehScale) * u
        : shot.bokehScale
      : 0;

  let pos: [number, number, number] = [...shot.startPos];
  let blur = 0;

  if (shot.waypoints && shot.waypoints.length >= 2) {
    // Multi-beat continuous one-take spline/segment evaluation (GAP-0051, GAP-0144, GAP-0215!)
    const wps = shot.waypoints;
    let i0 = 0;
    for (let i = 0; i < wps.length - 1; i++) {
      if (t >= wps[i].t) i0 = i;
    }
    const a = wps[i0];
    const b = wps[Math.min(wps.length - 1, i0 + 1)];
    const segT = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
    const su = Easing.inOut(Easing.cubic)(segT);
    pos = lerp3(a.pos, b.pos, su);
    target = lerp3(a.target, b.target, su);
    const fA = a.fov ?? baseFov;
    const fB = b.fov ?? fA;
    fov = fA + (fB - fA) * su;
    if (a.focusDistance !== undefined || b.focusDistance !== undefined) {
      const dA = a.focusDistance ?? b.focusDistance ?? 4;
      const dB = b.focusDistance ?? dA;
      focusDistance = dA + (dB - dA) * su;
    }
    if (a.bokehScale !== undefined || b.bokehScale !== undefined) {
      const bA = a.bokehScale ?? 0;
      const bB = b.bokehScale ?? bA;
      bokehScale = bA + (bB - bA) * su;
    }
  } else if (shot.preset === "static_hold") {
    pos = [...shot.startPos];
  } else if (shot.endPos) {
    pos = lerp3(shot.startPos, shot.endPos, u);
  } else if (shot.preset === "storytelling_orbit_45") {
    const radTotal = ((shot.orbitDeg ?? 45) * Math.PI) / 180;
    const dx = shot.startPos[0] - startTarget[0];
    const dz = shot.startPos[2] - startTarget[2];
    const startRadius = Math.hypot(dx, dz);
    // Optional dollyMeters pushes camera in (e.g. Medium-Full -> MCU) during the 45° orbit!
    const endRadius = Math.max(1.15, startRadius - (shot.dollyMeters ?? 0));
    const radius = startRadius + (endRadius - startRadius) * u;
    const startAngle = Math.atan2(dx, dz);
    const angle = startAngle + radTotal * u;
    const endY = shot.endTarget ? shot.endTarget[1] + 0.04 : shot.startPos[1];
    pos = [
      target[0] + Math.sin(angle) * radius,
      shot.startPos[1] + (endY - shot.startPos[1]) * u,
      target[2] + Math.cos(angle) * radius,
    ];
  } else if (shot.preset === "slow_push_in" || shot.preset === "rack_focus_macro") {
    const dist = shot.dollyMeters ?? 0.9;
    const vx = startTarget[0] - shot.startPos[0];
    const vy = startTarget[1] - shot.startPos[1];
    const vz = startTarget[2] - shot.startPos[2];
    const len = Math.max(0.001, Math.hypot(vx, vy, vz));
    const step = Math.min(dist, len * 0.45) * u;
    pos = [
      shot.startPos[0] + (vx / len) * step,
      shot.startPos[1] + (vy / len) * step,
      shot.startPos[2] + (vz / len) * step,
    ];
  } else if (shot.preset === "pull_out_reveal" || shot.preset === "cutaway_crane_pullout") {
    const dist = shot.dollyMeters ?? 2.2;
    const vx = shot.startPos[0] - startTarget[0];
    const vy = shot.startPos[1] - startTarget[1];
    const vz = shot.startPos[2] - startTarget[2];
    const len = Math.max(0.001, Math.hypot(vx, vy, vz));
    pos = [
      shot.startPos[0] + (vx / len) * dist * u,
      shot.startPos[1] + (shot.preset === "cutaway_crane_pullout" ? 0.65 * u : (vy / len) * dist * u),
      shot.startPos[2] + (vz / len) * dist * u,
    ];
  } else if (shot.preset === "glide_truck_parallax") {
    const truck = shot.truckMeters ?? 2.0;
    pos = [shot.startPos[0] + truck * u, shot.startPos[1], shot.startPos[2]];
    if (!shot.endTarget) {
      target[0] = startTarget[0] + truck * 0.65 * u;
    }
  } else if (shot.preset === "fpv_hyper_flythrough") {
    const dist = shot.dollyMeters ?? 14.0;
    pos = [shot.startPos[0], shot.startPos[1], shot.startPos[2] - dist * u];
  }

  // RULE.md #22: ONLY fpv_hyper_flythrough may drive RadialBlurEffect, easing cleanly to 0 at landing
  if (shot.preset === "fpv_hyper_flythrough") {
    blur = Math.sin(t * Math.PI) * 0.85;
  }

  return { pos, target, fov, blur, focusDistance, focusRange, bokehScale };
}

/**
 * Deterministic Shot Director evaluator (zero useFrame delta).
 * Drives camera position, target, FOV, lighting dissolve blend, and motion blur guard.
 */
export function evaluateShotDirector(
  shots: DirectorShotSpec[],
  frame: number,
): EvaluatedShotDirector {
  let shotIndex = 0;
  for (let i = 0; i < shots.length; i++) {
    if (frame >= shots[i].startFrame) {
      shotIndex = i;
    }
  }
  const activeShot = shots[shotIndex] ?? shots[0];
  const outgoingShot = shotIndex > 0 ? shots[shotIndex - 1] : null;
  const localFrame = Math.max(0, frame - activeShot.startFrame);
  const dur = Math.max(1, activeShot.endFrame - activeShot.startFrame);
  const shotProgress = Math.max(0, Math.min(1, localFrame / dur));

  const isShortDissolve =
    outgoingShot !== null &&
    (activeShot.transitionIn === "short_dissolve" || activeShot.transitionIn === "match_dissolve");
  const dissLen = isShortDissolve ? Math.max(3, Math.min(10, activeShot.dissolveFrames ?? 8)) : 0;
  const dissolveProgress = isShortDissolve && dissLen > 0 ? Math.min(1, localFrame / dissLen) : 1;
  const isDissolving = isShortDissolve && localFrame < dissLen;

  const isMatchDissolve = isShortDissolve && activeShot.transitionIn === "match_dissolve";
  const effectiveProgress =
    isMatchDissolve && dur > dissLen
      ? Math.max(0, Math.min(1, (localFrame - dissLen) / Math.max(1, dur - dissLen)))
      : shotProgress;

  const curCam = computeShotCamera(activeShot, effectiveProgress);
  if (isDissolving && outgoingShot && isMatchDissolve) {
    // Hold/bridge smoothly from outgoing end pose during match_dissolve for crisp linear dissolve
    const prevCam = computeShotCamera(outgoingShot, 1);
    const blend = Easing.inOut(Easing.quad)(dissolveProgress);
    return {
      activeShot,
      outgoingShot,
      shotIndex,
      localFrame,
      shotProgress,
      camPos: lerp3(prevCam.pos, curCam.pos, blend),
      camTarget: lerp3(prevCam.target, curCam.target, blend),
      fov: prevCam.fov + (curCam.fov - prevCam.fov) * blend,
      radialBlurStrength: curCam.blur,
      dissolveProgress,
      isDissolving,
      focusDistance: curCam.focusDistance,
      focusRange: curCam.focusRange,
      bokehScale: prevCam.bokehScale + (curCam.bokehScale - prevCam.bokehScale) * blend,
    };
  }

  return {
    activeShot,
    outgoingShot,
    shotIndex,
    localFrame,
    shotProgress,
    camPos: curCam.pos,
    camTarget: curCam.target,
    fov: curCam.fov,
    radialBlurStrength: curCam.blur,
    dissolveProgress,
    isDissolving,
    focusDistance: curCam.focusDistance,
    focusRange: curCam.focusRange,
    bokehScale: curCam.bokehScale,
  };
}

/**
 * Deterministic R3F camera applier wired to evaluateShotDirector().
 */
export const ShotDirectorCameraDriver: React.FC<{
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}> = ({ pos, target, fov }) => {
  const { camera } = useThree();
  useLayoutEffect(() => {
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.lookAt(target[0], target[1], target[2]);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, [camera, fov, pos, target]);
  return null;
};
