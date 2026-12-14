import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";

/**
 * Patch any MeshStandardMaterial with lightweight Dual-Hue Atmospheric Haze:
 * - Warm horizon haze (e.g. #efc7a0) at high Y
 * - Cool indigo-violet trough fog (e.g. #4023aa) at low Y
 * Verified from Video #3 (v3_rail_07_canyon_dual_hue_haze.jpg). ~6 GLSL ops, Intel UHD friendly.
 */
export function applyDualHueHazeToMaterial(
  mat: THREE.MeshStandardMaterial,
  opts: {
    horizonColor?: string;
    troughColor?: string;
    troughY?: number;
    horizonY?: number;
    fogNear?: number;
    fogFar?: number;
    strength?: number;
  } = {},
): void {
  const horizonCol = new THREE.Color(opts.horizonColor ?? "#efc7a0");
  const troughCol = new THREE.Color(opts.troughColor ?? "#4023aa");
  const troughY = opts.troughY ?? -6.0;
  const horizonY = opts.horizonY ?? 12.0;
  const fogNear = opts.fogNear ?? 14.0;
  const fogFar = opts.fogFar ?? 115.0;
  const strength = opts.strength ?? 0.82;

  mat.customProgramCacheKey = () =>
    `dual_hue_haze_${horizonCol.getHexString()}_${troughCol.getHexString()}_${troughY}_${horizonY}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDualHorizonColor = { value: horizonCol };
    shader.uniforms.uDualTroughColor = { value: troughCol };
    shader.uniforms.uDualTroughY = { value: troughY };
    shader.uniforms.uDualHorizonY = { value: horizonY };
    shader.uniforms.uDualFogNear = { value: fogNear };
    shader.uniforms.uDualFogFar = { value: fogFar };
    shader.uniforms.uDualFogStrength = { value: strength };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vDualWorldPos;
varying float vDualViewDepth;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vec4 dualWp = modelMatrix * vec4(transformed, 1.0);
vDualWorldPos = dualWp.xyz;
vDualViewDepth = -(viewMatrix * dualWp).z;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec3 uDualHorizonColor;
uniform vec3 uDualTroughColor;
uniform float uDualTroughY;
uniform float uDualHorizonY;
uniform float uDualFogNear;
uniform float uDualFogFar;
uniform float uDualFogStrength;
varying vec3 vDualWorldPos;
varying float vDualViewDepth;`,
      )
      .replace(
        "#include <fog_fragment>",
        `float dualHeightT = smoothstep(uDualTroughY, uDualHorizonY, vDualWorldPos.y);
vec3 dualFogCol = mix(uDualTroughColor, uDualHorizonColor, dualHeightT);
float dualFogAmt = smoothstep(uDualFogNear, uDualFogFar, vDualViewDepth) * uDualFogStrength;
gl_FragColor.rgb = mix(gl_FragColor.rgb, dualFogCol, clamp(dualFogAmt, 0.0, 0.92));`,
      );
  };
  mat.needsUpdate = true;
}

export interface DualHueBackdrop3DProps {
  horizonColor?: string;
  troughColor?: string;
  radius?: number;
  position?: [number, number, number];
  opacity?: number;
  /** Optional frame number for ultra-gentle wispy horizon cloud-band drift */
  frame?: number;
  fps?: number;
}

/**
 * Lightweight atmospheric horizon + canyon-trough gradient dome (fog={false})
 * with subtle painterly horizon cloud strata (zero primitive sphere clouds!).
 */
