import React, { useEffect, useMemo } from "react";
import * as THREE from "three";

const DEFAULT_INK = "#1e1426";

/**
 * Pass #7 Hand-Drawn Comic Craft (ANGLE-Safe Variable-Width 3D Comic Borders!):
 * Overcomes Windows ANGLE D3D11's 1px WebGL lineWidth limit by injecting a lightweight (~10 GLSL ops)
 * deterministic variable-thickness hand-inked border along UV face edges on any MeshStandardMaterial.
 * Automatically draws thicker ink on bottom/underside & corners with subtle organic brush-width variance!
 */
export function applyHandInkedBorderToMaterial(
  mat: THREE.MeshStandardMaterial,
  opts: { inkColor?: string; inkWidth?: number; inkStrength?: number; aspect?: [number, number] } = {},
): void {
  const inkCol = new THREE.Color(opts.inkColor ?? DEFAULT_INK);
  const inkWidth = opts.inkWidth ?? 0.036;
  const inkStrength = opts.inkStrength ?? 0.88;
  const ax = opts.aspect?.[0] ?? 1.0;
  const ay = opts.aspect?.[1] ?? 1.0;

  mat.customProgramCacheKey = () =>
    `hand_inked_border_${inkCol.getHexString()}_${inkWidth.toFixed(3)}_${ax.toFixed(1)}_${ay.toFixed(1)}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uComicInkCol = { value: inkCol };
    shader.uniforms.uComicInkW = { value: inkWidth };
    shader.uniforms.uComicInkStr = { value: inkStrength };
    shader.uniforms.uComicAspect = { value: new THREE.Vector2(ax, ay) };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec2 vComicUv;`,
      )
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
vComicUv = uv;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec3 uComicInkCol;
uniform float uComicInkW;
uniform float uComicInkStr;
uniform vec2 uComicAspect;
varying vec2 vComicUv;`,
      )
      .replace(
        "#include <dithering_fragment>",
        `vec2 cuv = fract(vComicUv);
float dx = min(cuv.x, 1.0 - cuv.x) * uComicAspect.x;
float dy = min(cuv.y, 1.0 - cuv.y) * uComicAspect.y;
float edgeD = min(dx, dy);
float brushVar = 0.24 * sin(cuv.x * 17.0 + cuv.y * 11.0) + 0.16 * cos(cuv.x * 31.0 - cuv.y * 23.0);
float bottomWeight = 1.0 + (1.0 - cuv.y) * 0.42;
float wEff = max(0.004, uComicInkW * bottomWeight * (1.0 + brushVar));
float inkMask = 1.0 - smoothstep(wEff * 0.45, wEff, edgeD);
gl_FragColor.rgb = mix(gl_FragColor.rgb, uComicInkCol, inkMask * uComicInkStr);
#include <dithering_fragment>`,
      );
  };
  mat.needsUpdate = true;
}

export interface InkBoxProps {
  args: [number, number, number];
  position?: [number, number, number];
  rotation?: [number, number, number];
  color?: string;
  map?: THREE.Texture;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  inkColor?: string;
  inkOpacity?: number;
}

/**
 * Pass #6 Core Upgrade (CAT-01, CAT-07 — GAP-0006, GAP-0093, GAP-0191, GAP-0275):
 * 3D Box with crisp interior-crease EdgesGeometry ink outlines (zero BackSide inverted-hull tearing!),
 * fully synced with cross-dissolve opacity and Intel UHD friendly.
 */
