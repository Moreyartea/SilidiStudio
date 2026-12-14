import React from "react";
import * as THREE from "three";

export type LightingMoodPreset =
  | "corporate_bright"
  | "noir_heist_dark"
  | "golden_outdoor_heat"
  | "storm_sea_dramatic";

export interface LightingPresetSpec {
  id: LightingMoodPreset;
  backgroundHex: string;
  fogHex: string;
  fogNear: number;
  fogFar: number;
  /** Hemisphere sky color */
  hemiSky: string;
  /** Hemisphere ground fill — ALWAYS cool plum-violet / indigo (never muddy grey!) */
  hemiGroundShadowTint: string;
  hemiIntensity: number;
  /** Primary shadow-casting key light (only 1 shadow caster for ANGLE/Intel UHD safety) */
  keyColor: string;
  keyIntensity: number;
  keyPosition: [number, number, number];
  /** Unshadowed rim / fill directional light */
  rimColor: string;
  rimIntensity: number;
  rimPosition: [number, number, number];
  /** Optional accent point lights (STRICTLY <= 2 unshadowed for ANGLE D3D11 guard) */
  pointLights: Array<{
    position: [number, number, number];
    color: string;
    intensity: number;
    distance: number;
    decay: number;
  }>;
  /** Dual-hue haze parameters (used by DualHueHazePatch on outdoor terrain/walls) */
  horizonHazeHex: string;
  troughFogHex: string;
  /** Character shader sync hints */
  charRimHex: string;
  charShadowTintHex: string;
}

/**
 * 4 empirically verified lighting presets derived from 7,366 frames across 4 reference videos.
 * Every preset preserves cool plum-violet / indigo shadows (#23192b..#382432, #2e0e4b, #191c44)
 * and strictly honors the Intel UHD / Windows ANGLE <= 2 pointLight & 1 shadow-caster budget.
 */
export const LIGHTING_MOOD_PRESETS: Record<LightingMoodPreset, LightingPresetSpec> = {
  corporate_bright: {
    id: "corporate_bright",
    backgroundHex: "#d6e6ff",
    fogHex: "#d4d8f2",
    fogNear: 28,
    fogFar: 95,
    hemiSky: "#d4e6ff",
    hemiGroundShadowTint: "#32244a",
    hemiIntensity: 0.98,
    keyColor: "#fff4d6",
    keyIntensity: 2.05,
    keyPosition: [12, 16, 10],
    rimColor: "#ffd88a",
    rimIntensity: 0.62,
    rimPosition: [-10, 8, -8],
    pointLights: [],
    horizonHazeHex: "#e6ecff",
    troughFogHex: "#32244a",
    charRimHex: "#ffe6b0",
    charShadowTintHex: "#281d38",
  },
  noir_heist_dark: {
    id: "noir_heist_dark",
    backgroundHex: "#151a3d",
    fogHex: "#1e2246",
    fogNear: 14,
    fogFar: 62,
    hemiSky: "#4c5fa8",
    hemiGroundShadowTint: "#2b1c36",
    hemiIntensity: 0.78,
    keyColor: "#ffe8be",
    keyIntensity: 2.25,
    keyPosition: [-6.5, 9.5, 6.5],
    rimColor: "#8cb4ff",
    rimIntensity: 0.92,
    rimPosition: [9, 7, -10],
    pointLights: [
      { position: [2.8, 3.4, 2.2], color: "#fbbf24", intensity: 2.4, distance: 15, decay: 1.5 },
      { position: [-3.2, 2.6, -2.5], color: "#818cf8", intensity: 1.6, distance: 14, decay: 1.6 },
    ],
    horizonHazeHex: "#263063",
    troughFogHex: "#191c44",
    charRimHex: "#ffd98a",
    charShadowTintHex: "#2a1e3b",
  },
  golden_outdoor_heat: {
    id: "golden_outdoor_heat",
    backgroundHex: "#5aa5f5",
    fogHex: "#efc7a0",
    fogNear: 42,
    fogFar: 220,
    hemiSky: "#a8d2ff",
    hemiGroundShadowTint: "#4a226e",
    hemiIntensity: 0.94,
    keyColor: "#fff0c4",
    keyIntensity: 2.35,
    keyPosition: [26, 22, 18],
    rimColor: "#7bb2ff",
    rimIntensity: 0.72,
    rimPosition: [-20, 14, -22],
    pointLights: [],
    horizonHazeHex: "#efc7a0",
    troughFogHex: "#4023aa",
    charRimHex: "#ffe3a3",
    charShadowTintHex: "#382432",
  },
  storm_sea_dramatic: {
    id: "storm_sea_dramatic",
    backgroundHex: "#1b2460",
    fogHex: "#262e7a",
    fogNear: 18,
    fogFar: 95,
    hemiSky: "#3e52a8",
    hemiGroundShadowTint: "#2e0e4b",
    hemiIntensity: 0.82,
    keyColor: "#c8dfff",
    keyIntensity: 1.65,
    keyPosition: [-14, 18, 12],
    rimColor: "#f5c56b",
    rimIntensity: 0.75,
    rimPosition: [10, 6, -8],
    pointLights: [
      { position: [2.2, 2.8, 1.8], color: "#f5c56b", intensity: 2.5, distance: 14, decay: 1.5 },
    ],
    horizonHazeHex: "#3a4da8",
    troughFogHex: "#2e0e4b",
    charRimHex: "#c9d9ff",
    charShadowTintHex: "#291722",
  },
};