export const DualHueBackdrop3D: React.FC<DualHueBackdrop3DProps> = ({
  horizonColor = "#efc7a0",
  troughColor = "#4023aa",
  radius = 120,
  position = [0, 0, 0],
  opacity = 1.0,
  frame = 0,
  fps = 30,
}) => {
  const sec = frame / Math.max(1, fps);
  const mat = useMemo(() => {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      transparent: opacity < 0.99,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color("#4f8de8") },
        uHorizon: { value: new THREE.Color(horizonColor) },
        uTrough: { value: new THREE.Color(troughColor) },
        uOpacity: { value: opacity },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uTrough;
        uniform float uOpacity;
        uniform float uTime;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.55))
            : mix(uHorizon, uTrough, pow(clamp(-y * 2.2, 0.0, 1.0), 0.72));
          // Painterly low-horizon wispy cloud bands (flat, atmospheric, zero puffy spheres!)
          if (y > 0.02 && y < 0.34) {
            float az = atan(vDir.x, -vDir.z);
            float w1 = sin(az * 4.5 + uTime * 0.08) * 0.5 + 0.5;
            float w2 = sin(az * 9.0 - uTime * 0.05 + 1.7) * 0.5 + 0.5;
            float bandA = smoothstep(0.04, 0.11, y) * smoothstep(0.22, 0.12, y);
            float bandB = smoothstep(0.14, 0.21, y) * smoothstep(0.32, 0.22, y);
            float wisp = bandA * smoothstep(0.45, 0.88, w1 * 0.7 + w2 * 0.3) * 0.34
                       + bandB * smoothstep(0.55, 0.92, w2 * 0.65 + w1 * 0.35) * 0.22;
            vec3 cloudCol = mix(uHorizon * 1.06, vec3(1.0, 0.96, 0.90), 0.55);
            col = mix(col, cloudCol, clamp(wisp, 0.0, 0.42));
          }
          gl_FragColor = vec4(col, uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }, [horizonColor, opacity, troughColor]);

  useLayoutEffect(() => {
    mat.uniforms.uTime.value = sec;
  }, [mat, sec]);

  useEffect(() => {
    return () => {
      mat.dispose();
    };
  }, [mat]);

  return (
    <mesh position={position} material={mat}>
      <sphereGeometry args={[radius, 28, 18]} />
    </mesh>
  );
};

export interface LightShaftSpec {
  position: [number, number, number];
  rotation?: [number, number, number];
  topRadius?: number;
  bottomRadius?: number;
  length?: number;
  color?: string;
  opacity?: number;
}

export interface VolumetricLightShafts3DProps {
  shafts: LightShaftSpec[];
  frame?: number;
  fps?: number;
  dustCount?: number;
  dustColor?: string;
  dustCenter?: [number, number, number];
  dustSpread?: [number, number, number];
  /** Pass #4 Craft: fine mote radius (default 0.0085 instead of large distracting spheres) */
  dustSize?: number;
  /** Pass #4 Craft: subtle mote opacity (default 0.46) */
  dustOpacity?: number;
  /** Pass #4 Craft: 3D AABB exclusion zone so dust never drifts across character faces */
  dustExcludeBox?: { min: [number, number, number]; max: [number, number, number] };
}

const SHAFT_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const SHAFT_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;