export const InkBox: React.FC<InkBoxProps> = ({
  args,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  color = "#ffffff",
  map,
  roughness = 0.82,
  metalness = 0.05,
  emissive,
  emissiveIntensity = 0,
  opacity = 1,
  castShadow = false,
  receiveShadow = false,
  inkColor = DEFAULT_INK,
  inkOpacity = 0.88,
}) => {
  const [w, h, d] = args;
  const { boxGeo, edgesGeo, mat } = useMemo(() => {
    const b = new THREE.BoxGeometry(w, h, d);
    const e = new THREE.EdgesGeometry(b, 18);
    const m = new THREE.MeshStandardMaterial({
      color,
      map,
      roughness,
      metalness,
      emissive: emissive ?? "#000000",
      emissiveIntensity,
      transparent: opacity < 0.99,
      opacity,
    });
    // Calibrate hand-inked border thickness cleanly to physical box dimensions!
    const minDim = Math.max(0.08, Math.min(w, h, d));
    const maxDim = Math.max(w, h, d);
    const inkW = Math.max(0.014, Math.min(0.055, 0.022 / Math.sqrt(minDim)));
    const aspX = Math.min(4.0, maxDim / Math.max(0.12, minDim));
    applyHandInkedBorderToMaterial(m, {
      inkColor,
      inkWidth: inkW,
      inkStrength: inkOpacity,
      aspect: [Math.min(2.2, Math.sqrt(aspX)), 1.0],
    });
    return { boxGeo: b, edgesGeo: e, mat: m };
  }, [w, h, d, color, map, roughness, metalness, emissive, emissiveIntensity, inkColor, inkOpacity]);

  mat.transparent = opacity < 0.99;
  mat.opacity = opacity;

  useEffect(() => {
    return () => {
      boxGeo.dispose();
      edgesGeo.dispose();
      mat.dispose();
    };
  }, [boxGeo, edgesGeo, mat]);

  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={boxGeo} material={mat} castShadow={castShadow} receiveShadow={receiveShadow} />
      <lineSegments geometry={edgesGeo} scale={[1.003, 1.003, 1.003]}>
        <lineBasicMaterial
          color={inkColor}
          transparent
          opacity={inkOpacity * opacity}
        />
      </lineSegments>
    </group>
  );
};

export interface InkCylinderProps {
  args: [number, number, number, number?];
  position?: [number, number, number];
  rotation?: [number, number, number];
  color?: string;
  map?: THREE.Texture;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  inkColor?: string;
  inkOpacity?: number;
  edgeThreshold?: number;
}

/**
 * 3D Cylinder with crisp crease & rim ink outlines via EdgesGeometry.
 */
export const InkCylinder: React.FC<InkCylinderProps> = ({
  args,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  color = "#ffffff",
  map,
  roughness = 0.78,
  metalness = 0.1,
  emissive,
  emissiveIntensity = 0,
  opacity = 1,
  castShadow = false,
  receiveShadow = false,
  inkColor = DEFAULT_INK,
  inkOpacity = 0.84,
  edgeThreshold = 22,
}) => {
  const [rt, rb, h, segs = 12] = args;
  const { cylGeo, edgesGeo } = useMemo(() => {
    const c = new THREE.CylinderGeometry(rt, rb, h, segs);
    const e = new THREE.EdgesGeometry(c, edgeThreshold);
    return { cylGeo: c, edgesGeo: e };
  }, [rt, rb, h, segs, edgeThreshold]);

  useEffect(() => {
    return () => {
      cylGeo.dispose();
      edgesGeo.dispose();
    };
  }, [cylGeo, edgesGeo]);

  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={cylGeo} castShadow={castShadow} receiveShadow={receiveShadow}>
        <meshStandardMaterial
          color={color}
          map={map}
          roughness={roughness}
          metalness={metalness}
          emissive={emissive ?? "#000000"}
          emissiveIntensity={emissiveIntensity}
          transparent={opacity < 0.99}
          opacity={opacity}
        />
      </mesh>
      <lineSegments geometry={edgesGeo} scale={[1.004, 1.004, 1.004]}>
        <lineBasicMaterial
          color={inkColor}
          transparent
          opacity={inkOpacity * opacity}
        />
      </lineSegments>
    </group>
  );
};

export interface HingedDoor3DProps {
  position?: [number, number, number];
  rotationY?: number;
  openDeg?: number;
  opacity?: number;
  labelText?: string;
  frameColor?: string;
  doorColor?: string;
}

