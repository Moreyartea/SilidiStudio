import React, { useEffect, useMemo } from "react";
import { interpolate } from "remotion";
import * as THREE from "three";
import {
  applyDualHueHazeToMaterial,
  DualHueBackdrop3D,
  StylizedWaterOilHalo3D,
  VolumetricLightShafts3D,
} from "../components/three/AtmosphericEffects3D";
import {
  Character25D,
  type Character25DEyeStyle,
  type Character25DMouthStyle,
  type Character25DPreset,
  type Character25DStance,
} from "../components/three/Character25D";
import {
  ComicPuffSmoke2D3D,
  ComicSparkle2D3D,
  ImpactBurst2D3D,
  SpeedLines2D3D,
} from "../components/three/ComicVfx3D";
import {
  HingedDoor3D,
  InkBox,
  InkCylinder,
  InteractiveBreakerBox3D,
  RadialWallWash3D,
} from "../components/three/InkOutline3D";
import { LightingPresets3D } from "../components/three/LightingPresets3D";
import { PostEffects3D } from "../components/three/PostEffects3D";
import {
  evaluateShotDirector,
  ShotDirectorCameraDriver,
  type DirectorShotSpec,
} from "../components/three/ShotDirector3D";
import type { EpisodeStageProps } from "./types";

/**
 * Pass #7 Art-Direction Manifesto Showcase (284f = 9.47s @ 30fps):
 * ZERO unnecessary hard cuts inside any single world!
 *   - Seg 1 (F000..F102): ONE continuous multi-waypoint canyon shot (focus lever -> pull back -> 45° MCU orbit!)
 *   - Seg 2 (F103..F198): 9f match_dissolve -> ONE continuous noir room shot (MCU -> room/lantern -> breaker & pillar glide!)
 *   - Seg 3 (F199..F283): 8f short_dissolve -> ONE continuous storm sea shot (close on pouring oil pot -> crane out to wide ship + oil halo!)
 * Harmonious thematic outfits per world: engineer (Canyon) -> noir_detective (Noir Room) -> storm_sailor (Storm Sea)!
 */
const QA_SHOTS: DirectorShotSpec[] = [
  // Seg 1 (0.00 - 3.43s, F000..F102): UNBROKEN ONE-TAKE CANYON CHOREOGRAPHY (0 hard cuts!)
  {
    id: "seg1_canyon_onetake",
    startFrame: 0,
    endFrame: 102,
    preset: "storytelling_orbit_45",
    startPos: [0.68, 1.38, 3.72],
    startTarget: [0.22, 1.14, 0.0],
    fov: 46,
    focusRange: 3.1,
    transitionIn: "open",
    lightingPreset: "golden_outdoor_heat",
    waypoints: [
      // Beat 1: Focus directly on character gripping & pulling the red lever ball!
      { t: 0.0, pos: [0.66, 1.38, 3.85], target: [0.22, 1.14, 0.0], fov: 46, focusDistance: 3.85, bokehScale: 1.65 },
      // Beat 2: Smooth pull-out revealing full stepped canyon, crossing sign, tool crate & recoil shock
      { t: 0.36, pos: [0.34, 1.5, 5.15], target: [0.05, 1.22, 0.0], fov: 48, focusDistance: 5.15, bokehScale: 0.75 },
      // Beat 3: Continuous 45° sweep inward (no cut!)
      { t: 0.66, pos: [0.98, 1.5, 3.05], target: [0.02, 1.4, 0.0], fov: 45, focusDistance: 3.2, bokehScale: 1.15 },
      // Beat 4: Lands tight on MCU angry purple face + ear steam!
      { t: 1.0, pos: [1.49, 1.6, 1.38], target: [0.0, 1.56, 0.0], fov: 42, focusDistance: 2.05, bokehScale: 1.55 },
    ],
  },
  // Seg 2 (3.43 - 6.60s, F103..F198): 9f match_dissolve -> UNBROKEN ONE-TAKE NOIR ROOM CHOREOGRAPHY (0 hard cuts!)
  {
    id: "seg2_noir_onetake",
    startFrame: 103,
    endFrame: 198,
    preset: "glide_truck_parallax",
    startPos: [1.49, 1.6, 1.38],
    startTarget: [0.0, 1.56, 0.0],
    fov: 42,
    focusRange: 3.6,
    transitionIn: "match_dissolve",
    dissolveFrames: 9,
    lightingPreset: "noir_heist_dark",
    waypoints: [
      // Beat 1: Matched MCU settling right after F103..F112 9f dissolve
      { t: 0.0, pos: [1.49, 1.6, 1.38], target: [0.0, 1.56, 0.0], fov: 42, focusDistance: 2.05, bokehScale: 0.7 },
      // Beat 2: Pulls open cleanly to reveal detective in camel trenchcoat, lantern grip, filing cabinet, wall clock & breaker box
      { t: 0.34, pos: [0.22, 1.34, 3.88], target: [0.1, 1.16, 0.0], fov: 48, focusDistance: 3.9, bokehScale: 0.0 },
      // Beat 3: Sweeps left past foreground inked pillar spotlighting lantern glow & breaker LED snap!
      { t: 0.66, pos: [-1.52, 1.36, 4.18], target: [0.08, 1.24, -0.3], fov: 48, focusDistance: 4.2, bokehScale: 0.0 },
      // Beat 4: Crisp zero-blur lateral glide across room right to desk & warm sconce
      { t: 1.0, pos: [1.55, 1.34, 3.82], target: [0.38, 1.16, 0.0], fov: 48, focusDistance: 3.9, bokehScale: 0.0 },
    ],
  },
  // Seg 3 (6.63 - 9.47s, F199..F283): 8f short_dissolve -> UNBROKEN ONE-TAKE STORM SEA CHOREOGRAPHY (0 hard cuts!)
  {
    id: "seg3_storm_onetake",
    startFrame: 199,
    endFrame: 283,
    preset: "pull_out_reveal",
    startPos: [-0.22, 1.56, 2.85],
    startTarget: [-0.42, 1.1, -0.1],
    fov: 48,
    transitionIn: "short_dissolve",
    dissolveFrames: 8,
    lightingPreset: "storm_sea_dramatic",
    waypoints: [
      // Beat 1: Spotlights sailor in yellow slicker right beside the tilted copper oil pot pouring golden oil!
      { t: 0.0, pos: [-0.22, 1.56, 2.85], target: [-0.42, 1.1, -0.1], fov: 48, bokehScale: 0.0 },
      // Beat 2: Pulls back smoothly showing ship wheel, oil barrels, striped sail, rigging & rain streaks
      { t: 0.45, pos: [1.22, 2.38, 5.15], target: [0.0, 0.85, -1.0], fov: 50, bokehScale: 0.0 },
      // Beat 3: Elevated crane sweep showcasing whole inked ship calm inside golden-amber StylizedWaterOilHalo3D halo!
      { t: 1.0, pos: [2.75, 4.15, 8.15], target: [0.0, 0.35, -2.0], fov: 52, bokehScale: 0.0 },
    ],
  },
];

// --- PROCEDURAL PBR-STYLE TEXTURES ---

function createStriatedCliffTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  if (g) {
    const bands = ["#c84d28", "#d96b34", "#9e331f", "#e08444", "#b43c22", "#7c262c"];
    for (let y = 0; y < 512; y += 14) {
      g.fillStyle = bands[(y / 14) % bands.length];
      g.fillRect(0, y, 512, 16);
      g.fillStyle = "rgba(42, 22, 48, 0.22)";
      g.fillRect(0, y + 11, 512, 4);
    }
    for (let i = 0; i < 240; i++) {
      g.fillStyle = i % 2 === 0 ? "rgba(255,215,168,0.14)" : "rgba(42,16,42,0.22)";
      g.fillRect((i * 53) % 512, (i * 31) % 512, 28 + (i % 52), 5 + (i % 4));
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function createLayeredDesertEarthTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  if (g) {
    const baseGrad = g.createLinearGradient(0, 0, 512, 512);
    baseGrad.addColorStop(0, "#c87942");
    baseGrad.addColorStop(0.35, "#d89056");
    baseGrad.addColorStop(0.7, "#b66435");
    baseGrad.addColorStop(1, "#c87942");
    g.fillStyle = baseGrad;
    g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 6) {
      const wave = Math.sin(y * 0.08) * 14;
      g.strokeStyle = y % 12 === 0 ? "rgba(92, 44, 38, 0.22)" : "rgba(248, 198, 140, 0.16)";
      g.lineWidth = 3 + (y % 4);
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(170, y + wave, 340, y - wave, 512, y);
      g.stroke();
    }
    for (let i = 0; i < 1400; i++) {
      const x = (i * 197 + (i % 13) * 29) % 512;
      const y = (i * 313 + (i % 7) * 41) % 512;
      g.fillStyle =
        i % 3 === 0
          ? "rgba(62, 32, 46, 0.24)"
          : i % 3 === 1
            ? "rgba(255, 224, 178, 0.20)"
            : "rgba(138, 66, 38, 0.26)";
      g.fillRect(x, y, 2 + (i % 6), 1.5 + (i % 3));
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  return tex;
}

function createDenseBallastTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#483a58";
    g.fillRect(0, 0, 512, 512);
    const stones = ["#645274", "#554466", "#7a668a", "#3c2e4a", "#8b7496", "#4f3e5f"];
    for (let i = 0; i < 1600; i++) {
      const x = (i * 131 + (i % 19) * 17) % 512;
      const y = (i * 257 + (i % 23) * 11) % 512;
      g.fillStyle = stones[i % stones.length];
      g.beginPath();
      g.ellipse(x, y, 4 + (i % 7), 3 + (i % 5), (i % 6) * 0.5, 0, Math.PI * 2);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 14);
  return tex;
}

function createWeatheredWoodTexture(baseHex: string, grainHex: string, plankCount = 4): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = baseHex;
    g.fillRect(0, 0, 512, 512);
    const plankH = 512 / plankCount;
    for (let p = 0; p < plankCount; p++) {
      const py = p * plankH;
      g.fillStyle = p % 2 === 0 ? "rgba(255, 225, 185, 0.06)" : "rgba(22, 12, 28, 0.12)";
      g.fillRect(0, py, 512, plankH);
      for (let f = 0; f < 32; f++) {
        const fy = py + (f / 32) * plankH;
        g.strokeStyle = f % 3 === 0 ? grainHex : "rgba(28, 16, 22, 0.22)";
        g.lineWidth = 1.5 + (f % 3);
        g.beginPath();
        g.moveTo(0, fy);
        g.bezierCurveTo(160, fy + Math.sin(f + p) * 4, 340, fy - Math.cos(f) * 4, 512, fy);
        g.stroke();
      }
      g.fillStyle = "rgba(18, 10, 22, 0.55)";
      g.fillRect(0, py, 512, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWeatheredSteelRailTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, "#7c4534");
    grad.addColorStop(0.18, "#6f7a8c");
    grad.addColorStop(0.5, "#cfd8e6");
    grad.addColorStop(0.82, "#6f7a8c");
    grad.addColorStop(1, "#7c4534");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 240; i++) {
      g.fillStyle = i % 3 === 0 ? "rgba(154, 72, 44, 0.28)" : "rgba(255, 255, 255, 0.14)";
      g.fillRect((i * 37) % 256, (i * 43) % 512, 12, 26);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 10);
  return tex;
}

function createNoirMasonryTexture(palette: string[], mortarHex: string, withCornerAO = true): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = mortarHex;
    g.fillRect(0, 0, 512, 512);
    const rows = 8;
    const cols = 4;
    const bh = 512 / rows;
    const bw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      const xOff = (r % 2) * (bw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const bx = col * bw + xOff + 3;
        const by = r * bh + 3;
        const h = Math.abs(Math.sin(r * 17.3 + col * 31.7) * 43758.5453);
        const pick = Math.floor((h - Math.floor(h)) * palette.length);
        g.fillStyle = palette[pick];
        g.fillRect(bx, by, bw - 6, bh - 6);
        g.fillStyle = "rgba(210, 222, 255, 0.06)";
        g.fillRect(bx, by, bw - 6, 4);
        g.fillStyle = "rgba(12, 10, 28, 0.22)";
        g.fillRect(bx, by + bh - 11, bw - 6, 5);
      }
    }
    for (let i = 0; i < 1600; i++) {
      const x = (i * 173 + (i % 17) * 19) % 512;
      const y = (i * 283 + (i % 13) * 23) % 512;
      g.fillStyle = i % 2 === 0 ? "rgba(10, 8, 24, 0.18)" : "rgba(180, 195, 255, 0.07)";
      g.fillRect(x, y, 2 + (i % 4), 2 + (i % 3));
    }
    if (withCornerAO) {
      const aoTop = g.createLinearGradient(0, 0, 0, 140);
      aoTop.addColorStop(0, "rgba(12, 10, 30, 0.48)");
      aoTop.addColorStop(1, "rgba(12, 10, 30, 0.0)");
      g.fillStyle = aoTop;
      g.fillRect(0, 0, 512, 140);
      const aoBot = g.createLinearGradient(0, 390, 0, 512);
      aoBot.addColorStop(0, "rgba(12, 10, 30, 0.0)");
      aoBot.addColorStop(1, "rgba(12, 10, 30, 0.55)");
      g.fillStyle = aoBot;
      g.fillRect(0, 390, 512, 122);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function createWarmGlowPoolTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, "rgba(255, 232, 156, 0.85)");
    grad.addColorStop(0.38, "rgba(251, 191, 36, 0.44)");
    grad.addColorStop(0.72, "rgba(245, 158, 11, 0.14)");
    grad.addColorStop(1, "rgba(245, 158, 11, 0.0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStripedSailTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  if (g) {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 === 0 ? "#a92836" : "#dfd4e8";
      g.fillRect(i * 32, 0, 32, 256);
    }
    const shad = g.createLinearGradient(0, 0, 0, 256);
    shad.addColorStop(0, "rgba(26, 20, 62, 0.35)");
    shad.addColorStop(0.5, "rgba(26, 20, 62, 0.05)");
    shad.addColorStop(1, "rgba(26, 20, 62, 0.42)");
    g.fillStyle = shad;
    g.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SteppedMesa: React.FC<{
  position: [number, number, number];
  scale?: [number, number, number];
  rotationY?: number;
  material: THREE.Material;
  castShadow?: boolean;
}> = ({ position, scale = [1, 1, 1], rotationY = 0, material, castShadow = false }) => (
  <group position={position} scale={scale} rotation={[0, rotationY, 0]}>
    <mesh position={[0, 1.3, 0]} castShadow={castShadow} receiveShadow material={material}>
      <cylinderGeometry args={[3.4, 5.2, 2.6, 7]} />
    </mesh>
    <mesh position={[0.25, 4.1, -0.15]} rotation={[0, 0.35, 0]} castShadow={castShadow} receiveShadow material={material}>
      <cylinderGeometry args={[2.35, 3.35, 3.2, 7]} />
    </mesh>
    <mesh position={[-0.2, 6.45, 0.1]} rotation={[0, 0.72, 0]} castShadow={castShadow} receiveShadow material={material}>
      <cylinderGeometry args={[1.65, 2.2, 1.7, 6]} />
    </mesh>
    <mesh position={[2.6, 2.2, 0.8]} rotation={[0, 0.5, 0]} receiveShadow material={material}>
      <cylinderGeometry args={[1.45, 2.4, 2.4, 6]} />
    </mesh>
  </group>
);