void main() {
  float edgeFade = pow(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 1.45);
  float topFade = smoothstep(1.0, 0.72, vUv.y);
  float botFade = smoothstep(0.0, 0.32, vUv.y);
  float alpha = edgeFade * topFade * botFade * uOpacity;
  gl_FragColor = vec4(uColor, alpha);
}
`;

/**
 * Lightweight additive Volumetric Light Shafts (zero raymarching, Intel UHD friendly)
 * + deterministic floating dust motes InstancedMesh.
 * Replicates v2_prison_01_hook_light_shafts_violet_shadow.jpg & v4_storm_10_giant_wave_light_shafts.jpg.
 */
export const VolumetricLightShafts3D: React.FC<VolumetricLightShafts3DProps> = ({
  shafts,
  frame = 0,
  fps = 30,
  dustCount = 48,
  dustColor = "#fff3c4",
  dustCenter = [0, 1.8, 0],
  dustSpread = [4.5, 3.2, 4.5],
  dustSize = 0.0085,
  dustOpacity = 0.46,
  dustExcludeBox,
}) => {
  const dustRef = useRef<THREE.InstancedMesh>(null);
  const sec = frame / Math.max(1, fps);

  const shaftMaterials = useMemo(
    () =>
      shafts.map(
        (s) =>
          new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            fog: false,
            uniforms: {
              uColor: { value: new THREE.Color(s.color ?? "#ffecc4") },
              uOpacity: { value: s.opacity ?? 0.22 },
            },
            vertexShader: SHAFT_VERT,
            fragmentShader: SHAFT_FRAG,
          }),
      ),
    [shafts],
  );

  useEffect(() => {
    return () => {
      shaftMaterials.forEach((m) => m.dispose());
    };
  }, [shaftMaterials]);

  const seeds = useMemo(() => {
    const arr: Array<{ x: number; y: number; z: number; s: number; p: number; spd: number }> = [];
    for (let i = 0; i < dustCount; i++) {
      const h1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      const h2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
      const h3 = Math.sin(i * 419.2 + 97.1) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const r2 = h2 - Math.floor(h2);
      const r3 = h3 - Math.floor(h3);
      arr.push({
        x: (r1 - 0.5) * dustSpread[0],
        y: (r2 - 0.5) * dustSpread[1],
        z: (r3 - 0.5) * dustSpread[2],
        s: dustSize * (0.65 + r1 * 0.75),
        p: r2 * Math.PI * 2,
        spd: 0.3 + r3 * 0.45,
      });
    }
    return arr;
  }, [dustCount, dustSize, dustSpread]);

  useLayoutEffect(() => {
    const mesh = dustRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < seeds.length; i++) {
      const d = seeds[i];
      const wx = dustCenter[0] + d.x + Math.sin(sec * d.spd + d.p) * 0.16;
      const wy = dustCenter[1] + d.y + Math.cos(sec * (d.spd * 0.7) + d.p) * 0.12;
      const wz = dustCenter[2] + d.z;
      const inExclude =
        dustExcludeBox !== undefined &&
        wx >= dustExcludeBox.min[0] &&
        wx <= dustExcludeBox.max[0] &&
        wy >= dustExcludeBox.min[1] &&
        wy <= dustExcludeBox.max[1] &&
        wz >= dustExcludeBox.min[2] &&
        wz <= dustExcludeBox.max[2];
      const pulse = 0.72 + 0.28 * Math.sin(sec * 2.4 + d.p);
      dummy.position.set(wx, wy, wz);
      dummy.scale.setScalar(inExclude ? 0.0001 : d.s * pulse);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [dustCenter, dustExcludeBox, sec, seeds]);

  return (
    <group>
      {shafts.map((s, idx) => (
        <mesh
          key={idx}
          position={s.position}
          rotation={s.rotation ?? [0, 0, -0.38]}
          material={shaftMaterials[idx]}
          renderOrder={4}
        >
          <cylinderGeometry
            args={[s.topRadius ?? 0.55, s.bottomRadius ?? 1.75, s.length ?? 6.5, 16, 1, true]}
          />
        </mesh>
      ))}
      {dustCount > 0 && (
        <instancedMesh ref={dustRef} args={[undefined, undefined, dustCount]} frustumCulled={false}>
          <sphereGeometry args={[1, 6, 6]} />
          <meshBasicMaterial
            color={dustColor}
            transparent
            opacity={dustOpacity}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            fog={false}
          />
        </instancedMesh>
      )}
    </group>
  );
};

export interface StylizedWaterOilHalo3DProps {
  frame: number;
  fps?: number;
  position?: [number, number, number];
  size?: [number, number];
  oilCenter?: [number, number];
  oilRadius?: number;
  waveAmplitude?: number;
  /** Optional cross-dissolve opacity (0..1, default 1.0) */
  opacity?: number;
}

/**
 * Lightweight stylized storm ocean with radial Gaussian golden oil-damping halo.
 * Replicates v4_storm_09_stylized_waves_oil_halo.jpg (~20 GLSL ops, deterministic from frame/fps).
 */
export const StylizedWaterOilHalo3D: React.FC<StylizedWaterOilHalo3DProps> = ({
  frame,
  fps = 30,
  position = [0, 0, 0],
  size = [60, 60],
  oilCenter = [0, 0],
  oilRadius = 4.2,
  waveAmplitude = 0.55,
  opacity = 1.0,
}) => {
  const sec = frame / Math.max(1, fps);

  const mat = useMemo(() => {
    return new THREE.ShaderMaterial({
      transparent: opacity < 0.99,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: opacity },
        uOilCenter: { value: new THREE.Vector2(oilCenter[0], oilCenter[1]) },
        uOilRadius: { value: oilRadius },
        uWaveAmp: { value: waveAmplitude },
        uTroughColor: { value: new THREE.Color("#2e0e4b") },
        uMidColor: { value: new THREE.Color("#26349a") },
        uCrestColor: { value: new THREE.Color("#5c9eff") },
        uOilColor: { value: new THREE.Color("#f5c56b") },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec2 uOilCenter;
        uniform float uOilRadius;
        uniform float uWaveAmp;
        varying vec2 vWorldXZ;
        varying float vWaveH;
        varying float vDampMask;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float distOil = length(wp.xz - uOilCenter);
          float damp = smoothstep(uOilRadius * 0.65, uOilRadius * 1.45, distOil);
          float w1 = sin(wp.x * 0.55 + uTime * 2.2) * cos(wp.z * 0.42 - uTime * 1.7);
          float w2 = sin((wp.x * 0.8 - wp.z * 0.65) + uTime * 3.1) * 0.45;
          float h = (w1 + w2) * uWaveAmp * damp;
          wp.y += h;
          vWorldXZ = wp.xz;
          vWaveH = h;
          vDampMask = damp;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uTroughColor;
        uniform vec3 uMidColor;
        uniform vec3 uCrestColor;
        uniform vec3 uOilColor;
        varying vec2 vWorldXZ;
        varying float vWaveH;
        varying float vDampMask;

        float waveNoise(vec2 p) {
          return sin(p.x * 1.7 + sin(p.y * 1.3)) * 0.5 + 0.5;
        }

        void main() {
          float hNorm = clamp(vWaveH * 1.15 + 0.5, 0.0, 1.0);
          vec3 waterCol = mix(uTroughColor, uMidColor, smoothstep(0.12, 0.52, hNorm));
          waterCol = mix(waterCol, uCrestColor, smoothstep(0.52, 0.90, hNorm));

          // Stylized crisp flowing caustic foam streaks outside oil halo (v4_storm_09 craft!)
          float c1 = waveNoise(vWorldXZ * 1.25 + vec2(uTime * 0.6, -uTime * 0.45));
          float c2 = waveNoise(vWorldXZ * 2.1 - vec2(uTime * 0.4, uTime * 0.55));
          float caustic = smoothstep(0.62, 0.86, c1 * c2 * (0.65 + hNorm * 0.85)) * vDampMask;
          waterCol = mix(waterCol, vec3(0.86, 0.95, 1.0), caustic * 0.85);
          // Crisp foam ridge highlight on tall rolling wave peaks
          float ridge = smoothstep(0.74, 0.94, hNorm) * vDampMask;
          waterCol = mix(waterCol, vec3(0.72, 0.88, 1.0), ridge * 0.45);

          // Glowing golden-amber damped oil halo flattening sea around ship hull!
          float oilCore = pow(clamp(1.0 - vDampMask, 0.0, 1.0), 0.78);
          float oilShimmer = 0.92 + 0.14 * sin(length(vWorldXZ) * 2.6 - uTime * 2.0);
          waterCol = mix(waterCol, uOilColor * oilShimmer * 1.15, oilCore * 0.84);

          gl_FragColor = vec4(waterCol, uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }, [oilCenter, oilRadius, opacity, waveAmplitude]);

  useLayoutEffect(() => {
    mat.uniforms.uTime.value = sec;
    mat.uniforms.uOpacity.value = opacity;
  }, [mat, opacity, sec]);

  useEffect(() => {
    return () => {
      mat.dispose();
    };
  }, [mat]);

  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} material={mat} receiveShadow>
      <planeGeometry args={[size[0], size[1], 72, 72]} />
    </mesh>
  );
};