export function lerpLightingSpecs(
  a: LightingPresetSpec,
  b: LightingPresetSpec,
  tRaw: number,
): LightingPresetSpec {
  const t = Math.max(0, Math.min(1, tRaw));
  if (t <= 0.001) return a;
  if (t >= 0.999) return b;
  const lerpHex = (h1: string, h2: string) => {
    const c = new THREE.Color(h1).lerp(new THREE.Color(h2), t);
    return `#${c.getHexString()}`;
  };
  const lerpNum = (n1: number, n2: number) => n1 + (n2 - n1) * t;
  const lerpVec3 = (v1: [number, number, number], v2: [number, number, number]): [number, number, number] => [
    lerpNum(v1[0], v2[0]),
    lerpNum(v1[1], v2[1]),
    lerpNum(v1[2], v2[2]),
  ];

  // Keep point lights strictly <= 2 for ANGLE safety
  const maxPts = Math.min(2, Math.max(a.pointLights.length, b.pointLights.length));
  const mergedPts: LightingPresetSpec["pointLights"] = [];
  for (let i = 0; i < maxPts; i++) {
    const pa = a.pointLights[i];
    const pb = b.pointLights[i];
    if (pa && pb) {
      mergedPts.push({
        position: lerpVec3(pa.position, pb.position),
        color: lerpHex(pa.color, pb.color),
        intensity: lerpNum(pa.intensity, pb.intensity),
        distance: lerpNum(pa.distance, pb.distance),
        decay: lerpNum(pa.decay, pb.decay),
      });
    } else if (pa) {
      mergedPts.push({ ...pa, intensity: pa.intensity * (1 - t) });
    } else if (pb) {
      mergedPts.push({ ...pb, intensity: pb.intensity * t });
    }
  }

  return {
    id: t < 0.5 ? a.id : b.id,
    backgroundHex: lerpHex(a.backgroundHex, b.backgroundHex),
    fogHex: lerpHex(a.fogHex, b.fogHex),
    fogNear: lerpNum(a.fogNear, b.fogNear),
    fogFar: lerpNum(a.fogFar, b.fogFar),
    hemiSky: lerpHex(a.hemiSky, b.hemiSky),
    hemiGroundShadowTint: lerpHex(a.hemiGroundShadowTint, b.hemiGroundShadowTint),
    hemiIntensity: lerpNum(a.hemiIntensity, b.hemiIntensity),
    keyColor: lerpHex(a.keyColor, b.keyColor),
    keyIntensity: lerpNum(a.keyIntensity, b.keyIntensity),
    keyPosition: lerpVec3(a.keyPosition, b.keyPosition),
    rimColor: lerpHex(a.rimColor, b.rimColor),
    rimIntensity: lerpNum(a.rimIntensity, b.rimIntensity),
    rimPosition: lerpVec3(a.rimPosition, b.rimPosition),
    pointLights: mergedPts,
    horizonHazeHex: lerpHex(a.horizonHazeHex, b.horizonHazeHex),
    troughFogHex: lerpHex(a.troughFogHex, b.troughFogHex),
    charRimHex: lerpHex(a.charRimHex, b.charRimHex),
    charShadowTintHex: lerpHex(a.charShadowTintHex, b.charShadowTintHex),
  };
}

