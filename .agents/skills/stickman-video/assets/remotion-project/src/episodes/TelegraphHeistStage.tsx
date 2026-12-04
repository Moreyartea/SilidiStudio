import React, { useLayoutEffect, useMemo } from "react";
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
  EmergencyBrakeFx3D,
  NorthCatchSiding3D,
  TelegraphDesk3D,
  TelegraphPulse3D,
} from "../components/three/world360/World360TelegraphComponents";
import { getSignboardTexture } from "../components/three/world360/ProceduralWorldTextures";
import type { EpisodeStageProps } from "./types";

interface StoryWaypoint {
  s: number; // Continuous scene index + local fraction [0 .. 8]
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  blur: number;
}

const STORY_WAYPOINTS: StoryWaypoint[] = [
  // Scene 0: Pacific Bank Vault Robbery (Open South Plaza) -> Express Train Departure
  { s: 0.0, pos: [-5.8, 1.75, 98.8], target: [-8.6, 1.25, 93.2], fov: 52, blur: 0.0 },
  { s: 0.45, pos: [-3.2, 2.25, 95.4], target: [-2.8, 1.35, 86.0], fov: 54, blur: 0.22 },
  { s: 0.92, pos: [4.8, 2.65, 60.5], target: [0.0, 2.0, 64.5], fov: 54, blur: 0.22 },
  // Scene 1: Bandit Laughing Smugly Atop Express Coach Roof Heading North (tracks coachZ = 67.9 -> 62.2)
  { s: 1.25, pos: [-5.6, 4.75, 65.4], target: [0.0, 4.45, 67.6], fov: 50, blur: 0.0 },
  { s: 1.9, pos: [-6.4, 4.65, 57.5], target: [0.0, 4.15, 61.5], fov: 52, blur: 0.4 },
  // Scene 2: Clean Aerial Arc Down Open East Alley (x=9.6) to South-East Open Plaza Morse Station (z=91.2)
  { s: 2.08, pos: [9.8, 9.5, 68.0], target: [9.6, 1.5, 91.0], fov: 56, blur: 0.65 },
  { s: 2.32, pos: [9.4, 3.8, 97.5], target: [9.6, 1.25, 91.2], fov: 54, blur: 0.45 },
  { s: 2.62, pos: [8.8, 1.72, 95.6], target: [9.6, 1.15, 91.2], fov: 50, blur: 0.0 },
  { s: 2.95, pos: [9.4, 5.8, 82.0], target: [4.2, 4.15, 60.0], fov: 56, blur: 0.55 },
  // Scene 3: Gorge Arch Bridge & River Race (Clear West of Canyon Crane, Electric Pulse Overtaking Train)
  { s: 3.22, pos: [7.2, -5.8, 42.2], target: [0.0, -1.2, 36.5], fov: 56, blur: 0.3 },
  { s: 3.72, pos: [5.1, 4.85, 32.8], target: [2.4, 3.55, 17.5], fov: 56, blur: 0.68 },
  // Scene 4: Water Tower + Work Camp -> Entering Dark Lantern Tunnel Ahead of Train
  { s: 4.22, pos: [8.2, 4.45, 10.8], target: [1.5, 3.1, 2.0], fov: 54, blur: 0.55 },
  { s: 4.5, pos: [0.0, 2.55, -12.2], target: [0.3, 2.4, -26.0], fov: 58, blur: 0.45 },
  { s: 4.92, pos: [0.1, 2.45, -36.5], target: [0.35, 2.35, -45.0], fov: 60, blur: 0.82 },
  // Scene 5: Bursting Out to North Outpost -> Morse Ticker + Sheriff Throwing Switch Lever (clear of tunnel hill!)
  { s: 5.15, pos: [0.0, 2.58, -47.8], target: [-5.8, 2.15, -58.0], fov: 54, blur: 0.35 },
  { s: 5.55, pos: [-1.4, 1.95, -53.8], target: [-5.4, 1.42, -57.2], fov: 52, blur: 0.0 },
  { s: 5.92, pos: [-4.6, 1.78, -50.2], target: [-1.65, 0.85, -46.5], fov: 50, blur: 0.15 },
  // Scene 6: Tunnel Exit Burst -> Siding Turnout -> Brake Sparks -> Open Barricade Standoff!
  { s: 6.18, pos: [2.8, 2.35, -49.5], target: [0.0, 1.65, -42.5], fov: 54, blur: 0.25 },
  { s: 6.58, pos: [2.9, 1.85, -62.5], target: [-3.8, 1.2, -57.4], fov: 54, blur: 0.35 },
  { s: 6.92, pos: [0.6, 1.9, -64.4], target: [-4.2, 1.2, -61.8], fov: 52, blur: 0.0 },
  // Smooth anti-overshoot liftoff into High-Altitude 4-Quadrant Full 360° Panorama
  { s: 7.05, pos: [-3.8, 4.5, -65.5], target: [-4.0, 1.5, -57.5], fov: 56, blur: 0.2 },
  { s: 7.22, pos: [-16.0, 22.0, -48.0], target: [0.0, 2.5, -6.0], fov: 60, blur: 0.3 },
  { s: 7.48, pos: [22.0, 40.0, -22.0], target: [0.0, 2.5, 12.0], fov: 62, blur: 0.3 },
  { s: 7.76, pos: [22.0, 39.0, 44.0], target: [0.0, 2.5, 16.0], fov: 62, blur: 0.3 },
  { s: 8.0, pos: [-20.0, 36.0, 38.0], target: [0.0, 3.0, 10.0], fov: 60, blur: 0.0 },
];

