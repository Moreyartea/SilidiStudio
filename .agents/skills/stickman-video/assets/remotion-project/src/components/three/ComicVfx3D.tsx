import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

const INK = "#1e1426";

/**
 * Pass #6 Core Upgrade (CAT-10 — GAP-0014, GAP-0016):
 * 2-3 Frame Radial Comic Impact Burst (6-8 crisp tapered ink + gold impact wedges)
 * synced 0-frame onto lever slams, switch clicks, or physical contact!
 */
export const ImpactBurst2D3D: React.FC<{
  position: [number, number, number];
  frame: number;
  triggerFrame: number;
  durationFrames?: number;
  scale?: number;
  accentColor?: string;
  lookAtCameraPos?: [number, number, number];
}> = ({
  position,
  frame,
  triggerFrame,
  durationFrames = 3,
  scale = 0.72,
  accentColor = "#fde047",
  lookAtCameraPos,
}) => {
  const age = frame - triggerFrame;
  const active = age >= 0 && age < durationFrames;
  const groupRef = useRef<THREE.Group>(null);
  const { camera } = useThree();

  const texture = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d");
    if (g) {
      g.clearRect(0, 0, 256, 256);
      const cx = 128;
      const cy = 128;
      const rays = 8;
      for (let i = 0; i < rays; i++) {
        const ang = (i / rays) * Math.PI * 2 + 0.22;
        const rIn = 42;
        const rOut = i % 2 === 0 ? 116 : 96;
        g.save();
        g.translate(cx, cy);
        g.rotate(ang);
        g.beginPath();
        g.moveTo(rIn, -5);
        g.lineTo(rOut, 0);
        g.lineTo(rIn, 5);
        g.closePath();
        g.fillStyle = i % 2 === 0 ? INK : accentColor;
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 4;
        g.stroke();
        g.restore();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [accentColor]);

  useEffect(() => () => texture.dispose(), [texture]);

  useLayoutEffect(() => {
    if (!groupRef.current) return;
    const cx = lookAtCameraPos ? lookAtCameraPos[0] : camera.position.x;
    const cz = lookAtCameraPos ? lookAtCameraPos[2] : camera.position.z;
    groupRef.current.rotation.set(0, Math.atan2(cx - position[0], cz - position[2]), 0);
  }, [camera.position.x, camera.position.z, lookAtCameraPos, position]);

  if (!active) return null;
  const pop = 0.78 + (age / Math.max(1, durationFrames - 1)) * 0.42;
  return (
    <group ref={groupRef} position={position} scale={scale * pop}>
      <mesh renderOrder={8}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={texture} transparent depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  );
};

/**
 * Pass #6 Core Upgrade (CAT-10 — GAP-0017, F0038-F0049):
 * Crisp vertical/directional 2D comic speed streaks for recoils, launches, and sudden snaps!
 */
export const SpeedLines2D3D: React.FC<{
  position: [number, number, number];
  frame: number;
  startFrame: number;
  durationFrames?: number;
  scale?: [number, number];
  color?: string;
  lookAtCameraPos?: [number, number, number];
}> = ({
  position,
  frame,
  startFrame,
  durationFrames = 6,
  scale = [1.4, 2.0],
  color = "#fff7eb",
  lookAtCameraPos,
}) => {
  const age = frame - startFrame;
  const active = age >= 0 && age < durationFrames;
  const groupRef = useRef<THREE.Group>(null);
  const { camera } = useThree();

  const texture = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 384;
    const g = c.getContext("2d");
    if (g) {
      g.clearRect(0, 0, 256, 384);
      const cols = [26, 56, 98, 162, 202, 232];
      cols.forEach((x, idx) => {
        const y0 = 24 + (idx % 3) * 34;
        const len = 180 + (idx % 2) * 85;
        const grad = g.createLinearGradient(x, y0, x, y0 + len);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(0.25, color);
        grad.addColorStop(0.8, color);
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g.strokeStyle = grad;
        g.lineWidth = idx % 2 === 0 ? 7 : 4.5;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(x, y0);
        g.lineTo(x, y0 + len);
        g.stroke();
      });
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [color]);

  useEffect(() => () => texture.dispose(), [texture]);

  useLayoutEffect(() => {
    if (!groupRef.current) return;
    const cx = lookAtCameraPos ? lookAtCameraPos[0] : camera.position.x;
    const cz = lookAtCameraPos ? lookAtCameraPos[2] : camera.position.z;
    groupRef.current.rotation.set(0, Math.atan2(cx - position[0], cz - position[2]), 0);
  }, [camera.position.x, camera.position.z, lookAtCameraPos, position]);

  if (!active) return null;
  const fade = 1 - age / durationFrames;
  return (
    <group ref={groupRef} position={[position[0], position[1] + age * 0.04, position[2]]} scale={[scale[0], scale[1], 1]}>
      <mesh renderOrder={7}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={texture} transparent opacity={0.82 * fade} depthWrite={false} />
      </mesh>
    </group>
  );
};

/**
 * Pass #6 Core Upgrade (CAT-10 — F0115 glint, F0929-F0931 3-frame 4-point star sparkle FX):
 * Crisp 3-frame animated 4-point comic star sparkle (grows -> peaks -> shrinks cleanly).
 */
export const ComicSparkle2D3D: React.FC<{
  position: [number, number, number];
  frame: number;
  triggerFrame: number;
  durationFrames?: number;
  scale?: number;
  color?: string;
  lookAtCameraPos?: [number, number, number];
}> = ({
  position,
  frame,
  triggerFrame,
  durationFrames = 4,
  scale = 0.42,
  color = "#fffbe0",
  lookAtCameraPos,
}) => {
  const age = frame - triggerFrame;
  const active = age >= 0 && age < durationFrames;
  const groupRef = useRef<THREE.Group>(null);
  const { camera } = useThree();

  const texture = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    if (g) {
      g.clearRect(0, 0, 128, 128);
      g.fillStyle = color;
      g.strokeStyle = INK;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(64, 6);
      g.quadraticCurveTo(68, 58, 122, 64);
      g.quadraticCurveTo(68, 70, 64, 122);
      g.quadraticCurveTo(60, 70, 6, 64);
      g.quadraticCurveTo(60, 58, 64, 6);
      g.closePath();
      g.fill();
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [color]);

  useEffect(() => () => texture.dispose(), [texture]);

  useLayoutEffect(() => {
    if (!groupRef.current) return;
    const cx = lookAtCameraPos ? lookAtCameraPos[0] : camera.position.x;
    const cz = lookAtCameraPos ? lookAtCameraPos[2] : camera.position.z;
    groupRef.current.rotation.set(0, Math.atan2(cx - position[0], cz - position[2]), 0);
  }, [camera.position.x, camera.position.z, lookAtCameraPos, position]);

  if (!active) return null;
  const bell = Math.sin(((age + 0.5) / durationFrames) * Math.PI);
  return (
    <group ref={groupRef} position={position} scale={scale * (0.45 + bell * 0.75)}>
      <mesh renderOrder={9}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={texture} transparent depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  );
};

/**
 * Pass #6 Core Upgrade (CAT-10 — F0038-F0044 billowing cel-shaded 2D launch/landing dust puffs):
 */
export const ComicPuffSmoke2D3D: React.FC<{
  position: [number, number, number];
  frame: number;
  triggerFrame: number;
  durationFrames?: number;
  scale?: number;
  lookAtCameraPos?: [number, number, number];
}> = ({ position, frame, triggerFrame, durationFrames = 10, scale = 1.15, lookAtCameraPos }) => {
  const age = frame - triggerFrame;
  const active = age >= 0 && age < durationFrames;
  const groupRef = useRef<THREE.Group>(null);
  const { camera } = useThree();

  const texture = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const g = c.getContext("2d");
    if (g) {
      g.clearRect(0, 0, 256, 128);
      const puffs = [
        [62, 84, 34],
        [98, 66, 40],
        [156, 68, 38],
        [194, 86, 32],
        [128, 78, 36],
      ];
      g.fillStyle = "#6d5f80";
      for (const [x, y, r] of puffs) {
        g.beginPath();
        g.arc(x, y, r + 4, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "#f8f5f0";
      for (const [x, y, r] of puffs) {
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);

  useEffect(() => () => texture.dispose(), [texture]);

  useLayoutEffect(() => {
    if (!groupRef.current) return;
    const cx = lookAtCameraPos ? lookAtCameraPos[0] : camera.position.x;
    const cz = lookAtCameraPos ? lookAtCameraPos[2] : camera.position.z;
    groupRef.current.rotation.set(0, Math.atan2(cx - position[0], cz - position[2]), 0);
  }, [camera.position.x, camera.position.z, lookAtCameraPos, position]);

  if (!active) return null;
  const t = age / durationFrames;
  const grow = 0.5 + t * 0.72;
  const alpha = Math.max(0, 1 - t * t);
  return (
    <group ref={groupRef} position={[position[0], position[1] + t * 0.16, position[2]]} scale={[scale * grow, scale * 0.5 * grow, 1]}>
      <mesh renderOrder={6}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={texture} transparent opacity={0.86 * alpha} depthWrite={false} />
      </mesh>
    </group>
  );
};
