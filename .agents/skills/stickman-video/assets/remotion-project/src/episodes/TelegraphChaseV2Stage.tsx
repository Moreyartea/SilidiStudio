import React, { useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { interpolate } from "remotion";
import * as THREE from "three";
import { Character25D } from "../components/three/Character25D";
import { GlbAssetLoader } from "../components/three/DioramaProps3D";
import { PostEffects3D } from "../components/three/PostEffects3D";
import {
  Atmosphere360Extras,
  CanyonRiverWater3D,
  DesertDetails360,
  RailTrackSystemFull,
  TerrainHeightfield360,
} from "../components/three/world360/World360FullComponents";
import { SkyDome360, SoftSmokePlume3D, TelegraphLine3D } from "../components/three/world360/World360Kit";
import {
  BankVaultProp3D,
  BorderGateProp3D,
  EmergencyBrakeFx3D,
  LocomotiveHeadlightCone3D,
  MilepostMarkers3D,
  NorthCatchSiding3D,
  NorthTimberTrestle3D,
  TelegraphDesk3D,
  TelegraphPulse3D,
  WindStreak3D,
} from "../components/three/world360/World360TelegraphComponents";
import { getSignboardTexture } from "../components/three/world360/ProceduralWorldTextures";
import type { EpisodeStageProps } from "./types";

interface StoryWaypoint {
  s: number; // Continuous scene index + local fraction [0 .. 9]
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  blur: number;
}

const NORTH_SWITCH_Z = -194.0;
const TELEGRAPH_POLES_V2_Z = [84, 66, 54, 24, 12, 0, -12, -46, -80, -110, -142, -176, -194, -211];

const STORY_WAYPOINTS: StoryWaypoint[] = [
  // Scene 0 (0..1): Open South Pacific Bank Vault -> Bandit Sprints to Platform -> Train Rolls Out
  { s: 0.0, pos: [-4.2, 1.9, 98.5], target: [-9.2, 1.25, 93.4], fov: 56, blur: 0.0 },
  { s: 0.25, pos: [-4.2, 1.9, 96.5], target: [-8.4, 1.25, 93.2], fov: 55, blur: 0.0 },
  { s: 0.52, pos: [-3.2, 2.25, 91.5], target: [-3.5, 1.25, 82.0], fov: 54, blur: 0.14 },
  { s: 0.92, pos: [-3.1, 2.35, 70.5], target: [0.0, 2.15, 75.5], fov: 54, blur: 0.1 },

  // Scene 1 (1..2): Window Peek Inside Coach (3 Animated Passengers, clear of platform booth) -> Bandit Laughing on Roof
  { s: 1.25, pos: [-3.4, 2.18, 72.5], target: [0.0, 2.18, 75.5], fov: 50, blur: 0.0 },
  { s: 1.55, pos: [-4.2, 2.28, 67.5], target: [0.0, 2.25, 70.5], fov: 50, blur: 0.0 },
  { s: 1.85, pos: [-5.6, 4.78, 58.0], target: [0.0, 4.35, 65.5], fov: 52, blur: 0.22 },

  // Scene 2 (2..3): Clean Aerial East-Alley Swoop -> Telegraph Operator Tapping Morse Urgent Warning
  { s: 2.1, pos: [9.8, 9.2, 68.0], target: [9.6, 1.5, 91.0], fov: 56, blur: 0.45 },
  { s: 2.48, pos: [8.55, 2.08, 95.3], target: [9.6, 1.25, 90.8], fov: 50, blur: 0.0 },
  { s: 2.92, pos: [9.4, 5.8, 82.0], target: [4.2, 4.15, 56.0], fov: 56, blur: 0.42 },

  // Scene 3 (3..4): Electric Pulse Overtakes Express Over Arch Bridge & Work Camp (Worker Startled!)
  { s: 3.22, pos: [7.4, 4.8, 36.5], target: [1.5, 3.2, 24.5], fov: 56, blur: 0.35 },
  { s: 3.65, pos: [-2.2, 2.35, 11.5], target: [-4.5, 1.8, 5.2], fov: 54, blur: 0.16 },
  { s: 3.92, pos: [3.8, 19.5, -9.5], target: [0.0, 2.5, -48.0], fov: 56, blur: 0.2 },

  // Scene 4 (4..5): Gentle High Ridge Sweep -> Smooth Descent North of Tunnel Facing Headlight Cone!
  { s: 4.14, pos: [2.6, 22.8, -31.0], target: [0.0, 2.5, -58.0], fov: 56, blur: 0.22 },
  { s: 4.3, pos: [1.2, 11.2, -48.5], target: [0.2, 2.2, -39.0], fov: 55, blur: 0.2 },
  { s: 4.5, pos: [0.25, 2.65, -54.0], target: [0.25, 2.15, -36.0], fov: 55, blur: 0.18 },
  { s: 4.78, pos: [5.4, 3.2, -78.0], target: [0.0, 2.2, -56.0], fov: 54, blur: 0.18 },

  // Scene 5 (5..6): Express Roars Across Towering North Timber Trestle (-126m) & Canyon Ravine + Wind Streaks
  { s: 5.18, pos: [6.8, 4.8, -96.0], target: [0.0, 2.4, -86.0], fov: 54, blur: 0.28 },
  { s: 5.65, pos: [9.2, 1.2, -136.0], target: [0.0, 2.0, -120.0], fov: 56, blur: 0.22 },
  { s: 5.95, pos: [6.4, 4.2, -150.0], target: [0.0, 2.2, -165.0], fov: 54, blur: 0.2 },

  // Scene 6 (6..7): Sheriff Reads Telegram at North Border Outpost (-211m) & Throws Switch Lever (-194m)
  { s: 6.18, pos: [-0.5, 3.6, -186.0], target: [-3.5, 2.0, -211.0], fov: 54, blur: 0.18 },
  { s: 6.52, pos: [-1.4, 2.05, -206.0], target: [-5.5, 1.42, -209.5], fov: 50, blur: 0.0 },
  { s: 6.88, pos: [-4.9, 1.92, -198.6], target: [-1.85, 1.05, -194.2], fov: 52, blur: 0.08 },

  // Scene 7 (7..8): Climax — Catch Siding Divert, Cab Engineer Pulling Brake Lever, West Arc Ahead of Nose, Standoff!
  { s: 7.12, pos: [-4.8, 2.45, -191.5], target: [-0.2, 1.85, -189.0], fov: 54, blur: 0.2 },
  { s: 7.42, pos: [-6.0, 2.45, -198.5], target: [-2.0, 2.0, -200.0], fov: 52, blur: 0.12 },
  { s: 7.64, pos: [-6.6, 2.2, -208.5], target: [-3.2, 1.5, -206.0], fov: 52, blur: 0.08 },
  { s: 7.86, pos: [0.8, 1.92, -214.5], target: [-4.2, 1.25, -210.0], fov: 50, blur: 0.0 },

  // Scene 8 (8..9): Smooth Anti-Overshoot Liftoff into Complete 420m 360° Canyon Valley Panorama
  { s: 8.08, pos: [-3.8, 5.4, -215.5], target: [-4.0, 1.5, -206.0], fov: 56, blur: 0.15 },
  { s: 8.28, pos: [-18.0, 26.0, -185.0], target: [0.0, 2.5, -110.0], fov: 60, blur: 0.22 },
  { s: 8.54, pos: [24.0, 36.0, -90.0], target: [0.0, 2.0, -15.0], fov: 62, blur: 0.22 },
  { s: 8.78, pos: [24.0, 35.0, 48.0], target: [0.0, 2.5, 5.0], fov: 62, blur: 0.22 },
  { s: 9.0, pos: [-22.0, 35.0, 36.0], target: [0.0, 3.0, -25.0], fov: 60, blur: 0.0 },
];

const STORY_S_MARKS = STORY_WAYPOINTS.map((w) => w.s);
const STORY_FOVS = STORY_WAYPOINTS.map((w) => w.fov);
const STORY_BLURS = STORY_WAYPOINTS.map((w) => w.blur);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * C1-smooth physical train kinematics spanning Z = +76.0m -> -205.38m (281.4m):
 * Rest -> quadratic steam accel -> peak express cruise -> quadratic emergency braking + nose-dive weight transfer.
 */
function evaluateTrainPhysics(s: number): {
  locoZ: number;
  speedNorm: number;
  pitchRad: number;
  brakeActive: boolean;
  brakeIntensity: number;
} {
  let locoZ = 76.0;
  let speedMPerScene = 0;
  let decelNorm = 0;

  if (s <= 0.65) {
    locoZ = 76.0;
    speedMPerScene = 0;
  } else if (s <= 2.15) {
    const dt = s - 0.65;
    const a = 30.0 / 1.5;
    locoZ = 76.0 - 0.5 * a * dt * dt;
    speedMPerScene = a * dt;
  } else if (s <= 3.95) {
    const dt = s - 2.15;
    const a = (50.0 - 30.0) / 1.8;
    locoZ = 53.5 - (30.0 * dt + 0.5 * a * dt * dt);
    speedMPerScene = 30.0 + a * dt;
  } else if (s <= 4.65) {
    const dt = s - 3.95;
    const a = (66.0 - 50.0) / 0.7;
    locoZ = -18.5 - (50.0 * dt + 0.5 * a * dt * dt);
    speedMPerScene = 50.0 + a * dt;
  } else if (s <= 7.05) {
    const dt = s - 4.65;
    const a = (41.4 - 66.0) / 2.4;
    locoZ = -59.1 - (66.0 * dt + 0.5 * a * dt * dt);
    speedMPerScene = 66.0 + a * dt;
  } else if (s <= 7.82) {
    const dt = s - 7.05;
    const dur = 0.77;
    const a = -41.4 / dur;
    locoZ = -187.98 - (41.4 * dt + 0.5 * a * dt * dt);
    speedMPerScene = Math.max(0, 41.4 + a * dt);
    decelNorm = Math.sin((dt / dur) * Math.PI);
  } else {
    locoZ = -203.92;
    speedMPerScene = 0;
  }

  return {
    locoZ,
    speedNorm: Math.max(0, Math.min(1, speedMPerScene / 66.0)),
    // Negative X rotation on PI-rotated Northward locomotive dips the front cowcatcher down during braking!
    pitchRad: -0.036 * decelNorm,
    brakeActive: s >= 7.05 && s <= 7.84,
    brakeIntensity: decelNorm,
  };
}

/**
 * Evaluates X offset & heading yaw when train diverges at North switch (z = -194.0 -> -205.5).
 */
function getNorthSidingTransform(z: number): { x: number; yaw: number } {
  if (z >= NORTH_SWITCH_Z) return { x: 0, yaw: 0 };
  const t = smoothstep(NORTH_SWITCH_Z, NORTH_SWITCH_Z - 11.5, z);
  const x = -t * 3.4;
  const slope = z > NORTH_SWITCH_Z - 11.5 ? 0.28 * Math.sin(t * Math.PI) : 0;
  return { x, yaw: slope };
}

const CameraDriver: React.FC<{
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

/**
 * Texel-snapped moving directional sun light so cast shadows remain razor-sharp from Z=+95 to Z=-225
 * without shadow-texel shimmer or frustum boundary pop-out.
 */
const SunShadowRig: React.FC<{
  shadowZ: number;
  intensity: number;
}> = ({ shadowZ, intensity }) => {
  const lightRef = useRef<THREE.DirectionalLight>(null);

  useLayoutEffect(() => {
    const light = lightRef.current;
    if (!light) return;
    light.target.position.set(0, 0, shadowZ);
    light.target.updateMatrixWorld();
  }, [shadowZ]);

  return (
    <directionalLight
      ref={lightRef}
      position={[24, 38, shadowZ + 22]}
      intensity={intensity}
      color="#fffbeb"
      castShadow
      shadow-mapSize-width={2048}
      shadow-mapSize-height={2048}
      shadow-camera-near={1}
      shadow-camera-far={165}
      shadow-camera-left={-58}
      shadow-camera-right={58}
      shadow-camera-top={58}
      shadow-camera-bottom={-58}
      shadow-bias={-0.0005}
    />
  );
};

function rawFrameToStoryS(frame: number, sceneStarts: number[], totalFrames: number): number {
  const safeTotal = Math.max(1, totalFrames);
  const f = Math.max(0, Math.min(safeTotal, frame));
  const count = sceneStarts.length;
  if (count === 0) return 0;
  let idx = 0;
  for (let i = 0; i < count; i++) {
    if (f >= sceneStarts[i]) idx = i;
  }
  const s0 = sceneStarts[idx] ?? 0;
  const s1 = idx + 1 < count ? sceneStarts[idx + 1] : safeTotal;
  const dur = Math.max(1, s1 - s0);
  return Math.max(0, Math.min(count, idx + (f - s0) / dur));
}

/**
 * Computes C1-smooth continuous story progress across scene boundaries (eliminating velocity snaps
 * when adjacent scenes have different speech durations).
 */
function smoothFrameToStoryS(frame: number, sceneStarts: number[], totalFrames: number): number {
  if (frame <= 0) return 0;
  if (frame >= totalFrames - 1) return sceneStarts.length;
  let sum = 0;
  let wSum = 0;
  const radius = 7;
  for (let d = -radius; d <= radius; d++) {
    const w = radius + 1 - Math.abs(d);
    const sf = Math.max(0, Math.min(totalFrames, frame + d));
    sum += rawFrameToStoryS(sf, sceneStarts, totalFrames) * w;
    wSum += w;
  }
  return wSum > 0 ? sum / wSum : rawFrameToStoryS(frame, sceneStarts, totalFrames);
}

/**
 * Episode v2 Stage: "Pencuri Emas vs Kabel Telegraf 1880 (Extended 420m Edition)"
 * Zero chunk flicker, real train kinematics, 3 interior coach passengers + cab engineer,
 * northern timber trestle bridge, canyon wind streaks, and headlight cone.
 */
export const TelegraphChaseV2Stage: React.FC<EpisodeStageProps> = ({
  globalFrame,
  totalFrames,
  fps,
  mouthOpen,
  sceneStarts,
}) => {
  const sec = globalFrame / Math.max(1, fps);
  const storyS = smoothFrameToStoryS(globalFrame, sceneStarts, totalFrames);

  const { posCurve, targetCurve } = useMemo(() => {
    const pPts = STORY_WAYPOINTS.map((w) => new THREE.Vector3(...w.pos));
    const tPts = STORY_WAYPOINTS.map((w) => new THREE.Vector3(...w.target));
    return {
      posCurve: new THREE.CatmullRomCurve3(pPts, false, "centripetal", 0.5),
      targetCurve: new THREE.CatmullRomCurve3(tPts, false, "centripetal", 0.5),
    };
  }, []);

  const { camPos, camTarget, fov, radialBlur } = useMemo(() => {
    let segIdx = 0;
    for (let i = 0; i < STORY_S_MARKS.length - 1; i++) {
      if (storyS >= STORY_S_MARKS[i] && storyS <= STORY_S_MARKS[i + 1]) {
        segIdx = i;
        break;
      }
    }
    const s0 = STORY_S_MARKS[segIdx];
    const s1 = STORY_S_MARKS[Math.min(STORY_S_MARKS.length - 1, segIdx + 1)];
    const segU = s1 > s0 ? (storyS - s0) / (s1 - s0) : 0;
    const curveU = Math.max(0, Math.min(1, (segIdx + segU) / (STORY_WAYPOINTS.length - 1)));

    const pVec = posCurve.getPoint(curveU);
    const tVec = targetCurve.getPoint(curveU);
    return {
      camPos: [pVec.x, pVec.y, pVec.z] as [number, number, number],
      camTarget: [tVec.x, tVec.y, tVec.z] as [number, number, number],
      fov: interpolate(storyS, STORY_S_MARKS, STORY_FOVS, {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
      radialBlur: interpolate(storyS, STORY_S_MARKS, STORY_BLURS, {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    };
  }, [posCurve, storyS, targetCurve]);

  // Adaptive dark tunnel atmosphere inside mountain_tunnel_through (z = -43.5 .. -15.5)
  const inTunnelDepth =
    camPos[2] > -43.8 && camPos[2] < -15.2 && camPos[1] < 5.8
      ? Math.sin(((camPos[2] + 43.8) / 28.6) * Math.PI)
      : 0;
  const hemiIntensity = interpolate(inTunnelDepth, [0, 1], [0.98, 0.24]);
  const sunIntensity = interpolate(inTunnelDepth, [0, 1], [2.2, 0.35]);
  const fogColor = useMemo(() => {
    const c = new THREE.Color("#fed7aa");
    c.lerp(new THREE.Color("#1c1917"), inTunnelDepth * 0.85);
    return `#${c.getHexString()}`;
  }, [inTunnelDepth]);
  const fogNear = interpolate(inTunnelDepth, [0, 1], [58, 12]);
  const fogFar = interpolate(inTunnelDepth, [0, 1], [295, 72]);

  // Physics-accurate train kinematics + coupled passenger coach
  const train = evaluateTrainPhysics(storyS);
  const locoZ = train.locoZ;
  const coachZ = locoZ + 7.8;
  const locoTurn = getNorthSidingTransform(locoZ);
  const coachTurn = getNorthSidingTransform(coachZ);

  // Electric telegraph pulse races South -> North across all 420m wires & through tunnel, beating train to Outpost!
  const telegraphPulseProgress = interpolate(
    storyS,
    [2.35, 3.4, 4.15, 5.2, 6.35],
    [0.0, 0.26, 0.42, 0.72, 1.08],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  // Switch thrown by Sheriff at Z=-194.0 in Scene 6.72..6.95
  const switchProgress = interpolate(storyS, [6.68, 6.95], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Bandit kinetic transition: Bank Heist -> Run Sprint -> Coach Roof Laughing -> Caught Panicking by Barricade
  const banditAtBank = storyS < 0.88;
  const banditRunT = interpolate(storyS, [0.28, 0.88], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const banditBankPos: [number, number, number] = [
    interpolate(banditRunT, [0, 1], [-7.5, -2.4]),
    interpolate(banditRunT, [0, 0.6, 1], [0.08, 0.35, 0.46]),
    interpolate(banditRunT, [0, 1], [94.4, 79.5]),
  ];
  const banditOnTrain = storyS >= 0.88 && storyS < 7.8;
  const banditTrainPos: [number, number, number] = [coachTurn.x, 3.72, coachZ - 0.4];
  const banditCaughtPos: [number, number, number] = [-3.3, 0.05, -210.2];
  const banditPos = banditAtBank ? banditBankPos : banditOnTrain ? banditTrainPos : banditCaughtPos;

  const banditStance = banditAtBank
    ? storyS > 0.25
      ? "run_cycle"
      : "hold_gold_bag"
    : storyS >= 7.8
      ? "panic_tremble"
      : storyS >= 1.55 && storyS < 2.2
        ? "laugh_bounce"
        : "hold_gold_bag";

  // Sheriff moves smoothly from North Outpost Telegraph Desk -> Switch Lever (-194) -> Catch Siding Standoff
  const sheriffPos: [number, number, number] =
    storyS >= 7.45
      ? [-5.2, 0.05, -209.8]
      : storyS >= 6.68 && storyS < 7.12
        ? [-2.45, 0.05, -194.2]
        : [-5.35, 0.36, -209.3];
  const sheriffStance =
    storyS >= 6.68 && storyS <= 7.05 ? "pull_lever" : storyS >= 6.3 ? "hold_telegram" : "stand";

  // Outpost signboard texture
  const outpostSignTex = useMemo(
    () => getSignboardTexture("NORTH BORDER OUTPOST", "TELEGRAPH DISPATCH", "#fef3c7", "#78350f"),
    [],
  );

  // Dynamic Texel-snapped directional shadow center & 2 sliding tunnel lantern lights
  const shadowZ = Math.round(camPos[2] / 2) * 2;
  const tunnelLightZ1 = Math.max(-42, Math.min(-17, camPos[2] - 3.5));
  const tunnelLightZ2 = Math.max(-42, Math.min(-17, camPos[2] + 3.5));
  const nearTunnelOrNight =
    (locoZ < -9.0 && locoZ > -47.0) || inTunnelDepth > 0.05 ? 1.0 : 0.45 * train.speedNorm;

  return (
    <>
      <color attach="background" args={["#3b82f6"]} />
      <fog attach="fog" args={[fogColor, fogNear, fogFar]} />

      <CameraDriver pos={camPos} target={camTarget} fov={fov} />

      <hemisphereLight args={["#bae6fd", "#c2410c", hemiIntensity]} />
      <SunShadowRig shadowZ={shadowZ} intensity={sunIntensity} />
      <directionalLight position={[-22, 16, shadowZ - 24]} intensity={0.75} color="#60a5fa" />

      {/* Exactly 2 Sliding Tunnel Lantern PointLights (ANGLE-safe budget) */}
      <pointLight
        position={[0, 2.75, tunnelLightZ1]}
        color="#fbbf24"
        intensity={2.4 + Math.sin(sec * 9) * 0.25}
        distance={14}
        decay={1.6}
      />
      <pointLight
        position={[0, 2.75, tunnelLightZ2]}
        color="#fbbf24"
        intensity={2.4 + Math.cos(sec * 9) * 0.25}
        distance={14}
        decay={1.6}
      />

      <SkyDome360 sunPos={[24, 32, -92]} radius={460} />
      <Atmosphere360Extras frame={globalFrame} fps={fps} />

      {/* Extended 420m+ Canyon Terrain + Northern Dry Ravine + River + Signboards */}
      <TerrainHeightfield360 extendedNorth={true} />
      <CanyonRiverWater3D frame={globalFrame} fps={fps} />
      <DesertDetails360
        extendedNorth={true}
        signOverrides={{
          gap: ["TELEGRAPH LINE 1880", "HIGH SPEED WIRE"],
          tunnel: ["NORTH BORDER TUNNEL", "CLEARANCE 4.3M"],
          bridge: ["GORGE BRIDGE 80T", "FULL SPEED AHEAD"],
          station: ["PACIFIC BANK & TOWN", "RED MESA SOUTH"],
          hideBanner: true,
        }}
      />

      {/* Extended Continuous Main Track (-245m..+96m) + Northern Trestle (-126m) + Mileposts + Border Gate + Switch (-194m) */}
      <RailTrackSystemFull gapZ={null} heatRatio={0} extendedNorth={true} />
      <NorthTimberTrestle3D zCenter={-126} />
      <MilepostMarkers3D />
      <BorderGateProp3D z={-226} />
      <NorthCatchSiding3D switchProgress={switchProgress} switchZ={NORTH_SWITCH_Z} />

      {/* Extended 420m Overhead Telegraph Poles + Tunnel Conduit + Outpost Drop */}
      <TelegraphLine3D x={3.8} zList={TELEGRAPH_POLES_V2_Z} />
      <TelegraphPulse3D
        x={3.8}
        zList={TELEGRAPH_POLES_V2_Z}
        tunnelInteriorWire={true}
        progress={telegraphPulseProgress}
        pulseCount={18}
        outpostPos={[-7.18, 5.5, -211.0]}
        interiorProgressWindow={[0.38, 0.56]}
      />

      {/* South Bank Vault & Dual Morse Telegraph Key Stations */}
      <BankVaultProp3D position={[-9.6, 0, 92.8]} doorOpenProgress={1} />
      <TelegraphDesk3D
        position={[9.6, 0.08, 91.2]}
        rotationY={-Math.PI * 0.15}
        frame={globalFrame}
        fps={fps}
        transmitting={storyS >= 2.0 && storyS <= 5.5}
        tapeMessage="BANDIT ON EXPRESS!"
      />
      <TelegraphDesk3D
        position={[-5.75, 0.36, -211.0]}
        rotationY={Math.PI * 0.45}
        frame={globalFrame}
        fps={fps}
        transmitting={storyS >= 6.1 && storyS <= 7.1}
        tapeMessage="THROW SWITCH NOW!"
      />

      {/* === 11 BLENDER 5.3 HERO GLBs === */}
      <GlbAssetLoader publicPath="models/mountain_tunnel_through.glb" position={[0, 0, -29.5]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/rail_work_camp.glb" position={[-5.8, 0, 4.5]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/water_tower.glb" position={[5.6, 0, 11.0]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/semaphore_signal.glb" position={[2.85, 0, 23.5]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/semaphore_signal.glb" position={[2.45, 0, -194.5]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/arch_bridge.glb" position={[0, 0.04, 39.0]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/canyon_crane.glb" position={[6.2, 0, 26.2]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/station_terminal.glb" position={[0, 0, 79.0]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/frontier_town_blocks.glb" position={[0, 0, 79.0]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/north_telegraph_outpost.glb" position={[-7.9, 0, -211.0]} anchorBottom={false} />

      <mesh position={[-6.41, 4.06, -211.0]} rotation={[0, Math.PI * 0.5, 0]}>
        <planeGeometry args={[4.1, 0.66]} />
        <meshBasicMaterial map={outpostSignTex ?? undefined} />
      </mesh>

      {/* Moving Express Locomotive (toonOutline={false} fixes multi-mesh flicker!) + Brake Pitch */}
      <GlbAssetLoader
        publicPath="models/steam_locomotive.glb"
        position={[locoTurn.x, 0.29, locoZ]}
        rotation={[train.pitchRad, Math.PI + locoTurn.yaw, 0]}
        anchorBottom={false}
        toonOutline={false}
      />
      <GlbAssetLoader
        publicPath="models/passenger_coach.glb"
        position={[coachTurn.x, 0.29, coachZ]}
        rotation={[train.pitchRad * 0.45, Math.PI + coachTurn.yaw, 0]}
        anchorBottom={false}
        toonOutline={false}
      />

      {/* Locomotive Headlight Beam Cone + Dynamic Velocity Wind Streaks + Smoke + Brake FX */}
      <LocomotiveHeadlightCone3D
        position={[locoTurn.x, 2.38, locoZ - 2.35]}
        intensity={nearTunnelOrNight}
      />
      <WindStreak3D trainZ={locoZ} frame={globalFrame} fps={fps} speedRatio={train.speedNorm} />
      <SoftSmokePlume3D
        position={[locoTurn.x, 3.35, locoZ - 1.85]}
        frame={globalFrame}
        fps={fps}
        variant="black_smoke"
        scale={1.1 + train.speedNorm * 0.45}
        wind={[0.35, 2.1, 1.4 + train.speedNorm * 3.8]}
      />
      <EmergencyBrakeFx3D
        position={[locoTurn.x, 0.14, locoZ]}
        frame={globalFrame}
        fps={fps}
        brakeActive={train.brakeActive}
        intensity={train.brakeIntensity}
      />

      {/* === INTERIOR TRAIN CHARACTERS (3 Coach Passengers + 1 Cab Masinis) === */}
      {/* 1A-C. Three Animated Coach Passengers Inside Glass Passenger Coach Windows */}
      <Character25D
        preset="tycoon_tophat"
        position={[coachTurn.x - 0.56, 1.18, coachZ - 1.85]}
        scale={0.86}
        billboard={true}
        lookAtCameraPos={camPos}
        stance={storyS >= 7.0 && storyS <= 7.75 ? "panic_tremble" : "sit_coach"}
        eyeStyle={storyS >= 1.1 && storyS <= 7.8 ? "wide_shock" : "squint_happy"}
        mouthStyle={storyS >= 7.0 ? "shocked" : "frown"}
        sweatDrop={storyS >= 7.0 && storyS <= 7.75}
        frame={globalFrame}
        fps={fps}
      />
      <Character25D
        preset="citizen"
        outfitColor="#be185d"
        hatColor="#f472b6"
        position={[coachTurn.x + 0.42, 1.18, coachZ + 0.05]}
        scale={0.84}
        billboard={true}
        lookAtCameraPos={camPos}
        stance={storyS >= 6.95 && storyS <= 7.75 ? "panic_tremble" : "sit_coach"}
        eyeStyle="wide_shock"
        mouthStyle={storyS >= 1.2 && storyS <= 7.75 ? "shocked" : "frown"}
        sweatDrop={storyS >= 7.0 && storyS <= 7.75}
        frame={globalFrame}
        fps={fps}
      />
      <Character25D
        preset="citizen"
        outfitColor="#1d4ed8"
        position={[coachTurn.x - 0.52, 1.18, coachZ + 1.9]}
        scale={0.85}
        billboard={true}
        lookAtCameraPos={camPos}
        stance={storyS >= 7.0 && storyS <= 7.75 ? "panic_tremble" : "sit_coach"}
        eyeStyle={storyS >= 1.15 ? "wide_shock" : "open_dots"}
        mouthStyle={storyS >= 7.0 ? "shocked" : "smile"}
        frame={globalFrame}
        fps={fps}
      />

      {/* 2. Locomotive Cab Masinis (Engineer Inside Open Cab Window Pulling Brake Lever!) */}
      <Character25D
        preset="engineer"
        outfitColor="#1e3a8a"
        position={[locoTurn.x + 0.24 - locoTurn.yaw * 2.05, 1.54, locoZ + 2.05]}
        scale={0.82}
        billboard={true}
        lookAtCameraPos={camPos}
        stance={storyS >= 6.95 && storyS <= 7.72 ? "pull_lever" : "stand"}
        eyeStyle={storyS >= 6.95 && storyS <= 7.72 ? "wide_shock" : "open_dots"}
        mouthStyle={storyS >= 6.95 && storyS <= 7.72 ? "shocked" : "frown"}
        sweatDrop={storyS >= 7.0 && storyS <= 7.72}
        frame={globalFrame}
        fps={fps}
      />

      {/* === LIVING STORY CHARACTERS === */}
      {/* 3. Outlaw Bandit */}
      <Character25D
        preset="bandit"
        position={banditPos}
        scale={0.96}
        billboard={true}
        lookAtCameraPos={camPos}
        stance={banditStance}
        propLabel="$GOLD"
        eyeStyle={storyS >= 7.5 ? "wide_shock" : storyS >= 1.0 && storyS < 2.2 ? "wink" : "open_dots"}
        mouthStyle={storyS >= 7.5 ? "shocked" : storyS < 2.2 ? "grin_teeth" : "smug"}
        sweatDrop={storyS >= 7.4}
        mouthOpen={mouthOpen}
        frame={globalFrame}
        fps={fps}
      />

      {/* 4. Sheriff at North Border Outpost & Catch Siding */}
      {storyS >= 5.8 && (
        <Character25D
          preset="sheriff"
          position={sheriffPos}
          scale={0.98}
          billboard={true}
          lookAtCameraPos={camPos}
          stance={sheriffStance}
          propLabel="STOP!"
          eyeStyle={storyS >= 7.4 ? "angry" : "calm_half"}
          mouthStyle={storyS >= 7.4 ? "smug" : "smile"}
          mouthOpen={mouthOpen}
          frame={globalFrame}
          fps={fps}
        />
      )}

      {/* 5. South Telegraph Operator Tapping Brass Morse Key */}
      {storyS <= 3.2 && (
        <Character25D
          preset="engineer"
          outfitColor="#0f766e"
          position={[9.8, 0.22, 90.2]}
          scale={0.95}
          billboard={true}
          lookAtCameraPos={camPos}
          stance={storyS >= 2.0 ? "tap_morse" : "lean_inspect"}
          eyeStyle="open_dots"
          mouthStyle="frown"
          frame={globalFrame}
          fps={fps}
        />
      )}

      {/* 6. West Camp Worker Startled by Electric Overhead Wire Spark & Thundering Express */}
      {storyS >= 3.0 && storyS <= 4.6 && (
        <Character25D
          preset="citizen"
          outfitColor="#b45309"
          position={[-4.8, 0.02, 5.2]}
          scale={0.94}
          billboard={true}
          lookAtCameraPos={camPos}
          stance={storyS >= 3.45 && storyS <= 4.35 ? "startle_recoil" : "hold_teacup"}
          eyeStyle={storyS >= 3.45 && storyS <= 4.35 ? "wide_shock" : "squint_happy"}
          eyeLook={[0.8, -0.8]}
          sweatDrop={storyS >= 3.45 && storyS <= 4.35}
          frame={globalFrame}
          fps={fps}
        />
      )}

      {/* 7. Station Master & Bank Witness Citizens */}
      {storyS <= 2.3 && (
        <>
          <Character25D
            preset="rival_captain"
            position={[-2.35, 0.46, 73.8]}
            scale={0.98}
            billboard={true}
            lookAtCameraPos={camPos}
            stance="point_angry"
            eyeStyle="wide_shock"
            mouthStyle="shocked"
            frame={globalFrame}
            fps={fps}
          />
          <Character25D
            preset="citizen"
            outfitColor="#1e40af"
            position={[-2.85, 0.46, 77.6]}
            scale={0.94}
            billboard={true}
            lookAtCameraPos={camPos}
            stance="hold_newspaper"
            propLabel="BANK HEIST!"
            eyeStyle="wide_shock"
            frame={globalFrame}
            fps={fps}
          />
          <Character25D
            preset="tycoon_tophat"
            position={[6.35, 0.46, 78.5]}
            scale={0.96}
            billboard={true}
            lookAtCameraPos={camPos}
            stance="shrug"
            eyeStyle="wide_shock"
            frame={globalFrame}
            fps={fps}
          />
        </>
      )}

      <PostEffects3D
        config={{
          bloom: true,
          bloomIntensity: 0.48,
          bloomThreshold: 0.85,
          vignette: false,
          motionBlur: true,
        }}
        radialBlurStrength={radialBlur}
      />
    </>
  );
};