/**
 * Pass #6 Core Upgrade (CAT-01, CAT-05 — GAP-0057, GAP-0292, GAP-0064):
 * Real 3D beveled doorframe with true pivoting hinged door leaf, transparent inset window,
 * metallic door handle, crisp crease ink outlines, and optional diegetic taped signage.
 */
export const HingedDoor3D: React.FC<HingedDoor3DProps> = ({
  position = [0, 0, 0],
  rotationY = 0,
  openDeg = 0,
  opacity = 1,
  labelText = "NOIR ARCHIVE",
  frameColor = "#2a2038",
  doorColor = "#4e3942",
}) => {
  const signTex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 96;
    const g = c.getContext("2d");
    if (g) {
      g.fillStyle = "#f4ebd4";
      g.fillRect(0, 0, 256, 96);
      g.strokeStyle = "#1e1426";
      g.lineWidth = 6;
      g.strokeRect(4, 4, 248, 88);
      // Masking tape corner strips
      g.fillStyle = "#e5d5a7";
      g.fillRect(0, 0, 38, 18);
      g.fillRect(218, 78, 38, 18);
      g.fillStyle = "#1e1426";
      g.font = "900 24px Arial, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(labelText, 128, 48);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [labelText]);

  useEffect(() => () => signTex.dispose(), [signTex]);

  const openRad = (openDeg * Math.PI) / 180;

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Outer Beveled Doorframe */}
      <InkBox args={[0.14, 2.48, 0.2]} position={[-0.64, 1.24, 0]} color={frameColor} opacity={opacity} castShadow receiveShadow />
      <InkBox args={[0.14, 2.48, 0.2]} position={[0.64, 1.24, 0]} color={frameColor} opacity={opacity} castShadow receiveShadow />
      <InkBox args={[1.42, 0.14, 0.22]} position={[0, 2.46, 0]} color={frameColor} opacity={opacity} castShadow receiveShadow />

      {/* Hinged Door Leaf pivoting around left jamb (-0.56) */}
      <group position={[-0.56, 0, 0.02]} rotation={[0, openRad, 0]}>
        {/* Lower solid door panel */}
        <InkBox args={[1.12, 1.28, 0.08]} position={[0.56, 0.64, 0]} color={doorColor} opacity={opacity} castShadow receiveShadow />
        {/* Side window stiles & top header rail around inset glass window */}
        <InkBox args={[0.2, 1.08, 0.08]} position={[0.1, 1.82, 0]} color={doorColor} opacity={opacity} castShadow />
        <InkBox args={[0.2, 1.08, 0.08]} position={[1.02, 1.82, 0]} color={doorColor} opacity={opacity} castShadow />
        <InkBox args={[1.12, 0.2, 0.08]} position={[0.56, 2.28, 0]} color={doorColor} opacity={opacity} castShadow />
        {/* Translucent inset glass pane with subtle warm/cool glint */}
        <mesh position={[0.56, 1.76, 0]}>
          <planeGeometry args={[0.72, 0.88]} />
          <meshStandardMaterial
            color="#9ec5ff"
            roughness={0.14}
            metalness={0.25}
            transparent
            opacity={0.32 * opacity}
          />
        </mesh>
        {/* Brass Lever Handle */}
        <InkBox args={[0.16, 0.04, 0.14]} position={[0.96, 1.04, 0.06]} color="#eab308" metalness={0.72} roughness={0.3} opacity={opacity} />
        {/* Slightly Crooked Taped Diegetic Sign Plate */}
        <mesh position={[0.56, 1.22, 0.046]} rotation={[0, 0, -0.04]}>
          <planeGeometry args={[0.64, 0.22]} />
          <meshStandardMaterial map={signTex} roughness={0.85} transparent opacity={opacity} />
        </mesh>
      </group>
    </group>
  );
};

export interface InteractiveBreakerBox3DProps {
  position?: [number, number, number];
  rotationY?: number;
  doorOpenDeg?: number;
  /** Array of switch states (true = ON green LED, false = OFF dark/red LED) */
  switchesOn?: [boolean, boolean, boolean];
  opacity?: number;
}

