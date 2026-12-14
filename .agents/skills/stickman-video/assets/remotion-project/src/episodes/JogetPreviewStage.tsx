import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import {
  DualHueBackdrop3D,
  VolumetricLightShafts3D,
} from "../components/three/AtmosphericEffects3D";
import {
  Character25D,
  type Character25DEyeStyle,
  type Character25DMouthStyle,
  type Character25DStance,
} from "../components/three/Character25D";
import {
  ComicPuffSmoke2D3D,
  ComicSparkle2D3D,
  ImpactBurst2D3D,
  SpeedLines2D3D,
} from "../components/three/ComicVfx3D";
import {
  InkBox,
  InkCylinder,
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
 * 9.00-second (270 frames @ 30fps, exact 120 BPM = 15 frames/beat)
 * SilidiStudio Cinematic Dance Showcase ("JogetSilidi")
 * Features:
 *   - Shot 1 (F000..F149): Low-angle hero establishing -> Medium-Full groove -> 50° Orbit MCU on disco-point wink -> right-side sweep!
 *   - Shot 2 (F150..F269): Foreground truss parallax glide -> S-wave + 180° back-view spin -> beat-locked F240 finale strike push-in & crane pull-out!
 */
const JOGET_SHOTS: DirectorShotSpec[] = [
  {
    id: "joget_shot1_hero_orbit",
    startFrame: 0,
    endFrame: 149,
    preset: "storytelling_orbit_45",
    startPos: [-1.42, 0.74, 4.55],
    startTarget: [0.0, 1.15, 0.0],
    fov: 48,
    focusRange: 3.0,
    transitionIn: "open",
    lightingPreset: "noir_heist_dark",
    waypoints: [
      // Beat 1 (F000): Dramatic low-angle hero reveal against glowing neon stage truss & twilight city bokeh
      { t: 0.0, pos: [-1.42, 0.74, 4.55], target: [0.0, 1.15, 0.0], fov: 48, focusDistance: 4.7, bokehScale: 1.55 },
      // Beat 2 (F052): Smooth rise & push into crisp Medium-Full groove showing bouncing shoes & spotlight
      { t: 0.35, pos: [-0.32, 1.24, 3.25], target: [0.0, 1.18, 0.0], fov: 46, focusDistance: 3.3, bokehScale: 0.9 },
      // Beat 3 (F102): Dynamic 50° orbit inward to MCU highlighting disco point, wink, blush & hand-drawn ink!
      { t: 0.68, pos: [1.34, 1.44, 2.18], target: [0.08, 1.4, 0.0], fov: 43, focusDistance: 2.55, bokehScale: 1.55 },
      // Beat 4 (F149): Smooth orbit pull-out to right-side wide framing
      { t: 1.0, pos: [1.82, 1.26, 3.55], target: [0.0, 1.16, 0.0], fov: 48, focusDistance: 4.0, bokehScale: 0.4 },
    ],
  },
  {
    id: "joget_shot2_parallax_finale",
    startFrame: 150,
    endFrame: 269,
    preset: "glide_truck_parallax",
    startPos: [-2.05, 1.18, 4.12],
    startTarget: [-0.15, 1.15, 0.0],
    fov: 48,
    focusRange: 3.2,
    transitionIn: "hard_cut",
    lightingPreset: "noir_heist_dark",
    waypoints: [
      // Beat 5 (F150): Sweeps cleanly past foreground stage truss silhouette (zero blur, rich 3-layer parallax!)
      { t: 0.0, pos: [-2.05, 1.18, 4.12], target: [-0.15, 1.15, 0.0], fov: 48, focusDistance: 4.3, bokehScale: 0.0 },
      // Beat 6 (F208): Centers smoothly during S-wave arms & 180° back-view spin
      { t: 0.48, pos: [0.22, 1.3, 3.45], target: [0.0, 1.22, 0.0], fov: 46, focusDistance: 3.5, bokehScale: 0.0 },
      // Beat 7 (F240): Sharp beat-synced hero push-in framing full sky-high disco point + sparkle!
      { t: 0.75, pos: [0.48, 1.16, 3.45], target: [0.08, 1.32, 0.0], fov: 46, focusDistance: 3.5, bokehScale: 0.95 },
      // Beat 8 (F269): Heroic low-angle crane pull-out hold as sparkles glint!
      { t: 1.0, pos: [1.05, 1.42, 4.25], target: [0.06, 1.24, 0.0], fov: 48, focusDistance: 4.3, bokehScale: 0.75 },
    ],
  },
];

function createRetroDanceFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  if (g) {
    const tiles = 8;
    const sz = 512 / tiles;
    for (let r = 0; r < tiles; r++) {
      for (let col = 0; col < tiles; col++) {
        const isLight = (r + col) % 2 === 0;
        g.fillStyle = isLight ? "#453469" : "#2c2048";
        g.fillRect(col * sz, r * sz, sz, sz);
        // Subtle comic specular sheen & dark tile grout
        g.fillStyle = isLight ? "rgba(255, 226, 170, 0.08)" : "rgba(18, 11, 30, 0.2)";
        g.fillRect(col * sz + 4, r * sz + 4, sz - 8, sz - 8);
        g.strokeStyle = "#181028";
        g.lineWidth = 4;
        g.strokeRect(col * sz, r * sz, sz, sz);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createWarmSpotlightTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(128, 128, 14, 128, 128, 122);
    grad.addColorStop(0, "rgba(255, 236, 168, 0.72)");
    grad.addColorStop(0.52, "rgba(251, 191, 36, 0.36)");
    grad.addColorStop(0.84, "rgba(168, 85, 247, 0.12)");
    grad.addColorStop(1, "rgba(168, 85, 247, 0.0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const JogetPreviewStage: React.FC<EpisodeStageProps> = ({ globalFrame, fps }) => {
  const dir = evaluateShotDirector(JOGET_SHOTS, globalFrame);
  const sec = globalFrame / Math.max(1, fps);

  // Exact 120 BPM beat pulse (2.0 beats/sec = 15 frames/beat @ 30fps!)
  const beatPulse = Math.pow(Math.max(0, Math.cos(sec * Math.PI * 2.0)), 4);
  const speakerBump = 1 + beatPulse * 0.14;

  const textures = useMemo(() => {
    const floorTex = createRetroDanceFloorTexture();
    const spotTex = createWarmSpotlightTexture();
    return { floorTex, spotTex };
  }, []);

  useEffect(() => {
    return () => {
      textures.floorTex.dispose();
      textures.spotTex.dispose();
    };
  }, [textures]);

  // --- 4-PHASE BEAT-SYNCED DANCE CHOREOGRAPHY ---
  //   F000..F074 (0.0-2.5s): dance_groove (bouncing knees, hip sway, pumping elbows)
  //   F075..F149 (2.5-5.0s): dance_point_disco (high sky-point sweep + wink in MCU!)
  //   F150..F239 (5.0-8.0s): dance_wave_arms (fluid S-wave + quick 180° back-view spin F224..F231!)
  //   F240..F269 (8.0-9.0s): dance_spin_pose (heroic finale strike + squash-bounce + comic burst & sparkles!)
  const stance: Character25DStance =
    globalFrame < 75
      ? "dance_groove"
      : globalFrame < 150
        ? "dance_point_disco"
        : globalFrame < 240
          ? "dance_wave_arms"
          : "dance_spin_pose";

  const isSpinBack = globalFrame >= 224 && globalFrame <= 231;
  const poseAngle: "front" | "three_quarter_left" | "three_quarter_right" | "back" = isSpinBack
    ? "back"
    : globalFrame < 75
      ? globalFrame % 30 < 15
        ? "three_quarter_right"
        : "three_quarter_left"
      : globalFrame < 150
        ? "three_quarter_right"
        : globalFrame < 240
          ? "front"
          : "three_quarter_left";

  const eyeStyle: Character25DEyeStyle =
    globalFrame >= 96 && globalFrame <= 114
      ? "wink"
      : globalFrame >= 240 && globalFrame <= 252
        ? "wink"
        : globalFrame >= 150 && globalFrame < 224
          ? "squint_happy"
          : "squint_happy";

  const mouthStyle: Character25DMouthStyle =
    globalFrame >= 90 && globalFrame <= 125
      ? "d_tongue_happy"
      : globalFrame >= 240
        ? "d_tongue_happy"
        : globalFrame % 30 < 15
          ? "d_tongue_happy"
          : "smile";

  // Foot-anchored squash & stretch on every 2nd beat pop + big finale strike bounce at F240!
  const squashStretch: [number, number] =
    globalFrame === 240 || globalFrame === 241
      ? [1.12, 0.88]
      : globalFrame === 242 || globalFrame === 243
        ? [0.95, 1.05]
        : globalFrame === 244
          ? [1.03, 0.97]
          : [1 + beatPulse * 0.035, 1 - beatPulse * 0.03];

  const spinTurnBlink = globalFrame === 232;

  return (
    <>
      <ShotDirectorCameraDriver pos={dir.camPos} target={dir.camTarget} fov={dir.fov} />

      <LightingPresets3D
        preset="noir_heist_dark"
        shadowExtent={14}
      />

      {/* Deep Twilight Rooftop Sky Dome */}
      <DualHueBackdrop3D
        horizonColor="#4c3582"
        troughColor="#120c28"
        radius={85}
        frame={globalFrame}
        fps={fps}
      />

      {/* Checkered Retro Illuminated Rooftop Dance Floor */}
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[14, 14]} />
        <meshStandardMaterial map={textures.floorTex} roughness={0.62} metalness={0.12} />
      </mesh>
      {/* Raised Stage Deck Curb with Hand-Inked Comic Border */}
      <InkBox args={[7.4, 0.24, 6.2]} position={[0, -0.125, -0.4]} color="#261b3d" roughness={0.78} receiveShadow />

      {/* Warm Golden Hero Spotlight Pool on Floor under Dancer's Shoes (pulses gently with beat!) */}
      <mesh position={[0, 0.008, 0.05]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} scale={1 + beatPulse * 0.06}>
        <planeGeometry args={[3.4, 3.4]} />
        <meshBasicMaterial
          map={textures.spotTex}
          transparent
          opacity={0.78}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Distant Twilight City Skyline Silhouettes + Warm Glowing Windows (Gorgeous Bokeh DOF!) */}
      {[
        { x: -5.8, h: 7.5, w: 2.2, z: -14.5, col: "#1b1d45" },
        { x: -3.2, h: 10.2, w: 2.4, z: -16.5, col: "#18193d" },
        { x: -0.4, h: 8.6, w: 2.5, z: -17.5, col: "#1f204c" },
        { x: 2.6, h: 11.4, w: 2.3, z: -16.0, col: "#17183b" },
        { x: 5.5, h: 7.8, w: 2.4, z: -14.5, col: "#1d1e48" },
      ].map((b, idx) => (
        <group key={idx} position={[b.x, b.h * 0.5 - 1.5, b.z]}>
          <InkBox args={[b.w, b.h, 1.8]} color={b.col} roughness={0.9} inkOpacity={0.55} />
          {/* Warm bokeh city window grid */}
          {[-0.45, 0.45].map((wx, wi) =>
            [0.4, 1.4, 2.4].map((wy, wj) => (
              <mesh key={`${wi}-${wj}`} position={[wx, wy - b.h * 0.25, 0.92]}>
                <planeGeometry args={[0.32, 0.36]} />
                <meshBasicMaterial color={(idx + wi + wj) % 3 === 0 ? "#fde047" : "#93c5fd"} fog={false} />
              </mesh>
            )),
          )}
        </group>
      ))}

      {/* Backstage Retro Neon/Marquee Light Truss Arch Overhead */}
      <group position={[0, 0, -2.55]}>
        <InkBox args={[0.2, 3.85, 0.2]} position={[-2.65, 1.92, 0]} color="#2c2442" metalness={0.45} roughness={0.55} castShadow />
        <InkBox args={[0.2, 3.85, 0.2]} position={[2.65, 1.92, 0]} color="#2c2442" metalness={0.45} roughness={0.55} castShadow />
        <InkBox args={[5.6, 0.24, 0.24]} position={[0, 3.76, 0]} color="#352a50" metalness={0.5} roughness={0.5} castShadow />
        {/* 7 Warm Glowing Stage Marquee Bulbs pulsing on the 120 BPM beat */}
        {[-2.1, -1.4, -0.7, 0, 0.7, 1.4, 2.1].map((bx, bi) => {
          const isHot = (Math.floor(sec * 4) + bi) % 2 === 0;
          return (
            <mesh key={bi} position={[bx, 3.58, 0.14]}>
              <sphereGeometry args={[0.11, 10, 10]} />
              <meshBasicMaterial color={isHot ? "#fff3b0" : "#fb923c"} fog={false} />
            </mesh>
          );
        })}
        {/* Warm Backstage Radial Wall Wash */}
        <RadialWallWash3D position={[0, 2.25, -0.1]} size={[4.6, 3.4]} color="#fbbf24" opacity={0.28 + beatPulse * 0.12} />
      </group>

      {/* Twin Retro Vintage Speaker Towers (Woofer Cones Physically Pulse on Exact 120 BPM Kick!) */}
      {[-1.92, 1.92].map((sx, sidx) => (
        <group key={sidx} position={[sx, 0, -1.45]} rotation={[0, sx < 0 ? 0.32 : -0.32, 0]}>
          <InkBox args={[0.92, 1.65, 0.72]} position={[0, 0.825, 0]} color="#2f2544" roughness={0.76} castShadow receiveShadow />
          {/* Lower Main Bass Woofer (bounces on beat!) */}
          <group position={[0, 0.56, 0.37]} scale={[speakerBump, speakerBump, 1]}>
            <InkCylinder args={[0.32, 0.32, 0.05, 16]} rotation={[Math.PI / 2, 0, 0]} color="#161024" />
            <mesh position={[0, 0, 0.035]}>
              <circleGeometry args={[0.13, 14]} />
              <meshStandardMaterial color="#eab308" emissive="#f59e0b" emissiveIntensity={0.45 + beatPulse * 0.8} />
            </mesh>
          </group>
          {/* Upper Tweeter Cone */}
          <group position={[0, 1.24, 0.37]} scale={[1 + beatPulse * 0.08, 1 + beatPulse * 0.08, 1]}>
            <InkCylinder args={[0.2, 0.2, 0.05, 14]} rotation={[Math.PI / 2, 0, 0]} color="#161024" />
            <mesh position={[0, 0, 0.035]}>
              <circleGeometry args={[0.075, 12]} />
              <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.5 + beatPulse * 0.7} />
            </mesh>
          </group>
        </group>
      ))}

      {/* Stylized Retro DJ Turntable Stand on Right Side with Spinning Vinyl Record! */}
      <group position={[1.42, 0, -0.25]} rotation={[0, -0.38, 0]}>
        <InkBox args={[0.92, 0.86, 0.56]} position={[0, 0.43, 0]} color="#4a3142" roughness={0.74} castShadow receiveShadow />
        <InkBox args={[0.72, 0.08, 0.44]} position={[0, 0.9, 0]} color="#64748b" metalness={0.5} roughness={0.4} castShadow />
        {/* Spinning Glossy Vinyl Record + Yellow Center Label */}
        <group position={[-0.08, 0.955, 0]} rotation={[0, -sec * 3.8, 0]}>
          <InkCylinder args={[0.18, 0.18, 0.02, 18]} color="#14111c" roughness={0.22} metalness={0.35} />
          <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.065, 14]} />
            <meshBasicMaterial color="#facc15" />
          </mesh>
          {/* White spin indicator stripe so rotation reads clearly */}
          <mesh position={[0.1, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.08, 0.016]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </group>
      </group>

      {/* Foreground Left Stage Light-Stand Truss Silhouette (Rich 3-Layer Parallax in Shot 2!) */}
      <group position={[-1.38, 0, 2.35]}>
        <InkBox args={[0.2, 4.1, 0.2]} position={[0, 2.05, 0]} color="#221734" roughness={0.8} castShadow />
        <InkBox args={[0.42, 0.24, 0.26]} position={[0.16, 3.1, 0]} rotation={[0, 0, -0.4]} color="#35264c" />
      </group>

      {/* Diagonal Volumetric Stage Light Shafts (Warm Gold Left + Electric Cyan Right) */}
      <VolumetricLightShafts3D
        frame={globalFrame}
        fps={fps}
        dustCount={42}
        dustColor="#fff3c4"
        dustSize={0.0085}
        dustOpacity={0.5}
        dustCenter={[0, 1.9, -0.5]}
        dustSpread={[5.6, 3.4, 4.2]}
        dustExcludeBox={{ min: [-0.85, 0.85, -0.7], max: [0.85, 2.25, 1.4] }}
        shafts={[
          {
            position: [-1.45, 2.75, -1.15],
            rotation: [0.12, 0, -0.46],
            topRadius: 0.42,
            bottomRadius: 1.85,
            length: 6.4,
            color: "#ffe49e",
            opacity: 0.26 + beatPulse * 0.07,
          },
          {
            position: [1.55, 2.65, -1.35],
            rotation: [0.1, 0, 0.44],
            topRadius: 0.38,
            bottomRadius: 1.65,
            length: 6.2,
            color: "#60a5fa",
            opacity: 0.2 + beatPulse * 0.06,
          },
        ]}
      />

      {/* 2D-in-3D Comic Beat Sparkles, Speed Lines, Smoke & Finale Strike Impact Burst! */}
      <ComicSparkle2D3D position={[0.72, 1.88, 0.12]} frame={globalFrame} triggerFrame={90} durationFrames={5} scale={0.48} lookAtCameraPos={dir.camPos} />
      <ComicSparkle2D3D position={[0.76, 1.92, 0.12]} frame={globalFrame} triggerFrame={120} durationFrames={5} scale={0.52} lookAtCameraPos={dir.camPos} />
      <SpeedLines2D3D position={[0, 1.25, 0.14]} frame={globalFrame} startFrame={236} durationFrames={6} lookAtCameraPos={dir.camPos} />
      <ImpactBurst2D3D position={[0.68, 1.95, 0.14]} frame={globalFrame} triggerFrame={240} durationFrames={4} scale={0.85} lookAtCameraPos={dir.camPos} />
      <ComicPuffSmoke2D3D position={[0, 0.22, 0.16]} frame={globalFrame} triggerFrame={240} durationFrames={12} scale={1.2} lookAtCameraPos={dir.camPos} />
      <ComicSparkle2D3D position={[0.78, 2.02, 0.18]} frame={globalFrame} triggerFrame={243} durationFrames={6} scale={0.58} lookAtCameraPos={dir.camPos} />
      <ComicSparkle2D3D position={[-0.62, 1.68, 0.16]} frame={globalFrame} triggerFrame={252} durationFrames={6} scale={0.44} lookAtCameraPos={dir.camPos} />

      {/* HERO DANCER (Hand-Drawn Organic Variable Ink + Smooth Dance Joints + Vibrant Yellow-Gold Streetwear!) */}
      <Character25D
        preset="storm_sailor"
        headShape="silidi_capsule"
        position={[0.0, 0.015, 0.0]}
        scale={1.08}
        squashStretch={squashStretch}
        billboard={true}
        lookAtCameraPos={dir.camPos}
        billboardMode={globalFrame >= 150 && globalFrame <= 205 ? "shot_locked" : "live"}
        stance={stance}
        poseAngle={poseAngle}
        eyeStyle={eyeStyle}
        mouthStyle={mouthStyle}
        forceBlink={spinTurnBlink}
        dialogueActive={false}
        faceBlush={0.46}
        receiveShadow={true}
        emissiveIntensity={0.12}
        rimColor="#fff4bd"
        rimSide="left"
        rimIntensity={1.55}
        shadowTintColor="#24163e"
        shadowContrast={1.42}
        diagonalShadowCut={{ angleDeg: -32, offset: 14, opacity: 0.34 }}
        contactShadow={true}
        contactShadowOpacity={0.94}
        blinkSeed={5}
        frame={globalFrame}
        fps={fps}
      />

      {/* Optical Bokeh DOF + Bloom + Zero Motion Blur Guard */}
      <PostEffects3D
        config={{
          bloom: true,
          bloomThreshold: 0.8,
          bloomIntensity: 0.52,
          vignette: true,
          motionBlur: false,
        }}
        radialBlurStrength={dir.radialBlurStrength}
        shotPreset={dir.activeShot.preset}
        vignetteDarkness={0.28}
        dofFocusDistance={dir.focusDistance}
        dofFocusRange={dir.focusRange}
        dofBokehScale={dir.bokehScale}
      />
    </>
  );
};
