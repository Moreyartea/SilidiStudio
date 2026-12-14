import React from "react";
import * as THREE from "three";
import type { MouthStyle } from "../../types/scene";

interface StickmanFace3DProps {
  headRadius?: number;
  expression?: string;
  activeAction?: string;
  mouthOpen?: number;
  mouthStyle?: MouthStyle;
  wink?: boolean;
  eyeLook?: [number, number];
  mustache?: "none" | "handlebar" | "walrus";
  sweatDrops?: boolean;
  angerSteam?: boolean;
  timeSec: number;
}

/**
 * Expressive deterministic 3D face rig for Stickman3D (+X forward, +Y up).
 */
export const StickmanFace3D: React.FC<StickmanFace3DProps> = ({
  expression = "neutral",
  activeAction = "idle",
  mouthOpen = 0,
  mouthStyle = "auto",
  wink = false,
  eyeLook = [0, 0],
  mustache = "none",
  sweatDrops = false,
  angerSteam = false,
  timeSec,
}) => {
  const isYawning = activeAction === "yawn";
  const isTired = expression === "tired" || isYawning;
  const isSurprised = expression === "surprised" || activeAction === "shocked";
  const isHappy = expression === "happy" || activeAction === "laugh" || mouthStyle === "smile";
  const isGrit = mouthStyle === "grit" || angerSteam;
  const isSmug = mouthStyle === "smug";
  const isThinking =
    expression === "thinking" || activeAction === "think" || activeAction === "scribble_notebook";

  // Deterministic pseudo-random 2-frame eye blink (2.4s - 4.2s irregular interval, verified 4/4)
  const f30 = Math.floor(timeSec * 30);
  let blinkCursor = 54;
  let isBlinking = false;
  if (!isSurprised) {
    for (let iter = 0; iter < 150 && blinkCursor <= f30 + 3; iter++) {
      if (f30 >= blinkCursor && f30 < blinkCursor + 2) {
        isBlinking = true;
        break;
      }
      const h = Math.sin((iter + 1) * 91.7 + 17.3) * 43758.5453;
      blinkCursor += Math.round(72 + (h - Math.floor(h)) * 54);
    }
  }

  const resolvedMouth: MouthStyle =
    mouthStyle !== "auto"
      ? mouthStyle
      : isYawning || isSurprised
        ? "shocked"
        : isHappy
          ? "smile"
          : "auto";

  const effMouthScaleY = isYawning ? 1.85 : 0.28 + mouthOpen * 1.25;
  const lookZ = Math.max(-0.02, Math.min(0.02, eyeLook[0] * 0.02));
  const lookY = Math.max(-0.015, Math.min(0.015, eyeLook[1] * 0.015));

  return (
    <group>
      {/* Expressive Eyes with White Sclera + Pupils + Eyelids + Brows */}
      {[-0.076, 0.076].map((zOff, eyeIdx) => {
        const isWinkingEye = wink && eyeIdx === 1;
        const eyeHeightScale = isBlinking || isWinkingEye
          ? 0.14
          : isTired
            ? 0.42
            : isSurprised
              ? 1.18
              : isHappy
                ? 0.85
                : 1.0;

        const browY = isSurprised ? 0.088 : isGrit ? 0.058 : isSmug && eyeIdx === 0 ? 0.082 : 0.068;
        const browTilt = isGrit
          ? eyeIdx === 0
            ? 0.34
            : -0.34
          : isSurprised
            ? eyeIdx === 0
              ? -0.24
              : 0.24
            : isThinking
              ? eyeIdx === 0
                ? 0.18
                : -0.22
              : isSmug
                ? eyeIdx === 0
                  ? -0.18
                  : 0.08
                : 0;

        return (
          <group key={eyeIdx} position={[0.236, 0.042, zOff]}>
            {!isWinkingEye ? (
              <group scale={[0.52, eyeHeightScale, 1]}>
                {/* White sclera */}
                <mesh>
                  <sphereGeometry args={[0.056, 14, 14]} />
                  <meshStandardMaterial color="#ffffff" roughness={0.22} />
                </mesh>
                {/* Thin dark sclera rim */}
                <mesh scale={1.06}>
                  <sphereGeometry args={[0.056, 14, 14]} />
                  <meshBasicMaterial color="#0f172a" side={THREE.BackSide} />
                </mesh>
                {/* Dark pupil */}
                <mesh position={[0.038, lookY, lookZ]}>
                  <sphereGeometry args={[isSurprised ? 0.024 : 0.031, 12, 12]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.18} />
                </mesh>
                {/* Specular highlight glint */}
                <mesh position={[0.058, lookY + 0.012, lookZ + 0.011]}>
                  <sphereGeometry args={[0.0085, 8, 8]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
              </group>
            ) : (
              /* Cute wink arc */
              <mesh position={[0.018, 0, 0]} rotation={[0, Math.PI * 0.5, 0.15]}>
                <torusGeometry args={[0.036, 0.009, 8, 14, Math.PI]} />
                <meshStandardMaterial color="#0f172a" roughness={0.3} />
              </mesh>
            )}

            {/* Articulated Eyebrow */}
            <mesh position={[0.022, browY, 0]} rotation={[browTilt, 0, 0]}>
              <boxGeometry args={[0.022, 0.019, 0.088]} />
              <meshStandardMaterial color="#0f172a" roughness={0.35} />
            </mesh>
          </group>
        );
      })}

      {/* Optional Mustache */}
      {mustache !== "none" && (
        <group position={[0.26, -0.026, 0]}>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[0, mustache === "walrus" ? -0.01 : 0, side * 0.044]}
              rotation={[side * (mustache === "handlebar" ? -0.22 : 0.18), 0, 0]}
              scale={mustache === "walrus" ? [0.7, 0.9, 1.35] : [0.65, 0.55, 1.25]}
            >
              <sphereGeometry args={[0.046, 12, 10]} />
              <meshStandardMaterial color="#475569" roughness={0.65} />
            </mesh>
          ))}
        </group>
      )}

      {/* Articulated Mouth */}
      {resolvedMouth === "grit" ? (
        <group position={[0.256, -0.088, 0]}>
          <mesh>
            <boxGeometry args={[0.032, 0.058, 0.135]} />
            <meshStandardMaterial color="#0f172a" roughness={0.35} />
          </mesh>
          <mesh position={[0.008, 0, 0]}>
            <boxGeometry args={[0.028, 0.044, 0.118]} />
            <meshStandardMaterial color="#ffffff" roughness={0.22} />
          </mesh>
          {[-0.032, 0, 0.032].map((tz, i) => (
            <mesh key={i} position={[0.022, 0, tz]}>
              <boxGeometry args={[0.006, 0.044, 0.006]} />
              <meshBasicMaterial color="#0f172a" />
            </mesh>
          ))}
        </group>
      ) : resolvedMouth === "smile" ? (
        <group position={[0.256, -0.075, 0]}>
          <mesh rotation={[0, Math.PI * 0.5, Math.PI]}>
            <torusGeometry args={[0.052, 0.012, 8, 16, Math.PI]} />
            <meshStandardMaterial color="#0f172a" roughness={0.3} />
          </mesh>
          {mouthOpen > 0.15 && (
            <mesh position={[-0.004, -0.018, 0]} scale={[0.55, 0.45 + mouthOpen * 0.65, 1.0]}>
              <sphereGeometry args={[0.045, 12, 12]} />
              <meshStandardMaterial color="#7f1d1d" roughness={0.35} />
            </mesh>
          )}
        </group>
      ) : resolvedMouth === "frown" ? (
        <mesh position={[0.256, -0.108, 0]} rotation={[0, Math.PI * 0.5, 0]}>
          <torusGeometry args={[0.046, 0.011, 8, 16, Math.PI]} />
          <meshStandardMaterial color="#0f172a" roughness={0.3} />
        </mesh>
      ) : resolvedMouth === "smug" ? (
        <mesh position={[0.256, -0.088, 0.016]} rotation={[0.24, 0, 0]}>
          <boxGeometry args={[0.022, 0.016 + mouthOpen * 0.026, 0.095]} />
          <meshStandardMaterial color="#0f172a" roughness={0.3} />
        </mesh>
      ) : (
        <mesh
          position={[0.254, -0.092, 0]}
          scale={[0.68, resolvedMouth === "shocked" ? Math.max(1.2, effMouthScaleY) : effMouthScaleY, 1.1]}
        >
          <sphereGeometry args={[0.046, 12, 12]} />
          <meshStandardMaterial color={isYawning ? "#991b1b" : "#0f172a"} roughness={0.3} />
        </mesh>
      )}

      {/* Animated Sweat Drop */}
      {sweatDrops && (
        <group
          position={[0.14, 0.14 - ((timeSec * 0.6) % 0.12), 0.24]}
          scale={1 + Math.sin(timeSec * 7) * 0.08}
        >
          <mesh scale={[0.7, 1.35, 0.7]}>
            <sphereGeometry args={[0.032, 10, 10]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.25} roughness={0.12} />
          </mesh>
        </group>
      )}

      {/* Cartoon Anger Steam Puffs Shooting from Left/Right Sides of Head */}
      {angerSteam &&
        [-1, 1].map((side) =>
          [0, 1, 2].map((puffIdx) => {
            const p = (timeSec * 1.85 + puffIdx * 0.33) % 1;
            const zDist = side * (0.28 + p * 0.34);
            const yRise = 0.08 + p * 0.18;
            const r = 0.065 * Math.sin(p * Math.PI) + 0.02;
            return (
              <mesh key={`${side}-${puffIdx}`} position={[-0.02, yRise, zDist]}>
                <dodecahedronGeometry args={[r, 1]} />
                <meshStandardMaterial
                  color="#ffffff"
                  roughness={0.85}
                  transparent
                  opacity={Math.max(0.1, (1 - p) * 0.92)}
                />
              </mesh>
            );
          }),
        )}
    </group>
  );
};