/**
 * Pass #6 Core Upgrade (CAT-05, CAT-09 — GAP-0336, GAP-0343, GAP-0316):
 * 3D Hinged Electrical Breaker Cabinet with physical flipping toggle switches & live LED indicators.
 */
export const InteractiveBreakerBox3D: React.FC<InteractiveBreakerBox3DProps> = ({
  position = [0, 0, 0],
  rotationY = 0,
  doorOpenDeg = 125,
  switchesOn = [true, true, false],
  opacity = 1,
}) => {
  const openRad = (-doorOpenDeg * Math.PI) / 180;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Steel Cabinet Body */}
      <InkBox args={[0.52, 0.7, 0.16]} position={[0, 0, 0]} color="#475569" metalness={0.45} roughness={0.55} opacity={opacity} castShadow receiveShadow />
      {/* Inner Dark Backplane */}
      <mesh position={[0, 0, 0.082]}>
        <planeGeometry args={[0.42, 0.58]} />
        <meshStandardMaterial color="#1e2436" roughness={0.8} transparent={opacity < 0.99} opacity={opacity} />
      </mesh>
      {/* 3 Physical Rocker Switches + Live LEDs */}
      {switchesOn.map((isOn, idx) => {
        const sy = 0.16 - idx * 0.16;
        return (
          <group key={idx} position={[0, sy, 0.095]}>
            <InkBox args={[0.3, 0.09, 0.04]} position={[-0.02, 0, 0]} color="#334155" opacity={opacity} />
            {/* Toggle Lever */}
            <InkBox
              args={[0.09, 0.032, 0.06]}
              position={[isOn ? 0.04 : -0.06, 0, 0.03]}
              rotation={[0, 0, isOn ? 0.35 : -0.35]}
              color={isOn ? "#facc15" : "#94a3b8"}
              opacity={opacity}
            />
            {/* Live LED Status Indicator */}
            <mesh position={[0.16, 0, 0.015]}>
              <sphereGeometry args={[0.024, 10, 10]} />
              <meshStandardMaterial
                color={isOn ? "#4ade80" : "#7f1d1d"}
                emissive={isOn ? "#22c55e" : "#ef4444"}
                emissiveIntensity={(isOn ? 1.8 : 0.45) * opacity}
                transparent={opacity < 0.99}
                opacity={opacity}
              />
            </mesh>
          </group>
        );
      })}
      {/* Hinged Front Cabinet Door */}
      <group position={[-0.26, 0, 0.085]} rotation={[0, openRad, 0]}>
        <InkBox args={[0.52, 0.7, 0.03]} position={[0.26, 0, 0]} color="#64748b" metalness={0.5} roughness={0.48} opacity={opacity} castShadow />
      </group>
    </group>
  );
};

/**
 * Pass #6 Core Upgrade (CAT-06 — GAP-0304):
 * Warm radial wall-wash halo behind practical sconces contrasting against deep midnight shadows.
 */
export const RadialWallWash3D: React.FC<{
  position: [number, number, number];
  rotation?: [number, number, number];
  size?: [number, number];
  color?: string;
  opacity?: number;
}> = ({ position, rotation = [0, 0, 0], size = [2.6, 2.6], color = "#fbbf24", opacity = 0.45 }) => {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    if (g) {
      const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, "rgba(255, 240, 185, 0.95)");
      grad.addColorStop(0.35, "rgba(251, 191, 36, 0.45)");
      grad.addColorStop(0.75, "rgba(245, 158, 11, 0.12)");
      grad.addColorStop(1, "rgba(245, 158, 11, 0.0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);

  useEffect(() => () => tex.dispose(), [tex]);

  if (opacity <= 0.01) return null;
  return (
    <mesh position={position} rotation={rotation} renderOrder={2}>
      <planeGeometry args={size} />
      <meshBasicMaterial
        map={tex}
        color={color}
        transparent
        opacity={opacity}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
};