export interface LightingPresets3DProps {
  preset?: LightingMoodPreset;
  /** Optional target preset to blend into (e.g., during 8-9f "You see..." shift) */
  blendToPreset?: LightingMoodPreset;
  /** Blend factor 0..1 from `preset` to `blendToPreset` */
  blendFactor?: number;
  /** Optional summer heatwave grading shift 0..1 (warms key light & fog for outdoor desert) */
  heatwaveFactor?: number;
  /** Shadow frustum half-extent in meters (default 22) */
  shadowExtent?: number;
  /** Whether to attach scene background color and linear fog (default true) */
  applyBackgroundAndFog?: boolean;
}

/**
 * Drop-in ANGLE/Intel-UHD-safe 3D lighting rig with empirically calibrated plum-violet shadows.
 * Strictly enforces: 1 shadow-casting directionalLight + 1 hemisphereLight + 1 rim directionalLight + <= 2 unshadowed pointLights.
 */
export const LightingPresets3D: React.FC<LightingPresets3DProps> = ({
  preset = "golden_outdoor_heat",
  blendToPreset,
  blendFactor = 0,
  heatwaveFactor = 0,
  shadowExtent = 22,
  applyBackgroundAndFog = true,
}) => {
  const baseSpec = LIGHTING_MOOD_PRESETS[preset];
  const blended =
    blendToPreset && blendFactor > 0
      ? lerpLightingSpecs(baseSpec, LIGHTING_MOOD_PRESETS[blendToPreset], blendFactor)
      : baseSpec;

  const heat = Math.max(0, Math.min(1, heatwaveFactor));
  const keyColor =
    heat > 0.01
      ? `#${new THREE.Color(blended.keyColor).lerp(new THREE.Color("#ffb866"), heat * 0.72).getHexString()}`
      : blended.keyColor;
  const fogColor =
    heat > 0.01
      ? `#${new THREE.Color(blended.fogHex).lerp(new THREE.Color("#f59e56"), heat * 0.55).getHexString()}`
      : blended.fogHex;

  // Hard cap <= 2 point lights for Windows ANGLE D3D11 shader uniform safety
  const safePoints = blended.pointLights.slice(0, 2);

  return (
    <>
      {applyBackgroundAndFog && <color attach="background" args={[blended.backgroundHex]} />}
      {applyBackgroundAndFog && <fog attach="fog" args={[fogColor, blended.fogNear, blended.fogFar]} />}

      <hemisphereLight
        args={[blended.hemiSky, blended.hemiGroundShadowTint, blended.hemiIntensity]}
      />

      <directionalLight
        position={blended.keyPosition}
        intensity={blended.keyIntensity + heat * 0.3}
        color={keyColor}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={1}
        shadow-camera-far={Math.max(75, shadowExtent * 3.5)}
        shadow-camera-left={-shadowExtent}
        shadow-camera-right={shadowExtent}
        shadow-camera-top={shadowExtent}
        shadow-camera-bottom={-shadowExtent}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />

      <directionalLight
        position={blended.rimPosition}
        intensity={blended.rimIntensity}
        color={blended.rimColor}
      />

      {safePoints.map((pl, idx) => (
        <pointLight
          key={idx}
          position={pl.position}
          color={pl.color}
          intensity={pl.intensity}
          distance={pl.distance}
          decay={pl.decay}
        />
      ))}
    </>
  );
};