export const SilidiUpgradeQaStage: React.FC<EpisodeStageProps> = ({
  globalFrame,
  fps,
  mouthOpen,
  discreteMouth,
}) => {
  const dir = evaluateShotDirector(QA_SHOTS, globalFrame);

  const noirEnter = interpolate(globalFrame, [103, 112], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const stormBlend = interpolate(globalFrame, [199, 207], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const outdoorOpacity = 1 - noirEnter;
  const noirOpacity = noirEnter * (1 - stormBlend);
  const stormOpacity = stormBlend;

  const heatwaveFactor =
    globalFrame < 112
      ? interpolate(globalFrame, [62, 98], [0.12, 0.88], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 0;

  const textures = useMemo(() => {
    const cliffTex = createStriatedCliffTexture();
    const earthTex = createLayeredDesertEarthTexture();
    const ballastTex = createDenseBallastTexture();
    const tieWoodTex = createWeatheredWoodTexture("#56362b", "#351e18", 3);
    const steelRailTex = createWeatheredSteelRailTexture();
    const noirWallTex = createNoirMasonryTexture(
      ["#263266", "#2e3c76", "#212b5a", "#353c72", "#28305e", "#1e2652"],
      "#141838",
      true,
    );
    const noirFloorTex = createNoirMasonryTexture(
      ["#3b2e5a", "#443666", "#352852", "#4b3b6e", "#382c56"],
      "#1c1530",
      false,
    );
    const deskWoodTex = createWeatheredWoodTexture("#63403c", "#3a2124", 4);
    const deckWoodTex = createWeatheredWoodTexture("#6c4534", "#3d221c", 6);
    const warmGlowTex = createWarmGlowPoolTexture();
    const sailTex = createStripedSailTexture();
    return {
      cliffTex,
      earthTex,
      ballastTex,
      tieWoodTex,
      steelRailTex,
      noirWallTex,
      noirFloorTex,
      deskWoodTex,
      deckWoodTex,
      warmGlowTex,
      sailTex,
    };
  }, []);

  const { canyonGroundMat, canyonCliffMat, canyonTroughMat } = useMemo(() => {
    const ground = new THREE.MeshStandardMaterial({
      map: textures.earthTex,
      color: "#ffffff",
      roughness: 0.9,
      metalness: 0.02,
      transparent: true,
      opacity: 1,
    });
    const cliff = new THREE.MeshStandardMaterial({
      map: textures.cliffTex,
      color: "#ffffff",
      roughness: 0.88,
      metalness: 0.02,
      transparent: true,
      opacity: 1,
    });
    const trough = new THREE.MeshStandardMaterial({
      color: "#522f78",
      roughness: 0.94,
      metalness: 0.0,
      transparent: true,
      opacity: 1,
    });
    applyDualHueHazeToMaterial(ground, {
      horizonColor: "#efc7a0",
      troughColor: "#4023aa",
      troughY: -4.0,
      horizonY: 9.0,
      fogNear: 10.0,
      fogFar: 58.0,
      strength: 0.82,
    });
    applyDualHueHazeToMaterial(cliff, {
      horizonColor: "#efc7a0",
      troughColor: "#4023aa",
      troughY: -3.5,
      horizonY: 11.0,
      fogNear: 12.0,
      fogFar: 55.0,
      strength: 0.78,
    });
    applyDualHueHazeToMaterial(trough, {
      horizonColor: "#efc7a0",
      troughColor: "#4023aa",
      troughY: -5.0,
      horizonY: 4.0,
      fogNear: 6.0,
      fogFar: 42.0,
      strength: 0.9,
    });
    return { canyonGroundMat: ground, canyonCliffMat: cliff, canyonTroughMat: trough };
  }, [textures]);

  canyonGroundMat.opacity = outdoorOpacity;
  canyonCliffMat.opacity = outdoorOpacity;
  canyonTroughMat.opacity = outdoorOpacity;

  useEffect(() => {
    return () => {
      Object.values(textures).forEach((t) => t.dispose());
      canyonGroundMat.dispose();
      canyonCliffMat.dispose();
      canyonTroughMat.dispose();
    };
  }, [canyonCliffMat, canyonGroundMat, canyonTroughMat, textures]);

  // --- PASS #7 HARMONIOUS THEMATIC OUTFITS + SMOOTH CONTINUOUS JOINT INTERPOLATION ---
  const heroPreset: Character25DPreset =
    globalFrame < 112 ? "engineer" : globalFrame < 203 ? "noir_detective" : "storm_sailor";

  const isSeg1Grip = globalFrame < 35;
  const isSeg1Hold = globalFrame >= 35 && globalFrame <= 61;
  const isSeg1Rage = globalFrame >= 62 && globalFrame < 113;
  const isSeg2NoirTalk = globalFrame >= 113 && globalFrame < 155;
  const isSeg2NoirInspect = globalFrame >= 155 && globalFrame < 199;
  const isSeg3StormDeck = globalFrame >= 199 && globalFrame < 260;
  const isClosingHold = globalFrame >= 260;
  const isFreeze = isSeg1Hold || isClosingHold;

  const stance: Character25DStance = isSeg1Hold
    ? "startle_recoil"
    : isSeg1Rage
      ? globalFrame >= 80
        ? "hands_on_hips"
        : "point_angry"
      : isSeg2NoirTalk
        ? "gesture_explain"
        : isSeg2NoirInspect
          ? "lean_inspect"
          : isSeg3StormDeck
            ? "lean_forward_talk"
            : isClosingHold
              ? "hands_on_hips"
              : "stand";

  const poseAngle: "front" | "three_quarter_left" | "three_quarter_right" = isSeg1Grip
    ? "three_quarter_right"
    : isSeg1Hold
      ? "front"
      : isSeg1Rage || isClosingHold
        ? "three_quarter_left"
        : "three_quarter_right";

  // Smoothly interpolated torso lean & head tilt across beats (1f snap ONLY on F035 shock recoil!)
  const bodyLean =
    globalFrame < 35
      ? interpolate(globalFrame, [0, 20, 27], [0.04, 0.11, 0.07], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : globalFrame <= 61
        ? -0.12
        : globalFrame < 113
          ? interpolate(globalFrame, [62, 70], [-0.1, 0.1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
          : globalFrame < 155
            ? interpolate(globalFrame, [113, 121], [0.09, 0.05], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
            : globalFrame < 199
              ? interpolate(globalFrame, [155, 163], [0.05, 0.11], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
              : globalFrame < 260
                ? interpolate(globalFrame, [199, 208], [0.05, 0.09], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
                : interpolate(globalFrame, [260, 266], [0.08, -0.05], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const headTilt = isSeg1Hold ? -0.09 : isSeg1Rage ? 0.07 : isClosingHold ? 0.06 : bodyLean * 0.45;

  // Foot-anchored Squash & Stretch bounce on F035 recoil landing
  const squashStretch: [number, number] =
    globalFrame === 35 || globalFrame === 36
      ? [1.09, 0.91]
      : globalFrame === 37 || globalFrame === 38
        ? [0.96, 1.04]
        : globalFrame === 39
          ? [1.02, 0.98]
          : [1, 1];

  const angerLevel =
    globalFrame >= 70 && globalFrame < 113
      ? interpolate(globalFrame, [70, 82], [0, 0.86], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 0;
  const angerSteam = globalFrame >= 78 && globalFrame < 113;

  // Localized facial color zones (warm blush in sunny canyon/closing, cool under-eye tension in noir!)
  const faceBlush = globalFrame < 35 ? 0.35 : isClosingHold ? 0.42 : 0;
  const underEyeShadow = globalFrame >= 136 && globalFrame <= 198 ? 0.58 : 0;

  // 3-Frame Corporate Smile -> Slit -> Unblinking Predator Stare Pivot at F136..F154
  const isPredatorPivot = globalFrame >= 136 && globalFrame <= 154;
  const eyeStyle: Character25DEyeStyle = isSeg1Hold
    ? "wide_shock"
    : globalFrame >= 68 && globalFrame < 113
      ? "angry"
      : globalFrame >= 136 && globalFrame <= 138
        ? "squint_happy"
        : globalFrame === 139
          ? "slit_flat"
          : globalFrame >= 140 && globalFrame <= 154
            ? "predator_stare"
            : isClosingHold
              ? "squint_happy"
              : "calm_half";

  const mouthStyle: Character25DMouthStyle = isSeg1Hold
    ? "shocked"
    : globalFrame >= 72 && globalFrame < 113
      ? "grit_anger"
      : isPredatorPivot
        ? "corporate_grid_grin"
        : isClosingHold
          ? "d_tongue_happy"
          : "auto";

  const disableHeroBlink = globalFrame >= 140 && globalFrame <= 154;
  const heroPupilScale = globalFrame >= 140 && globalFrame <= 154 ? 0.72 : 1.0;

  const shipSway = stormOpacity > 0.01 ? Math.sin((globalFrame / fps) * 2.1) * 0.045 * stormOpacity : 0;
  const charScale = 1.08;
  const charY =
    0.095 * outdoorOpacity + 0.018 * noirOpacity + (0.145 + shipSway * 0.6) * stormOpacity;

  // Anticipation -> Fast Yank on Red Switch Lever
  const leverPullT =
    globalFrame < 20
      ? interpolate(globalFrame, [6, 19], [0, -0.18], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(globalFrame, [20, 27], [-0.18, 1.0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const leverAngle = 0.06 + leverPullT * 0.24;
  const leverBaseX = 0.54;
  const leverBaseZ = 0.05;
  const leverPivotY = 0.66;
  const leverRodLen = 0.58;
  const knobWorld: [number, number, number] = [
    leverBaseX - Math.sin(leverAngle) * leverRodLen,
    leverPivotY + Math.cos(leverAngle) * leverRodLen,
    leverBaseZ,
  ];

  // Noir Desk & Vintage Caged Brass Lantern Arched Wire Handle World Target
  const deskPos: [number, number, number] = [0.92, 0, 0.04];
  const lanternLocal: [number, number, number] = [-0.38, 0.925, 0.04];
  const lanternHandleWorld: [number, number, number] = [
    deskPos[0] + lanternLocal[0],
    deskPos[1] + lanternLocal[1] + 0.31,
    deskPos[2] + lanternLocal[2],
  ];

  const ikRightHandWorld: [number, number, number] | undefined = isSeg1Grip
    ? knobWorld
    : globalFrame >= 118 && globalFrame < 199
      ? lanternHandleWorld
      : undefined;

  const noirDoorOpenDeg = interpolate(globalFrame, [118, 134], [6, 56], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const breakerWorkLedOn = globalFrame < 172;
  const clockAngle = (globalFrame / fps) * 1.4;

  const charRimColor =
    stormOpacity > 0.5 ? "#d8e8ff" : noirOpacity > 0.45 ? "#fff4c2" : "#ffe6ad";
  const charShadowTint =
    stormOpacity > 0.5 ? "#221238" : noirOpacity > 0.45 ? "#261b42" : "#382432";
  const charRimIntensity = 1.0 + noirOpacity * 0.62 + stormOpacity * 0.52;
  const charShadowContrast = 1.0 + noirOpacity * 0.52 + stormOpacity * 0.48;
  const diagonalShadowCut =
    noirOpacity > 0.35
      ? { angleDeg: -34, offset: 8, opacity: 0.48 * noirOpacity }
      : stormOpacity > 0.35
        ? { angleDeg: -28, offset: 14, opacity: 0.36 * stormOpacity }
        : undefined;

  const lightingPreset = globalFrame < 199 ? "golden_outdoor_heat" : "noir_heist_dark";
  const lightingBlendTo = globalFrame < 199 ? "noir_heist_dark" : "storm_sea_dramatic";
  const lightingBlendFactor = globalFrame < 199 ? noirEnter : stormBlend;

  return (
    <>
      <ShotDirectorCameraDriver pos={dir.camPos} target={dir.camTarget} fov={dir.fov} />

      <LightingPresets3D
        preset={lightingPreset}
        blendToPreset={lightingBlendTo}
        blendFactor={lightingBlendFactor}
        heatwaveFactor={heatwaveFactor}
        shadowExtent={16}
      />

      {/* ========================================================================
          SEGMENT 1: RICH COMPLEX STEPPED CANYON (ONE-TAKE, VARIABLE COMIC BORDERS)
         ======================================================================== */}
      {outdoorOpacity > 0.01 && (
        <group>
          <DualHueBackdrop3D
            horizonColor="#efc7a0"
            troughColor="#4023aa"
            radius={95}
            opacity={outdoorOpacity}
            frame={globalFrame}
            fps={fps}
          />
          <mesh position={[0, -3.2, -26]} rotation={[-Math.PI / 2, 0, 0]} material={canyonTroughMat}>
            <planeGeometry args={[95, 65]} />
          </mesh>
          <mesh position={[0, 0, -4]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={canyonGroundMat}>
            <planeGeometry args={[40, 40]} />
          </mesh>

          <SteppedMesa position={[-9.2, -0.2, -10.5]} scale={[1.05, 1.35, 1.35]} rotationY={0.28} material={canyonCliffMat} castShadow />
          <SteppedMesa position={[-10.4, -0.2, -21.5]} scale={[1.35, 1.75, 1.5]} rotationY={1.1} material={canyonCliffMat} />
          <SteppedMesa position={[9.6, -0.2, -13.5]} scale={[1.1, 1.45, 1.25]} rotationY={-0.65} material={canyonCliffMat} castShadow />
          <SteppedMesa position={[11.2, -0.2, -25.0]} scale={[1.4, 1.85, 1.4]} rotationY={0.42} material={canyonCliffMat} />
          <SteppedMesa position={[-3.8, -0.4, -36.0]} scale={[1.8, 1.65, 1.2]} rotationY={0.18} material={canyonCliffMat} />
          <SteppedMesa position={[5.4, -0.4, -42.0]} scale={[1.55, 1.4, 1.15]} rotationY={-0.9} material={canyonCliffMat} />

          {/* Dense Crushed-Stone Ballast + Hand-Inked Weathered Ties & Steel Rails */}
          <mesh position={[0, 0.04, -4]} receiveShadow>
            <boxGeometry args={[2.65, 0.08, 28]} />
            <meshStandardMaterial map={textures.ballastTex} color="#ffffff" roughness={0.95} transparent={outdoorOpacity < 0.99} opacity={outdoorOpacity} />
          </mesh>
          {Array.from({ length: 18 }, (_, i) => (
            <InkBox
              key={i}
              args={[2.0, 0.07, 0.22]}
              position={[0, 0.09, 5.5 - i * 0.95]}
              map={textures.tieWoodTex}
              color="#ffffff"
              roughness={0.86}
              opacity={outdoorOpacity}
              castShadow
              receiveShadow
              inkOpacity={0.78}
            />
          ))}
          {[-0.64, 0.64].map((rx, idx) => (
            <InkBox
              key={idx}
              args={[0.1, 0.12, 28]}
              position={[rx, 0.17, -4]}
              map={textures.steelRailTex}
              color="#ffffff"
              metalness={0.78}
              roughness={0.3}
              opacity={outdoorOpacity}
              castShadow
              receiveShadow
              inkOpacity={0.75}
            />
          ))}

          {/* Boulders + Stylized Desert Sagebrush Shrubs + Foreground Framing */}
          {[
            { pos: [-1.72, 0.18, -1.6] as [number, number, number], s: [0.58, 0.34, 0.48] as [number, number, number], col: "#a45534" },
            { pos: [-2.15, 0.12, -2.1] as [number, number, number], s: [0.32, 0.22, 0.28] as [number, number, number], col: "#7a4448" },
            { pos: [1.92, 0.22, -2.8] as [number, number, number], s: [0.68, 0.42, 0.52] as [number, number, number], col: "#9a4b32" },
            { pos: [1.52, 0.1, 0.85] as [number, number, number], s: [0.28, 0.16, 0.24] as [number, number, number], col: "#6e4454" },
            { pos: [-1.42, 0.11, 1.3] as [number, number, number], s: [0.26, 0.15, 0.22] as [number, number, number], col: "#7a4952" },
          ].map((b, bi) => (
            <mesh key={bi} position={b.pos} scale={b.s} rotation={[0.2 * bi, 0.7 * bi, 0.15 * bi]} castShadow receiveShadow>
              <dodecahedronGeometry args={[0.65, 0]} />
              <meshStandardMaterial color={b.col} roughness={0.9} transparent={outdoorOpacity < 0.99} opacity={outdoorOpacity} />
            </mesh>
          ))}
          {/* Desert Sagebrush Clusters beside Track */}
          {[
            [-2.25, 0.2, -0.35],
            [2.35, 0.22, -1.9],
            [-2.65, 0.24, -4.4],
          ].map(([sx, sy, sz], si) => (
            <group key={si} position={[sx, sy, sz]}>
              <mesh position={[0, 0, 0]} scale={[1.1, 0.8, 1.0]} castShadow>
                <dodecahedronGeometry args={[0.24, 0]} />
                <meshStandardMaterial color="#6d7c46" roughness={0.92} transparent={outdoorOpacity < 0.99} opacity={outdoorOpacity} />
              </mesh>
              <mesh position={[0.18, -0.05, 0.08]} scale={[0.8, 0.65, 0.8]}>
                <dodecahedronGeometry args={[0.18, 0]} />
                <meshStandardMaterial color="#58693b" roughness={0.92} transparent={outdoorOpacity < 0.99} opacity={outdoorOpacity} />
              </mesh>
            </group>
          ))}
          <mesh position={[-1.78, 0.28, 3.25]} scale={[0.85, 0.52, 0.65]} rotation={[0.1, 0.6, -0.15]} receiveShadow>
            <dodecahedronGeometry args={[0.75, 0]} />
            <meshStandardMaterial color="#472a3b" roughness={0.92} transparent={outdoorOpacity < 0.99} opacity={outdoorOpacity} />
          </mesh>

          {/* Slanted Wooden Trackside Tool Crate beside Lever */}
          <InkBox
            args={[0.52, 0.36, 0.42]}
            position={[1.18, 0.18, 0.32]}
            rotation={[0, -0.28, 0]}
            map={textures.tieWoodTex}
            color="#d8b694"
            roughness={0.85}
            opacity={outdoorOpacity}
            castShadow
            receiveShadow
          />

          {/* Classic White-and-Black X Railroad Crossing Signpost on Left */}
          <group position={[-1.58, 0, -2.35]} rotation={[0, 0.22, 0]}>
            <InkCylinder args={[0.05, 0.06, 2.25, 8]} position={[0, 1.12, 0]} color="#4b2e26" roughness={0.86} opacity={outdoorOpacity} castShadow />
            <InkBox args={[0.92, 0.14, 0.04]} position={[0, 1.98, 0.05]} rotation={[0, 0, 0.58]} color="#f8fafc" roughness={0.65} opacity={outdoorOpacity} castShadow />
            <InkBox args={[0.92, 0.14, 0.04]} position={[0, 1.98, 0.07]} rotation={[0, 0, -0.58]} color="#f8fafc" roughness={0.65} opacity={outdoorOpacity} castShadow />
          </group>

          {/* Inked Wooden Semaphore Signal Post + Background Telegraph Pole + Catenary Wire */}
          <group position={[2.05, 0, -0.8]}>
            <InkCylinder args={[0.075, 0.105, 3.8, 10]} position={[0, 1.9, 0]} map={textures.tieWoodTex} color="#e8d4c8" roughness={0.86} opacity={outdoorOpacity} castShadow receiveShadow />
            <InkBox args={[1.15, 0.09, 0.09]} position={[0, 3.35, 0]} map={textures.tieWoodTex} color="#f0dcd0" roughness={0.85} opacity={outdoorOpacity} castShadow />
            {[-0.45, -0.22, 0.22, 0.45].map((ix, iidx) => (
              <InkCylinder key={iidx} args={[0.03, 0.035, 0.09, 8]} position={[ix, 3.44, 0]} color="#e2e8f0" roughness={0.35} opacity={outdoorOpacity} />
            ))}
            <InkBox args={[0.78, 0.16, 0.04]} position={[-0.42, 2.72, 0.07]} rotation={[0, 0, 0.22]} color="#dc2626" roughness={0.5} opacity={outdoorOpacity} castShadow />
            <InkBox args={[0.12, 0.16, 0.02]} position={[-0.56, 2.69, 0.095]} rotation={[0, 0, 0.22]} color="#f8fafc" roughness={0.5} opacity={outdoorOpacity} />
          </group>
          {/* Second Distant Telegraph Pole + Hanging Wires */}
          <group position={[2.3, 0, -9.2]}>
            <InkCylinder args={[0.065, 0.09, 3.8, 8]} position={[0, 1.9, 0]} color="#4b2e26" roughness={0.86} opacity={outdoorOpacity} />
            <InkBox args={[1.05, 0.08, 0.08]} position={[0, 3.35, 0]} color="#5c392e" roughness={0.85} opacity={outdoorOpacity} />
          </group>
          {[-0.35, 0.35].map((wx, widx) => (
            <mesh key={widx} position={[2.18 + wx, 3.32, -5.0]} rotation={[Math.PI / 2, 0, -0.03]}>
              <cylinderGeometry args={[0.012, 0.012, 8.4, 5]} />
              <meshBasicMaterial color="#1e1426" transparent opacity={0.72 * outdoorOpacity} />
            </mesh>
          ))}

          {/* Trackside Milepost Marker */}
          <group position={[-1.42, 0, -0.65]}>
            <InkBox args={[0.14, 0.84, 0.12]} position={[0, 0.42, 0]} color="#f1e6d2" roughness={0.82} opacity={outdoorOpacity} castShadow receiveShadow />
            <InkBox args={[0.18, 0.08, 0.16]} position={[0, 0.84, 0]} color="#3b2634" roughness={0.8} opacity={outdoorOpacity} />
          </group>

          {/* Inked Diegetic 3D Red-Ball Switch Lever (LOCKED to World-Space 2-Bone IK!) */}
          <group position={[leverBaseX, 0, leverBaseZ]}>
            <InkBox args={[0.42, 0.16, 0.36]} position={[0, 0.08, 0]} color="#2c1d2e" roughness={0.78} opacity={outdoorOpacity} castShadow receiveShadow />
            <InkBox args={[0.26, 0.56, 0.24]} position={[0, 0.38, 0]} color="#3d2838" roughness={0.72} opacity={outdoorOpacity} castShadow receiveShadow />
            <group position={[0, leverPivotY, 0]} rotation={[0, 0, leverAngle]}>
              <InkCylinder args={[0.028, 0.032, leverRodLen, 10]} position={[0, leverRodLen * 0.5, 0]} color="#cbd5e1" roughness={0.32} metalness={0.72} opacity={outdoorOpacity} castShadow />
              <InkCylinder args={[0.042, 0.036, 0.06, 10]} position={[0, leverRodLen - 0.08, 0]} color="#facc15" roughness={0.35} metalness={0.6} opacity={outdoorOpacity} />
              <mesh position={[0, leverRodLen, 0]} castShadow>
                <sphereGeometry args={[0.082, 14, 14]} />
                <meshStandardMaterial color="#dc2626" roughness={0.26} metalness={0.25} transparent={outdoorOpacity < 0.99} opacity={outdoorOpacity} />
              </mesh>
            </group>
          </group>

          <ImpactBurst2D3D position={knobWorld} frame={globalFrame} triggerFrame={27} durationFrames={3} scale={0.72} lookAtCameraPos={dir.camPos} />
          <ComicSparkle2D3D position={[knobWorld[0] + 0.05, knobWorld[1] + 0.07, knobWorld[2] + 0.08]} frame={globalFrame} triggerFrame={29} durationFrames={4} scale={0.44} lookAtCameraPos={dir.camPos} />
          <SpeedLines2D3D position={[0, 1.35, 0.12]} frame={globalFrame} startFrame={35} durationFrames={6} lookAtCameraPos={dir.camPos} />
          <ComicPuffSmoke2D3D position={[0, 0.26, 0.14]} frame={globalFrame} triggerFrame={35} durationFrames={11} scale={1.15} lookAtCameraPos={dir.camPos} />
        </group>
      )}

      {/* ========================================================================
          SEGMENT 2: RICH COMPLEX NOIR ARCHIVE ROOM (ONE-TAKE, VARIABLE COMIC BORDERS)
         ======================================================================== */}
      {noirOpacity > 0.01 && (
        <group>
          <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[18, 18]} />
            <meshStandardMaterial map={textures.noirFloorTex} color="#ffffff" roughness={0.82} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
          </mesh>
          <mesh position={[-0.12, 0.017, 0.05]} rotation={[-Math.PI / 2, 0, -0.2]} renderOrder={0}>
            <planeGeometry args={[2.7, 1.65]} />
            <meshBasicMaterial color="#ffe9b5" transparent opacity={0.14 * noirOpacity} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>

          <mesh position={[0, 3.2, -3.4]} receiveShadow>
            <planeGeometry args={[16, 7.5]} />
            <meshStandardMaterial map={textures.noirWallTex} color="#ffffff" roughness={0.9} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
          </mesh>
          <InkBox args={[14, 0.28, 0.12]} position={[0, 0.14, -3.34]} color="#1a1534" roughness={0.84} opacity={noirOpacity} receiveShadow />
          <mesh position={[-4.5, 3.2, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
            <planeGeometry args={[14, 7.5]} />
            <meshStandardMaterial map={textures.noirWallTex} color="#cfd6f8" roughness={0.9} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
          </mesh>
          <mesh position={[4.5, 3.2, 0]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
            <planeGeometry args={[14, 7.5]} />
            <meshStandardMaterial map={textures.noirWallTex} color="#cfd6f8" roughness={0.9} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
          </mesh>

          {/* Real 3D Hinged Glass Doorway */}
          <HingedDoor3D position={[-1.45, 0.015, -3.26]} openDeg={noirDoorOpenDeg} opacity={noirOpacity} labelText="ARSIP NOIR" />

          {/* Complex Noir Set Dressing: Tall Steel Filing Cabinet + Stacked Folders */}
          <group position={[-0.25, 0.015, -2.98]}>
            <InkBox args={[0.68, 1.48, 0.56]} position={[0, 0.74, 0]} color="#3a4562" metalness={0.35} roughness={0.62} opacity={noirOpacity} castShadow receiveShadow />
            {[0.26, 0.74, 1.22].map((dy, didx) => (
              <React.Fragment key={didx}>
                <InkBox args={[0.58, 0.38, 0.04]} position={[0, dy, 0.28]} color="#475575" metalness={0.35} roughness={0.58} opacity={noirOpacity} />
                <InkBox args={[0.16, 0.035, 0.04]} position={[0, dy + 0.06, 0.31]} color="#eab308" metalness={0.72} roughness={0.3} opacity={noirOpacity} />
              </React.Fragment>
            ))}
            {/* Manila File Folders Stacked on Cabinet */}
            <InkBox args={[0.38, 0.06, 0.28]} position={[-0.06, 1.51, 0]} rotation={[0, 0.14, 0]} color="#d6b47c" opacity={noirOpacity} />
            <InkBox args={[0.36, 0.05, 0.26]} position={[0.04, 1.56, 0.02]} rotation={[0, -0.22, 0]} color="#e5cda0" opacity={noirOpacity} />
          </group>

          {/* Active Spinning Round Noir Wall Clock + Cork Evidence Board */}
          <group position={[0.25, 2.72, -3.32]}>
            <InkCylinder args={[0.28, 0.28, 0.07, 18]} rotation={[Math.PI / 2, 0, 0]} color="#33263e" opacity={noirOpacity} />
            <mesh position={[0, 0, 0.04]}>
              <circleGeometry args={[0.23, 18]} />
              <meshStandardMaterial color="#f4ebd8" roughness={0.8} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
            </mesh>
            <mesh position={[0, 0, 0.05]} rotation={[0, 0, -clockAngle]}>
              <boxGeometry args={[0.024, 0.18, 0.01]} />
              <meshBasicMaterial color="#1e1426" transparent opacity={noirOpacity} />
            </mesh>
            <mesh position={[0, 0, 0.052]} rotation={[0, 0, -clockAngle * 0.15]}>
              <boxGeometry args={[0.03, 0.12, 0.01]} />
              <meshBasicMaterial color="#b91c1c" transparent opacity={noirOpacity} />
            </mesh>
          </group>
          {/* Cork Memo Board with Pinned Notes */}
          <group position={[2.25, 1.68, -3.32]}>
            <InkBox args={[1.05, 0.72, 0.06]} color="#6f4632" roughness={0.88} opacity={noirOpacity} />
            <InkBox args={[0.22, 0.24, 0.02]} position={[-0.24, 0.1, 0.036]} rotation={[0, 0, 0.08]} color="#fef08a" opacity={noirOpacity} />
            <InkBox args={[0.24, 0.2, 0.02]} position={[0.14, -0.06, 0.036]} rotation={[0, 0, -0.1]} color="#f8fafc" opacity={noirOpacity} />
          </group>

          {/* Interactive 3D Electrical Breaker Cabinet + Vertical Steel Conduit Pipe */}
          <InteractiveBreakerBox3D position={[1.05, 2.05, -3.28]} doorOpenDeg={128} switchesOn={[true, breakerWorkLedOn, false]} opacity={noirOpacity} />
          <InkCylinder args={[0.026, 0.026, 1.8, 8]} position={[1.05, 0.9, -3.31]} color="#475569" metalness={0.55} roughness={0.45} opacity={noirOpacity} />
          <ImpactBurst2D3D position={[1.12, 2.05, -3.12]} frame={globalFrame} triggerFrame={172} durationFrames={3} scale={0.55} lookAtCameraPos={dir.camPos} />

          {/* Inked 3D Recessed Framed & Barred Noir Window */}
          <group position={[-2.65, 2.95, -3.32]}>
            <mesh position={[0, 0, 0]}>
              <planeGeometry args={[1.28, 1.88]} />
              <meshBasicMaterial color="#fff1c4" transparent opacity={noirOpacity} fog={false} />
            </mesh>
            <InkBox args={[1.48, 0.14, 0.22]} position={[0, 0.98, 0.08]} color="#1e1b33" roughness={0.78} opacity={noirOpacity} />
            <InkBox args={[1.56, 0.16, 0.3]} position={[0, -0.98, 0.12]} color="#26213d" roughness={0.75} opacity={noirOpacity} />
            <InkBox args={[0.14, 1.96, 0.22]} position={[-0.69, 0, 0.08]} color="#1e1b33" roughness={0.78} opacity={noirOpacity} />
            <InkBox args={[0.14, 1.96, 0.22]} position={[0.69, 0, 0.08]} color="#1e1b33" roughness={0.78} opacity={noirOpacity} />
            {[-0.42, -0.14, 0.14, 0.42].map((bx, bidx) => (
              <InkCylinder key={bidx} args={[0.026, 0.026, 1.88, 8]} position={[bx, 0, 0.07]} color="#1a1626" metalness={0.65} roughness={0.42} opacity={noirOpacity} />
            ))}
            {[-0.36, 0.36].map((by, hidx) => (
              <InkCylinder key={hidx} args={[0.024, 0.024, 1.28, 8]} position={[0, by, 0.065]} rotation={[0, 0, Math.PI / 2]} color="#1a1626" metalness={0.65} roughness={0.42} opacity={noirOpacity} />
            ))}
          </group>

          {/* Warm Wall Brass Sconce Lamp + Radial Wall-Wash Halo */}
          <RadialWallWash3D position={[2.25, 2.85, -3.35]} size={[2.9, 2.9]} opacity={0.48 * noirOpacity} />
          <group position={[2.25, 2.95, -3.22]}>
            <InkBox args={[0.14, 0.32, 0.14]} position={[0, -0.18, -0.05]} color="#3b2832" metalness={0.5} roughness={0.5} opacity={noirOpacity} />
            <mesh>
              <sphereGeometry args={[0.16, 12, 12]} />
              <meshBasicMaterial color="#fde68a" transparent opacity={noirOpacity} fog={false} />
            </mesh>
          </group>

          {/* Inked Foreground Parallax Pillar */}
          <InkBox args={[0.24, 4.2, 0.24]} position={[-1.18, 2.0, 2.25]} color="#3a2838" roughness={0.78} opacity={noirOpacity} castShadow receiveShadow />

          {/* Secondary Background Character (180° Back-View Turning Front + Cool Zone Tint!) */}
          {noirOpacity > 0.7 && (
            <Character25D
              preset="boss_gold"
              headShape="silidi_capsule"
              position={[-1.42, 0.018, -1.78]}
              scale={0.94}
              billboard={true}
              lookAtCameraPos={dir.camPos}
              poseAngle={globalFrame < 167 ? "back" : "three_quarter_right"}
              forceBlink={globalFrame === 167}
              stance="hands_on_hips"
              eyeStyle="calm_half"
              mouthStyle="smug"
              dialogueActive={false}
              zoneTintColor="#60a5fa"
              zoneTintAmount={0.26}
              rimColor="#93c5fd"
              rimSide="left"
              rimIntensity={1.25}
              shadowContrast={1.45}
              contactShadow={true}
              frame={globalFrame}
              fps={fps}
              blinkSeed={9}
            />
          )}

          {/* Wooden Noir Chair Beside Desk */}
          <group position={[1.72, 0.015, -0.35]} rotation={[0, -0.45, 0]}>
            <InkBox args={[0.48, 0.06, 0.46]} position={[0, 0.48, 0]} map={textures.deskWoodTex} color="#a8847a" opacity={noirOpacity} castShadow />
            <InkBox args={[0.48, 0.56, 0.06]} position={[0, 0.78, -0.2]} map={textures.deskWoodTex} color="#a8847a" opacity={noirOpacity} castShadow />
            {[[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19], [0.2, 0.19]].map(([cx, cz], cidx) => (
              <InkBox key={cidx} args={[0.055, 0.48, 0.055]} position={[cx, 0.24, cz]} color="#3b252d" opacity={noirOpacity} />
            ))}
          </group>

          {/* INKED WEATHERED WOOD DESK + VINTAGE CAGED BRASS LANTERN (WORLD-IK GRIPPED!) */}
          <group position={deskPos}>
            <InkBox args={[1.18, 0.09, 0.82]} position={[0, 0.88, 0]} map={textures.deskWoodTex} color="#ffffff" roughness={0.68} opacity={noirOpacity} castShadow receiveShadow />
            <mesh position={[lanternLocal[0], 0.928, lanternLocal[2]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
              <planeGeometry args={[0.72, 0.72]} />
              <meshBasicMaterial map={textures.warmGlowTex} transparent opacity={0.82 * noirOpacity} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
            <InkBox args={[1.04, 0.16, 0.7]} position={[0, 0.76, 0]} map={textures.deskWoodTex} color="#d4b4b0" roughness={0.78} opacity={noirOpacity} castShadow receiveShadow />
            <InkBox args={[0.22, 0.035, 0.035]} position={[0, 0.76, 0.36]} color="#eab308" metalness={0.72} roughness={0.28} opacity={noirOpacity} />
            {[[-0.48, -0.31], [0.48, -0.31], [-0.48, 0.31], [0.48, 0.31]].map(([lx, lz], lidx) => (
              <InkBox key={lidx} args={[0.08, 0.84, 0.08]} position={[lx, 0.42, lz]} map={textures.deskWoodTex} color="#b89894" roughness={0.8} opacity={noirOpacity} castShadow receiveShadow />
            ))}

            <mesh position={[-0.08, 0.93, 0.14]} rotation={[-Math.PI / 2, 0, 0.22]} receiveShadow>
              <planeGeometry args={[0.32, 0.22]} />
              <meshStandardMaterial color="#efe4cf" roughness={0.9} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
            </mesh>
            <mesh position={[0.02, 0.934, 0.06]} rotation={[-Math.PI / 2, 0, -0.18]} receiveShadow>
              <planeGeometry args={[0.28, 0.2]} />
              <meshStandardMaterial color="#f8f2e4" roughness={0.88} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
            </mesh>
            <mesh position={[-0.18, 0.995, -0.18]} castShadow>
              <cylinderGeometry args={[0.04, 0.034, 0.14, 10]} />
              <meshStandardMaterial color="#7dd3fc" roughness={0.18} metalness={0.15} transparent opacity={0.72 * noirOpacity} />
            </mesh>

            <group position={lanternLocal}>
              <InkCylinder args={[0.095, 0.115, 0.07, 14]} position={[0, 0.035, 0]} color="#925724" metalness={0.72} roughness={0.34} opacity={noirOpacity} castShadow />
              <mesh position={[0, 0.15, 0]}>
                <cylinderGeometry args={[0.065, 0.072, 0.17, 14]} />
                <meshStandardMaterial color="#fff8d6" emissive="#fbbf24" emissiveIntensity={1.25 * noirOpacity} roughness={0.18} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
              </mesh>
              {[0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].map((ang, sidx) => (
                <mesh key={sidx} position={[Math.cos(ang) * 0.084, 0.15, Math.sin(ang) * 0.084]}>
                  <cylinderGeometry args={[0.008, 0.008, 0.19, 6]} />
                  <meshStandardMaterial color="#d97706" metalness={0.78} roughness={0.3} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
                </mesh>
              ))}
              <mesh position={[0, 0.255, 0]} castShadow>
                <coneGeometry args={[0.105, 0.085, 14]} />
                <meshStandardMaterial color="#925724" metalness={0.74} roughness={0.32} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
              </mesh>
              <mesh position={[0, 0.28, 0]}>
                <torusGeometry args={[0.068, 0.011, 8, 16, Math.PI]} />
                <meshStandardMaterial color="#facc15" metalness={0.82} roughness={0.25} transparent={noirOpacity < 0.99} opacity={noirOpacity} />
              </mesh>
            </group>

            <group position={[0.28, 1.055, -0.06]} rotation={[0, -0.18, 0]}>
              <InkBox args={[0.42, 0.25, 0.3]} color="#eab308" emissive="#f59e0b" emissiveIntensity={0.32 * noirOpacity} roughness={0.32} metalness={0.62} opacity={noirOpacity} castShadow />
              <InkBox args={[0.15, 0.04, 0.05]} position={[0, 0.145, 0]} color="#3b2634" metalness={0.6} roughness={0.4} opacity={noirOpacity} />
            </group>
          </group>

          <VolumetricLightShafts3D
            frame={globalFrame}
            fps={fps}
            dustCount={36}
            dustColor="#ffefc2"
            dustSize={0.0072}
            dustOpacity={0.44 * noirOpacity}
            dustCenter={[-0.2, 1.9, -0.6]}
            dustSpread={[5.4, 3.0, 3.8]}
            dustExcludeBox={{ min: [-0.95, 0.78, -0.85], max: [0.95, 2.35, 1.65] }}
            shafts={[
              {
                position: [-1.42, 2.35, -1.4],
                rotation: [0.15, 0, -0.5],
                topRadius: 0.5,
                bottomRadius: 1.9,
                length: 6.2,
                color: "#ffe9b8",
                opacity: 0.28 * noirOpacity,
              },
              {
                position: [1.5, 2.15, -1.6],
                rotation: [0.1, 0, 0.35],
                topRadius: 0.36,
                bottomRadius: 1.4,
                length: 5.5,
                color: "#93c5fd",
                opacity: 0.14 * noirOpacity,
              },
            ]}
          />
        </group>
      )}

      {/* ========================================================================
          SEGMENT 3: RICH COMPLEX INKED STORM SHIP + OIL HALO (ONE-TAKE)
         ======================================================================== */}
      {stormOpacity > 0.01 && (
        <group>
          <StylizedWaterOilHalo3D
            frame={globalFrame}
            fps={fps}
            position={[0, -0.58, -1.5]}
            size={[74, 74]}
            oilCenter={[0.0, -0.3]}
            oilRadius={3.45}
            waveAmplitude={0.78}
            opacity={stormOpacity}
          />

          <group position={[0, shipSway, -0.2]} rotation={[0, 0, shipSway * 0.4]}>
            <InkBox args={[2.5, 0.14, 3.2]} position={[0, 0.08, -0.45]} map={textures.deckWoodTex} color="#ffffff" roughness={0.82} opacity={stormOpacity} castShadow receiveShadow />
            {/* Warm Golden Lantern Glow Reflected on Wet Wooden Ship Deck */}
            <mesh position={[0.92, 0.155, 0.45]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
              <planeGeometry args={[1.05, 1.05]} />
              <meshBasicMaterial map={textures.warmGlowTex} transparent opacity={0.62 * stormOpacity} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
            <InkBox args={[2.38, 0.88, 3.05]} position={[0, -0.42, -0.45]} color="#8c2432" roughness={0.75} opacity={stormOpacity} castShadow receiveShadow />
            <InkBox args={[2.42, 0.12, 0.04]} position={[0, -0.14, 1.09]} color="#e2e8f0" roughness={0.6} opacity={stormOpacity} />
            {[-0.56, 0, 0.56].map((wx, widx) => (
              <mesh key={widx} position={[wx, -0.42, 1.09]}>
                <planeGeometry args={[0.3, 0.24]} />
                <meshBasicMaterial color="#fef08a" transparent opacity={stormOpacity} fog={false} />
              </mesh>
            ))}

            {/* Inked Balustrade Railings */}
            <InkBox args={[0.14, 0.12, 3.15]} position={[-1.18, 0.82, -0.45]} map={textures.deckWoodTex} color="#e8c8b0" roughness={0.78} opacity={stormOpacity} castShadow />
            <InkBox args={[0.14, 0.12, 3.15]} position={[1.18, 0.82, -0.45]} map={textures.deckWoodTex} color="#e8c8b0" roughness={0.78} opacity={stormOpacity} castShadow />
            <InkBox args={[2.48, 0.12, 0.14]} position={[0, 0.82, -1.96]} map={textures.deckWoodTex} color="#e8c8b0" roughness={0.78} opacity={stormOpacity} castShadow />
            {[-1.5, -0.8, -0.1, 0.6].map((bz, bidx) => (
              <React.Fragment key={bidx}>
                <InkCylinder args={[0.036, 0.042, 0.68, 8]} position={[-1.18, 0.46, bz]} color="#4a2b22" roughness={0.82} opacity={stormOpacity} />
                <InkCylinder args={[0.036, 0.042, 0.68, 8]} position={[1.18, 0.46, bz]} color="#4a2b22" roughness={0.82} opacity={stormOpacity} />
              </React.Fragment>
            ))}

            {/* 3D Wooden Ship Helm Wheel on Rear Pedestal */}
            <group position={[0.0, 0.68, -1.55]}>
              <InkBox args={[0.24, 0.62, 0.22]} position={[0, -0.22, -0.08]} color="#4a2b22" opacity={stormOpacity} castShadow />
              <group position={[0, 0.18, 0.06]} rotation={[0, 0, Math.sin((globalFrame / fps) * 1.8) * 0.3]}>
                <mesh>
                  <torusGeometry args={[0.34, 0.036, 8, 18]} />
                  <meshStandardMaterial color="#784222" roughness={0.72} transparent={stormOpacity < 0.99} opacity={stormOpacity} />
                </mesh>
                {[0, 1, 2, 3].map((sp) => (
                  <mesh key={sp} rotation={[0, 0, (sp * Math.PI) / 4]}>
                    <cylinderGeometry args={[0.018, 0.018, 0.84, 6]} />
                    <meshStandardMaterial color="#5c3018" roughness={0.75} transparent={stormOpacity < 0.99} opacity={stormOpacity} />
                  </mesh>
                ))}
              </group>
            </group>

            {/* 2 Lashed Wooden Storm-Oil Barrels on Right Deck */}
            <group position={[0.78, 0.44, -1.15]}>
              <InkCylinder args={[0.22, 0.22, 0.58, 12]} color="#7c4728" roughness={0.84} opacity={stormOpacity} castShadow />
              <InkCylinder args={[0.23, 0.23, 0.05, 12]} position={[0, 0.16, 0]} color="#262030" metalness={0.5} opacity={stormOpacity} />
              <InkCylinder args={[0.23, 0.23, 0.05, 12]} position={[0, -0.16, 0]} color="#262030" metalness={0.5} opacity={stormOpacity} />
            </group>
            <group position={[0.82, 0.42, -0.52]}>
              <InkCylinder args={[0.2, 0.2, 0.54, 12]} color="#6b3b22" roughness={0.84} opacity={stormOpacity} castShadow />
            </group>

            {/* Lifebuoy Ring */}
            <mesh position={[-0.58, 0.56, -1.86]} rotation={[0, 0, 0.25]}>
              <torusGeometry args={[0.24, 0.068, 10, 18]} />
              <meshStandardMaterial color="#dc2626" roughness={0.58} transparent={stormOpacity < 0.99} opacity={stormOpacity} />
            </mesh>

            {/* Tilted Copper Storm-Oil Pot + Golden Pouring Stream */}
            <group position={[-1.16, 0.96, 0.18]} rotation={[0, 0, 0.68]}>
              <InkCylinder args={[0.22, 0.19, 0.34, 14]} color="#c25926" metalness={0.58} roughness={0.34} opacity={stormOpacity} castShadow />
              <mesh position={[0, 0.14, 0]}>
                <cylinderGeometry args={[0.2, 0.2, 0.04, 14]} />
                <meshBasicMaterial color="#fde047" transparent opacity={stormOpacity} />
              </mesh>
            </group>
            <mesh position={[-1.56, 0.22, 0.18]} rotation={[0, 0, -0.26]}>
              <cylinderGeometry args={[0.024, 0.045, 1.55, 8]} />
              <meshBasicMaterial color="#facc15" transparent opacity={0.92 * stormOpacity} />
            </mesh>

            {/* Tall Ship Mast + Horizontal Yardarm + Rigging Ropes + Crimson-Striped Sail */}
            <InkCylinder args={[0.08, 0.11, 4.6, 10]} position={[0.12, 2.35, -1.92]} color="#3c2420" roughness={0.85} opacity={stormOpacity} castShadow />
            <InkCylinder args={[0.045, 0.045, 2.65, 8]} position={[0.12, 3.98, -1.86]} rotation={[0, 0, Math.PI / 2]} color="#4a2b22" opacity={stormOpacity} />
            {[-1.1, 1.1].map((rx, ridx) => (
              <mesh key={ridx} position={[rx * 0.55, 2.35, -1.9]} rotation={[0, 0, rx > 0 ? 0.34 : -0.34]}>
                <cylinderGeometry args={[0.012, 0.012, 3.55, 5]} />
                <meshBasicMaterial color="#1e1426" transparent opacity={0.78 * stormOpacity} />
              </mesh>
            ))}
            <mesh position={[0.12, 3.15, -1.82]} rotation={[0.08, 0, 0]}>
              <planeGeometry args={[2.25, 1.75]} />
              <meshStandardMaterial map={textures.sailTex} side={THREE.DoubleSide} roughness={0.88} transparent={stormOpacity < 0.99} opacity={stormOpacity} />
            </mesh>
            <InkCylinder args={[0.075, 0.08, 0.2, 10]} position={[1.18, 1.04, 0.55]} color="#fff7cc" emissive="#fbbf24" emissiveIntensity={1.3 * stormOpacity} opacity={stormOpacity} />
          </group>

          {/* Slanted Stylized 3D Storm Rain Streaks (synchronized with storm shaft angle!) */}
          {Array.from({ length: 14 }, (_, ri) => {
            const rx = ((ri * 1.37) % 6.8) - 3.4;
            const ry = ((ri * 1.13 - (globalFrame / fps) * 6.5) % 4.6 + 4.6) % 4.6;
            const rz = ((ri * 0.91) % 3.6) - 2.6;
            return (
              <mesh key={ri} position={[rx, ry, rz]} rotation={[0, 0, -0.32]}>
                <cylinderGeometry args={[0.008, 0.008, 0.42, 4]} />
                <meshBasicMaterial color="#bfdbfe" transparent opacity={0.34 * stormOpacity} />
              </mesh>
            );
          })}

          <ComicSparkle2D3D position={[-1.38, 1.02, 0.06]} frame={globalFrame} triggerFrame={216} durationFrames={5} scale={0.55} lookAtCameraPos={dir.camPos} />
          <ComicSparkle2D3D position={[1.65, -0.35, 1.25]} frame={globalFrame} triggerFrame={266} durationFrames={5} scale={0.78} lookAtCameraPos={dir.camPos} />

          <VolumetricLightShafts3D
            frame={globalFrame}
            fps={fps}
            dustCount={28}
            dustColor="#dbeafe"
            dustSize={0.008}
            dustOpacity={0.36 * stormOpacity}
            dustCenter={[0, 2.2, -1.5]}
            dustSpread={[7.5, 4.0, 5.5]}
            dustExcludeBox={{ min: [-0.95, 0.78, -0.85], max: [0.95, 2.35, 1.65] }}
            shafts={[
              {
                position: [-2.1, 3.6, -2.2],
                rotation: [0.1, 0, -0.42],
                topRadius: 0.75,
                bottomRadius: 2.6,
                length: 8.5,
                color: "#93c5fd",
                opacity: 0.24 * stormOpacity,
              },
              {
                position: [1.8, 3.2, -3.2],
                rotation: [0.12, 0, -0.38],
                topRadius: 0.6,
                bottomRadius: 2.1,
                length: 7.5,
                color: "#fde68a",
                opacity: 0.16 * stormOpacity,
              },
            ]}
          />
        </group>
      )}

      {/* ========================================================================
          HERO CHARACTER (Hand-Drawn Variable Ink + Organic Silhouette + Thematic Outfits!)
         ======================================================================== */}
      <Character25D
        preset={heroPreset}
        headShape="silidi_capsule"
        position={[0.0, charY, 0.0]}
        scale={charScale}
        squashStretch={squashStretch}
        billboard={true}
        lookAtCameraPos={dir.camPos}
        billboardMode={globalFrame >= 155 && globalFrame <= 198 ? "shot_locked" : "live"}
        stance={stance}
        poseAngle={poseAngle}
        bodyLean={bodyLean}
        headTilt={headTilt}
        eyeStyle={eyeStyle}
        mouthStyle={mouthStyle}
        mouthOpen={mouthOpen}
        discreteMouth={isFreeze ? undefined : discreteMouth}
        freezeHold={isFreeze}
        disableBlink={disableHeroBlink}
        pupilScale={heroPupilScale}
        angerLevel={angerLevel}
        angerSteam={angerSteam}
        angerSteamStartFrame={78}
        faceBlush={faceBlush}
        underEyeShadow={underEyeShadow}
        receiveShadow={true}
        emissiveIntensity={0.12}
        rimColor={charRimColor}
        rimSide="left"
        rimIntensity={charRimIntensity}
        shadowTintColor={charShadowTint}
        shadowContrast={charShadowContrast}
        zoneTintColor={noirOpacity > 0.4 ? "#fde68a" : undefined}
        zoneTintAmount={noirOpacity > 0.4 ? 0.14 * noirOpacity : 0}
        diagonalShadowCut={diagonalShadowCut}
        contactShadow={true}
        contactShadowOpacity={0.92}
        ikRightHandWorld={ikRightHandWorld}
        blinkSeed={3}
        frame={globalFrame}
        fps={fps}
      />

      <PostEffects3D
        config={{
          bloom: true,
          bloomThreshold: 0.82,
          bloomIntensity: 0.46,
          vignette: noirOpacity > 0.3 || stormOpacity > 0.3,
          motionBlur: false,
        }}
        radialBlurStrength={dir.radialBlurStrength}
        shotPreset={dir.activeShot.preset}
        vignetteDarkness={0.28 * Math.max(noirOpacity, stormOpacity)}
        dofFocusDistance={dir.focusDistance}
        dofFocusRange={dir.focusRange}
        dofBokehScale={dir.bokehScale}
      />
    </>
  );
};