const STORY_S_MARKS = STORY_WAYPOINTS.map((w) => w.s);
const STORY_FOVS = STORY_WAYPOINTS.map((w) => w.fov);
const STORY_BLURS = STORY_WAYPOINTS.map((w) => w.blur);

const TELEGRAPH_POLES_Z = [84, 66, 54, 24, 12, 0, -12, -46, -58];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates X offset & heading yaw when train diverges at North switch (z = -46.5 -> -58).
 */
function getNorthSidingTransform(z: number): { x: number; yaw: number } {
  if (z >= -46.5) return { x: 0, yaw: 0 };
  const t = smoothstep(-46.5, -58.0, z);
  const x = -t * 3.4;
  // Positive Y rotation around North (-Z) steers left toward -X!
  const slope = z > -58.0 ? 0.28 * Math.sin(t * Math.PI) : 0;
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
 * Original 360° Frontier Story Episode:
 * "Pencuri Emas vs Kabel Seutas Rambut (1880)" — South Bank Robbery, Express Coach Escape,
 * Electric Morse Pulse Racing Along Wires Over Arch Bridge & Through Mountain Tunnel,
 * and Emergency Catch-Siding Ambush at North Telegraph Outpost.
 */
export const TelegraphHeistStage: React.FC<EpisodeStageProps> = ({
  globalFrame,
  fps,
  activeSceneIdx,
  localFrame,
  activeScene,
  mouthOpen,
}) => {
  const sec = globalFrame / Math.max(1, fps);
  const sceneFrames = Math.max(1, activeScene.durationInFrames);
  const localU = Math.max(0, Math.min(1, localFrame / sceneFrames));
  const storyS = Math.max(0, Math.min(8, activeSceneIdx + localU));

  const { posCurve, targetCurve } = useMemo(() => {
    const pPts = STORY_WAYPOINTS.map((w) => new THREE.Vector3(...w.pos));
    const tPts = STORY_WAYPOINTS.map((w) => new THREE.Vector3(...w.target));
    return {
      posCurve: new THREE.CatmullRomCurve3(pPts, false, "catmullrom", 0.36),
      targetCurve: new THREE.CatmullRomCurve3(tPts, false, "catmullrom", 0.36),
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

  // Adaptive dark tunnel atmosphere when inside mountain_tunnel_through (z = -43.5 .. -15.5)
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
  const fogNear = interpolate(inTunnelDepth, [0, 1], [48, 12]);
  const fogFar = interpolate(inTunnelDepth, [0, 1], [235, 65]);

  // Train journey from South Station (z=67.5) -> Arch Bridge (z=38->24) -> Tunnel -> North Catch Siding (stops cleanly at z=-56.8)
  const locoZ = interpolate(
    storyS,
    [0.0, 0.75, 2.0, 3.0, 4.0, 5.0, 6.0, 6.65, 8.0],
    [68.0, 64.5, 53.5, 44.0, 24.0, -6.0, -37.0, -56.8, -56.8],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const coachZ = locoZ + 7.8;
  const locoTurn = getNorthSidingTransform(locoZ);
  const coachTurn = getNorthSidingTransform(coachZ);

  // Electric telegraph pulse races South -> North from Scene 2.5 onward, overtaking the train!
  const telegraphPulseProgress = interpolate(storyS, [2.35, 3.2, 4.2, 5.15, 6.2], [0.0, 0.25, 0.56, 0.92, 1.08], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Switch thrown in Scene 5.65..5.95
  const switchProgress = interpolate(storyS, [5.6, 5.92], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Emergency wheel brake sparks & steam blast while decelerating onto catch siding in Scene 6
  const brakeActive = storyS >= 6.25 && storyS <= 6.72;
  const brakeIntensity = interpolate(storyS, [6.25, 6.45, 6.65, 6.75], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Bandit location transitions seamlessly: Clear of Bank Vault -> Running to platform -> Atop express coach roof -> Stepping out cornered ahead of cowcatcher!
  const banditAtBank = storyS < 0.88;
  const banditRunT = interpolate(storyS, [0.3, 0.88], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const banditBankPos: [number, number, number] = [
    interpolate(banditRunT, [0, 1], [-7.5, -2.4]),
    interpolate(banditRunT, [0, 0.6, 1], [0.08, 0.35, 0.46]),
    interpolate(banditRunT, [0, 1], [94.4, 75.5]),
  ];
  const banditOnTrain = storyS >= 0.88 && storyS < 6.68;
  const banditTrainPos: [number, number, number] = [coachTurn.x, 3.72, coachZ - 0.4];
  const banditCaughtPos: [number, number, number] = [-3.3, 0.05, -62.2];
  const banditPos = banditAtBank ? banditBankPos : banditOnTrain ? banditTrainPos : banditCaughtPos;

  // Outpost signboard texture mounted right on SignFace mesh of north_telegraph_outpost.glb
  const outpostSignTex = useMemo(
    () => getSignboardTexture("NORTH BORDER OUTPOST", "TELEGRAPH DISPATCH", "#fef3c7", "#78350f"),
    [],
  );

  // Two moving compact pointLights inside tunnel bore (keeps D3D11/ANGLE shader uniforms compact)
  const tunnelLightZ1 = Math.max(-42, Math.min(-17, camPos[2] - 3.5));
  const tunnelLightZ2 = Math.max(-42, Math.min(-17, camPos[2] + 3.5));

  return (
    <>
      <color attach="background" args={["#3b82f6"]} />
      <fog attach="fog" args={[fogColor, fogNear, fogFar]} />

      <CameraDriver pos={camPos} target={camTarget} fov={fov} />

      <hemisphereLight args={["#bae6fd", "#c2410c", hemiIntensity]} />
      <directionalLight
        position={[24, 34, 22]}
        intensity={sunIntensity}
        color="#fffbeb"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={1}
        shadow-camera-far={135}
        shadow-camera-left={-38}
        shadow-camera-right={38}
        shadow-camera-top={38}
        shadow-camera-bottom={-38}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[-22, 16, -24]} intensity={0.75} color="#60a5fa" />

      {/* 2 Sliding Tunnel Lantern PointLights */}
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

      <SkyDome360 sunPos={[24, 32, -62]} />
      <Atmosphere360Extras frame={globalFrame} fps={fps} />

      {/* 300x300m Canyon Terrain + Flowing River + Story-Customized Track Signs */}
      <TerrainHeightfield360 />
      <CanyonRiverWater3D frame={globalFrame} fps={fps} />
      <DesertDetails360
        signOverrides={{
          gap: ["TELEGRAPH LINE 1880", "HIGH SPEED WIRE"],
          tunnel: ["NORTH BORDER TUNNEL", "CLEARANCE 4.3M"],
          bridge: ["GORGE BRIDGE 80T", "FULL SPEED AHEAD"],
          station: ["PACIFIC BANK & TOWN", "RED MESA SOUTH"],
          hideBanner: true,
        }}
      />

      {/* Continuous Seamless Main Rail (gapZ=null — no 39ft saw gap!) + North Catch Siding */}
      <RailTrackSystemFull gapZ={null} heatRatio={0} />
      <NorthCatchSiding3D switchProgress={switchProgress} />

      {/* Overhead Telegraph Poles + Glowing Morse Signal Pulses Racing South -> North */}
      <TelegraphLine3D x={3.8} zList={TELEGRAPH_POLES_Z} />
      <TelegraphPulse3D
        x={3.8}
        zList={TELEGRAPH_POLES_Z}
        tunnelInteriorWire={true}
        progress={telegraphPulseProgress}
        pulseCount={14}
      />

      {/* New South Bank Open Steel Vault + Telegraph Key Stations */}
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
        position={[-5.75, 0.36, -58.0]}
        rotationY={Math.PI * 0.45}
        frame={globalFrame}
        fps={fps}
        transmitting={storyS >= 5.0 && storyS <= 6.2}
        tapeMessage="THROW SWITCH NOW!"
      />

      {/* === 11 BLENDER 5.3 HERO GLBs (Existing Canyon World + New North Border Outpost) === */}
      <GlbAssetLoader publicPath="models/mountain_tunnel_through.glb" position={[0, 0, -29.5]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/rail_work_camp.glb" position={[-5.8, 0, 4.5]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/water_tower.glb" position={[5.6, 0, 11.0]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/semaphore_signal.glb" position={[2.85, 0, 23.5]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/semaphore_signal.glb" position={[2.45, 0, -47.0]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/arch_bridge.glb" position={[0, 0.04, 39.0]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/canyon_crane.glb" position={[6.2, 0, 26.2]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/station_terminal.glb" position={[0, 0, 79.0]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/frontier_town_blocks.glb" position={[0, 0, 79.0]} anchorBottom={false} />
      <GlbAssetLoader publicPath="models/north_telegraph_outpost.glb" position={[-7.9, 0, -58.0]} anchorBottom={false} />

      {/* Diegetic Front Signboard Panel Mounted on north_telegraph_outpost.glb */}
      <mesh position={[-6.41, 4.06, -58.0]} rotation={[0, Math.PI * 0.5, 0]}>
        <planeGeometry args={[4.1, 0.66]} />
        <meshBasicMaterial map={outpostSignTex ?? undefined} />
      </mesh>

      {/* Moving Northbound Express Steam Locomotive + Glass Passenger Coach (Rotated North: rotY = PI) */}
      <GlbAssetLoader
        publicPath="models/steam_locomotive.glb"
        position={[locoTurn.x, 0.29, locoZ]}
        rotation={[0, Math.PI + locoTurn.yaw, 0]}
        anchorBottom={false}
        toonOutline={true}
        outlineThickness={1.02}
      />
      <GlbAssetLoader
        publicPath="models/passenger_coach.glb"
        position={[coachTurn.x, 0.29, coachZ]}
        rotation={[0, Math.PI + coachTurn.yaw, 0]}
        anchorBottom={false}
      />

      <SoftSmokePlume3D
        position={[locoTurn.x, 3.35, locoZ - 1.85]}
        frame={globalFrame}
        fps={fps}
        variant="black_smoke"
        scale={1.3}
        wind={[0.35, 2.4, 1.9]}
      />
      <EmergencyBrakeFx3D
        position={[locoTurn.x, 0.14, locoZ]}
        frame={globalFrame}
        fps={fps}
        brakeActive={brakeActive}
        intensity={brakeIntensity}
      />

      {/* === LIVING STORY CHARACTERS (2D-in-3D Character25D) === */}
      {/* 1. Outlaw Bandit */}
      <Character25D
        preset="bandit"
        position={banditPos}
        scale={0.96}
        billboard={true}
        lookAtCameraPos={camPos}
        stance={storyS < 6.68 ? (storyS > 0.3 && storyS < 0.88 ? "walk_a" : "hold_gold_bag") : "shrug"}
        propLabel="$GOLD"
        eyeStyle={storyS >= 6.68 ? "wide_shock" : storyS >= 1.0 && storyS < 2.1 ? "wink" : "open_dots"}
        mouthStyle={storyS >= 6.68 ? "shocked" : storyS < 2.2 ? "grin_teeth" : "smug"}
        sweatDrop={storyS >= 6.68}
        mouthOpen={mouthOpen}
        frame={globalFrame}
        fps={fps}
      />

      {/* 2. Sheriff at North Border Outpost (mounted when camera approaches North Valley) */}
      {storyS >= 4.8 && (
        <Character25D
          preset="sheriff"
          position={storyS >= 6.65 ? [-5.2, 0.05, -61.8] : [-5.35, 0.36, -56.3]}
          scale={0.98}
          billboard={true}
          lookAtCameraPos={camPos}
          stance={storyS >= 5.4 ? "hold_telegram" : "stand"}
          propLabel="STOP!"
          eyeStyle={storyS >= 6.6 ? "angry" : "calm_half"}
          mouthStyle={storyS >= 6.6 ? "smug" : "smile"}
          mouthOpen={mouthOpen}
          frame={globalFrame}
          fps={fps}
        />
      )}

      {/* 3. South Telegraph Operator at TELEGRAPH & DISPATCH */}
      {storyS <= 3.1 && (
        <Character25D
          preset="engineer"
          outfitColor="#0f766e"
          position={[9.8, 0.08, 90.2]}
          scale={0.95}
          billboard={true}
          lookAtCameraPos={camPos}
          stance="lean_inspect"
          eyeStyle="open_dots"
          mouthStyle="frown"
          frame={globalFrame}
          fps={fps}
        />
      )}

      {/* 4. West Camp Worker Reacting to Overhead Wire Spark */}
      {storyS >= 3.3 && storyS <= 4.9 && (
        <Character25D
          preset="citizen"
          outfitColor="#b45309"
          position={[-4.8, 0.02, 5.2]}
          scale={0.94}
          billboard={true}
          lookAtCameraPos={camPos}
          stance={storyS >= 4.0 && storyS <= 4.7 ? "shrug" : "hold_teacup"}
          eyeStyle={storyS >= 4.0 && storyS <= 4.7 ? "wide_shock" : "squint_happy"}
          eyeLook={[0.8, -0.8]}
          frame={globalFrame}
          fps={fps}
        />
      )}

      {/* 5. Station Citizens & Stationmaster Holding Fresh Robbery Newspaper */}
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
          bloomIntensity: 0.52,
          bloomThreshold: 0.84,
          vignette: false,
          motionBlur: true,
        }}
        radialBlurStrength={radialBlur}
      />
    </>
  );
};
