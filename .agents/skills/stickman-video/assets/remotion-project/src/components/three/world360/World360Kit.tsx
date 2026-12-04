import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { getDesertSandTexture } from "../ProceduralTextures";
import {
  getCaliperTexture,
  getCalendarTexture,
  getCanyonStrataTextures,
  getPebbleBallastTextures,
  getSky360Texture,
  getSoftPuffTexture,
  getWoodSleeperTexture,
} from "./ProceduralWorldTextures";

function hash1d(n: number): number {
  const s = Math.sin(n * 91.3458) * 47453.5453;
  return s - Math.floor(s);
}

/**
 * Full 360-degree equirectangular sky dome + glowing sun disc (exempt from fog).
 */
export const SkyDome360: React.FC<{ sunPos?: [number, number, number]; radius?: number }> = ({
  sunPos = [18, 22, -48],
  radius = 260,
}) => {
  const skyTex = useMemo(() => getSky360Texture(), []);
  return (
    <group>
      <mesh position={[0, 4, 0]} scale={[-1, 1, 1]}>
        <sphereGeometry args={[radius, 48, 28]} />
        <meshBasicMaterial
          map={skyTex ?? undefined}
          color={skyTex ? "#ffffff" : "#3b82f6"}
          side={THREE.BackSide}
          fog={false}
        />
      </mesh>
      <group position={sunPos}>
        <mesh>
          <sphereGeometry args={[2.8, 20, 20]} />
          <meshBasicMaterial color="#fef9c3" fog={false} />
        </mesh>
        <mesh scale={1.7}>
          <sphereGeometry args={[2.8, 16, 16]} />
          <meshBasicMaterial color="#fde68a" transparent opacity={0.22} fog={false} />
        </mesh>
      </group>
    </group>
  );
};

/**
 * Displaced rocky canyon cliff geometry (eliminates flat box walls).
 */
function buildDisplacedCliffGeometry(
  length: number,
  height: number,
  segX = 36,
  segY = 14,
  seed = 1,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(length, height, segX, segY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const shelf = Math.sin(y * 0.72 + seed) * 0.65 + Math.cos(x * 0.18 + seed) * 1.15;
    const crag = (hash1d(Math.round(x * 2 + y * 5 + seed * 17)) - 0.5) * 0.9;
    pos.setZ(i, shelf + crag);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Full 360-degree Red Mesa Canyon World: surrounding displaced cliffs, desert sand floor,
 * distant mesa buttes around the entire 360-degree horizon, cacti, and desert boulders.
 */
export const CanyonTerrain360: React.FC<{ canyonHalfWidth?: number }> = ({
  canyonHalfWidth = 10.5,
}) => {
  const { map: strataMap, bumpMap: strataBump } = useMemo(() => getCanyonStrataTextures(), []);
  const sandTex = useMemo(() => getDesertSandTexture(), []);
  const leftCliffGeo = useMemo(() => buildDisplacedCliffGeometry(130, 22, 42, 16, 3), []);
  const rightCliffGeo = useMemo(() => buildDisplacedCliffGeometry(130, 22, 42, 16, 11), []);

  const mesas = useMemo(() => {
    const list: Array<{ x: number; z: number; rTop: number; rBot: number; h: number }> = [];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const dist = 68 + hash1d(i * 7) * 26;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      // Leave north/south railroad & arch-bridge corridor open to sky horizon
      if (Math.abs(x) < 24) continue;
      list.push({
        x,
        z,
        rTop: 4.5 + hash1d(i * 11) * 5.5,
        rBot: 8.5 + hash1d(i * 13) * 7.5,
        h: 7 + hash1d(i * 17) * 9,
      });
    }
    return list;
  }, []);

  const cacti = useMemo(() => {
    const out: Array<{ x: number; z: number; s: number; rot: number }> = [];
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (3.2 + hash1d(i * 5 + 1) * 5.2);
      const z = -42 + i * 3.1 + (hash1d(i * 9) - 0.5) * 1.8;
      // Keep cacti out of the bridge gorge drop-off zone (z: 27..52)
      if (z > 26 && z < 54) continue;
      out.push({ x, z, s: 0.78 + hash1d(i * 3) * 0.52, rot: hash1d(i * 19) * Math.PI });
    }
    return out;
  }, []);

  const boulders = useMemo(() => {
    const out: Array<{ x: number; z: number; sx: number; sy: number; sz: number; rot: number }> = [];
    for (let i = 0; i < 20; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (2.6 + hash1d(i * 13 + 2) * 6.5);
      const z = -34 + i * 3.4;
      if (z > 26 && z < 54) continue;
      out.push({
        x,
        z,
        sx: 0.35 + hash1d(i * 7 + 3) * 0.65,
        sy: 0.22 + hash1d(i * 11 + 5) * 0.38,
        sz: 0.32 + hash1d(i * 17 + 7) * 0.55,
        rot: hash1d(i * 23) * Math.PI,
      });
    }
    return out;
  }, []);

  return (
    <group>
      {/* Textured Desert Floor North & South of Canyon Chasm (under arch_bridge at z=28..50) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -52]} receiveShadow>
        <planeGeometry args={[240, 160]} />
        <meshStandardMaterial map={sandTex ?? undefined} color="#e59a62" roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 95]} receiveShadow>
        <planeGeometry args={[240, 90]} />
        <meshStandardMaterial map={sandTex ?? undefined} color="#e59a62" roughness={0.9} />
      </mesh>

      {/* Deep Canyon Gorge Walls & River Water under the Arch Bridge (z: 28..50) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -11.5, 39]} receiveShadow>
        <planeGeometry args={[240, 42]} />
        <meshStandardMaterial color="#0284c7" roughness={0.28} metalness={0.18} />
      </mesh>
      <mesh position={[0, -5.8, 28]} receiveShadow>
        <boxGeometry args={[220, 11.6, 0.8]} />
        <meshStandardMaterial
          map={strataMap ?? undefined}
          bumpMap={strataBump ?? undefined}
          bumpScale={0.25}
          color="#d97706"
          roughness={0.9}
        />
      </mesh>
      <mesh position={[0, -5.8, 50]} receiveShadow>
        <boxGeometry args={[220, 11.6, 0.8]} />
        <meshStandardMaterial
          map={strataMap ?? undefined}
          bumpMap={strataBump ?? undefined}
          bumpScale={0.25}
          color="#b45309"
          roughness={0.9}
        />
      </mesh>

      {/* Left & Right Sculpted Displaced Mesa Canyon Walls */}
      <mesh
        geometry={leftCliffGeo}
        position={[-canyonHalfWidth, 9.8, -5]}
        rotation={[0, Math.PI / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          map={strataMap ?? undefined}
          bumpMap={strataBump ?? undefined}
          bumpScale={0.28}
          color={strataMap ? "#ffffff" : "#c2410c"}
          roughness={0.86}
        />
      </mesh>
      <mesh
        geometry={rightCliffGeo}
        position={[canyonHalfWidth, 9.8, -5]}
        rotation={[0, -Math.PI / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          map={strataMap ?? undefined}
          bumpMap={strataBump ?? undefined}
          bumpScale={0.28}
          color={strataMap ? "#ffffff" : "#c2410c"}
          roughness={0.86}
        />
      </mesh>

      {/* 360-Degree Distant Mesa Silhouettes around the entire horizon */}
      {mesas.map((m, idx) => (
        <mesh key={idx} position={[m.x, m.h * 0.45, m.z]} receiveShadow>
          <cylinderGeometry args={[m.rTop, m.rBot, m.h, 8]} />
          <meshStandardMaterial
            map={strataMap ?? undefined}
            color="#d97706"
            roughness={0.92}
          />
        </mesh>
      ))}

      {/* Prickly-Pear Flat-Paddle Cacti with Red Prickly Fruits */}
      {cacti.map((c, idx) => (
        <group key={idx} position={[c.x, 0, c.z]} rotation={[0, c.rot, 0]} scale={c.s}>
          {/* Lower trunk paddle */}
          <mesh position={[0, 0.24, 0]} scale={[1.1, 1.35, 0.34]} castShadow>
            <sphereGeometry args={[0.24, 10, 10]} />
            <meshStandardMaterial color="#1f6f5c" roughness={0.82} />
          </mesh>
          {/* Upper left paddle */}
          <mesh
            position={[-0.22, 0.64, 0.02]}
            rotation={[0, 0.15, 0.38]}
            scale={[0.92, 1.22, 0.3]}
            castShadow
          >
            <sphereGeometry args={[0.21, 10, 10]} />
            <meshStandardMaterial color="#2a8c72" roughness={0.8} />
          </mesh>
          {/* Upper right paddle */}
          <mesh
            position={[0.22, 0.58, -0.02]}
            rotation={[0, -0.15, -0.42]}
            scale={[0.88, 1.15, 0.3]}
            castShadow
          >
            <sphereGeometry args={[0.2, 10, 10]} />
            <meshStandardMaterial color="#257c66" roughness={0.82} />
          </mesh>
          {/* Top ear paddle + red blossoms */}
          <mesh position={[0.04, 0.78, 0]} scale={[0.78, 1.0, 0.28]} castShadow>
            <sphereGeometry args={[0.17, 10, 10]} />
            <meshStandardMaterial color="#2f9e81" roughness={0.78} />
          </mesh>
          <mesh position={[-0.25, 0.9, 0.02]}>
            <sphereGeometry args={[0.045, 8, 8]} />
            <meshStandardMaterial color="#ef4444" roughness={0.55} />
          </mesh>
          <mesh position={[0.05, 0.96, 0]}>
            <sphereGeometry args={[0.045, 8, 8]} />
            <meshStandardMaterial color="#ef4444" roughness={0.55} />
          </mesh>
        </group>
      ))}

      {/* Scattered Desert Rocks */}
      {boulders.map((b, idx) => (
        <mesh
          key={`b-${idx}`}
          position={[b.x, b.sy * 0.4, b.z]}
          rotation={[0.1, b.rot, 0.08]}
          scale={[b.sx, b.sy, b.sz]}
          castShadow
          receiveShadow
        >
          <dodecahedronGeometry args={[0.6, 0]} />
          <meshStandardMaterial color="#b45309" roughness={0.92} />
        </mesh>
      ))}
    </group>
  );
};

function createIBeamProfile(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.065, 0);
  s.lineTo(0.065, 0);
  s.lineTo(0.065, 0.025);
  s.lineTo(0.022, 0.032);
  s.lineTo(0.022, 0.11);
  s.lineTo(0.052, 0.12);
  s.lineTo(0.052, 0.15);
  s.lineTo(-0.052, 0.15);
  s.lineTo(-0.052, 0.12);
  s.lineTo(-0.022, 0.11);
  s.lineTo(-0.022, 0.032);
  s.lineTo(-0.065, 0.025);
  s.closePath();
  return s;
}

function createBallastTrapezoidProfile(topHalfW: number, botHalfW: number, height: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-botHalfW, 0);
  s.lineTo(botHalfW, 0);
  s.lineTo(topHalfW, height);
  s.lineTo(-topHalfW, height);
  s.closePath();
  return s;
}

/**
 * Detailed railroad track with sloped cobblestone pebble ballast bed, timber sleepers with tie plates,
 * real ExtrudeGeometry I-beam steel rails, thermal glow gradient, optional expansion gap, and dynamic S-curve buckling.
 */
export const RailTrack3D: React.FC<{
  startZ?: number;
  endZ?: number;
  gapZ?: number | null;
  gapWidth?: number;
  heatRatio?: number;
  buckleAmount?: number;
  showBridgeDeck?: boolean;
}> = ({
  startZ = -44,
  endZ = 34,
  gapZ = 1.4,
  gapWidth = 0.08,
  heatRatio = 0,
  buckleAmount = 0,
  showBridgeDeck = false,
}) => {
  const { map: ballastMap, bumpMap: ballastBump } = useMemo(() => getPebbleBallastTextures(), []);
  const sleeperTex = useMemo(() => getWoodSleeperTexture(), []);

  const totalLen = endZ - startZ;
  const centerZ = (startZ + endZ) * 0.5;
  const sleeperCount = Math.floor(totalLen / 0.85);

  const railColor = useMemo(() => {
    const c = new THREE.Color("#94a3b8");
    if (heatRatio > 0) {
      if (heatRatio < 0.45) {
        c.lerpColors(new THREE.Color("#6366f1"), new THREE.Color("#ec4899"), heatRatio / 0.45);
      } else {
        c.lerpColors(
          new THREE.Color("#ec4899"),
          new THREE.Color("#fde047"),
          (heatRatio - 0.45) / 0.55,
        );
      }
    }
    return c;
  }, [heatRatio]);

  const railEmissive = heatRatio > 0.05 ? railColor : new THREE.Color("#000000");

  // Build extruded trapezoid ballast bed + real extruded I-beam steel rails (or dynamic S-curved tubes when buckled)
  const ballastGeo = useMemo(() => {
    if (showBridgeDeck) return null;
    const shape = createBallastTrapezoidProfile(1.45, 2.05, 0.09);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: totalLen, bevelEnabled: false, steps: 1 });
    geo.translate(0, -0.01, -totalLen * 0.5);
    return geo;
  }, [showBridgeDeck, totalLen]);

  const railGeometries = useMemo(() => {
    const shape = createIBeamProfile();
    if (buckleAmount > 0.01) {
      const curveL = new THREE.CatmullRomCurve3(
        Array.from({ length: 18 }, (_, idx) => {
          const z = startZ + (idx / 17) * totalLen;
          const wave = Math.sin(z * 0.34) * 1.15 * buckleAmount * Math.exp(-Math.pow((z + 2) / 14, 2));
          return new THREE.Vector3(-0.68 + wave, 0.21, z);
        }),
      );
      const curveR = new THREE.CatmullRomCurve3(
        Array.from({ length: 18 }, (_, idx) => {
          const z = startZ + (idx / 17) * totalLen;
          const wave = Math.sin(z * 0.34) * 1.15 * buckleAmount * Math.exp(-Math.pow((z + 2) / 14, 2));
          return new THREE.Vector3(0.68 + wave, 0.21, z);
        }),
      );
      return {
        isBuckled: true as const,
        leftGeo: new THREE.TubeGeometry(curveL, 48, 0.068, 8, false),
        rightGeo: new THREE.TubeGeometry(curveR, 48, 0.068, 8, false),
      };
    }

    const segs: Array<{ len: number; cz: number; geo: THREE.ExtrudeGeometry }> = [];
    const rawSegs: Array<{ len: number; cz: number }> = [];
    if (gapZ !== null && gapWidth > 0.002) {
      const half = gapWidth * 0.5;
      const lenA = Math.max(0.2, gapZ - half - startZ);
      const lenB = Math.max(0.2, endZ - (gapZ + half));
      rawSegs.push({ len: lenA, cz: startZ + lenA * 0.5 });
      rawSegs.push({ len: lenB, cz: gapZ + half + lenB * 0.5 });
    } else {
      rawSegs.push({ len: totalLen, cz: centerZ });
    }
    for (const s of rawSegs) {
      const geo = new THREE.ExtrudeGeometry(shape, { depth: s.len, bevelEnabled: false, steps: 1 });
      geo.translate(0, 0, -s.len * 0.5);
      segs.push({ len: s.len, cz: s.cz, geo });
    }
    return { isBuckled: false as const, segs };
  }, [buckleAmount, centerZ, endZ, gapWidth, gapZ, startZ, totalLen]);

  useEffect(() => {
    return () => {
      ballastGeo?.dispose();
      if (railGeometries.isBuckled) {
        railGeometries.leftGeo.dispose();
        railGeometries.rightGeo.dispose();
      } else {
        for (const s of railGeometries.segs) s.geo.dispose();
      }
    };
  }, [ballastGeo, railGeometries]);

  return (
    <group>
      {/* Sloped Trapezoid Pebble Ballast Roadbed or Wooden Bridge Deck */}
      {showBridgeDeck || !ballastGeo ? (
        <mesh position={[0, 0.03, centerZ]} receiveShadow>
          <boxGeometry args={[4.4, 0.08, totalLen]} />
          <meshStandardMaterial map={sleeperTex ?? undefined} color="#ffffff" roughness={0.86} />
        </mesh>
      ) : (
        <mesh geometry={ballastGeo} position={[0, 0, centerZ]} receiveShadow>
          <meshStandardMaterial
            map={ballastMap ?? undefined}
            bumpMap={ballastBump ?? undefined}
            bumpScale={0.18}
            color="#ffffff"
            roughness={0.88}
          />
        </mesh>
      )}

      {/* Wooden Sleepers + Steel Tie Plates */}
      {Array.from({ length: sleeperCount }, (_, i) => {
        const z = startZ + i * 0.85;
        const wave =
          buckleAmount > 0.01
            ? Math.sin(z * 0.34) * 1.15 * buckleAmount * Math.exp(-Math.pow((z + 2) / 14, 2))
            : 0;
        const yaw =
          buckleAmount > 0.01 ? Math.cos(z * 0.34) * 0.35 * buckleAmount : 0;
        return (
          <group key={i} position={[wave, 0.1, z]} rotation={[0, yaw, 0]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[2.18, 0.085, 0.25]} />
              <meshStandardMaterial map={sleeperTex ?? undefined} color="#ffffff" roughness={0.78} />
            </mesh>
            <mesh position={[-0.68, 0.045, 0]} receiveShadow>
              <boxGeometry args={[0.2, 0.015, 0.26]} />
              <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.4} />
            </mesh>
            <mesh position={[0.68, 0.045, 0]} receiveShadow>
              <boxGeometry args={[0.2, 0.015, 0.26]} />
              <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.4} />
            </mesh>
          </group>
        );
      })}

      {/* Steel Flanged I-Beam Rails */}
      {railGeometries.isBuckled ? (
        <>
          <mesh geometry={railGeometries.leftGeo} castShadow receiveShadow>
            <meshStandardMaterial
              color={railColor}
              emissive={railEmissive}
              emissiveIntensity={heatRatio * 1.6}
              metalness={0.78}
              roughness={0.24}
            />
          </mesh>
          <mesh geometry={railGeometries.rightGeo} castShadow receiveShadow>
            <meshStandardMaterial
              color={railColor}
              emissive={railEmissive}
              emissiveIntensity={heatRatio * 1.6}
              metalness={0.78}
              roughness={0.24}
            />
          </mesh>
        </>
      ) : (
        [-0.68, 0.68].map((rx) =>
          railGeometries.segs.map((seg, sIdx) => (
            <mesh
              key={`${rx}-${sIdx}`}
              geometry={seg.geo}
              position={[rx, 0.145, seg.cz]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial
                color={railColor}
                emissive={railEmissive}
                emissiveIntensity={heatRatio * 1.5}
                metalness={0.82}
                roughness={0.22}
              />
            </mesh>
          )),
        )
      )}
    </group>
  );
};

/**
 * Telegraph poles with crossbars, ceramic insulators, and sagging catenary wires.
 */
export const TelegraphLine3D: React.FC<{ x?: number; zList?: number[] }> = ({
  x = 3.5,
  zList = [-28, -16, -4, 8, 20],
}) => {
  const wireGeos = useMemo(() => {
    const out: THREE.TubeGeometry[] = [];
    for (let i = 0; i < zList.length - 1; i++) {
      const z0 = zList[i];
      const z1 = zList[i + 1];
      const zm = (z0 + z1) * 0.5;
      for (const ox of [-0.45, 0.45]) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(x + ox, 4.15, z0),
          new THREE.Vector3(x + ox, 3.62, zm),
          new THREE.Vector3(x + ox, 4.15, z1),
        ]);
        out.push(new THREE.TubeGeometry(curve, 12, 0.014, 5, false));
      }
    }
    return out;
  }, [x, zList]);

  return (
    <group>
      {zList.map((pz, idx) => (
        <group key={idx} position={[x, 0, pz]}>
          <mesh position={[0, 2.15, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.1, 4.3, 8]} />
            <meshStandardMaterial color="#5c3a21" roughness={0.84} />
          </mesh>
          <mesh position={[0, 4.05, 0]} castShadow>
            <boxGeometry args={[1.15, 0.09, 0.09]} />
            <meshStandardMaterial color="#5c3a21" roughness={0.84} />
          </mesh>
          {[-0.45, 0.45].map((ix, ii) => (
            <mesh key={ii} position={[ix, 4.15, 0]}>
              <cylinderGeometry args={[0.032, 0.04, 0.09, 8]} />
              <meshStandardMaterial color="#38bdf8" roughness={0.25} />
            </mesh>
          ))}
        </group>
      ))}
      {wireGeos.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshBasicMaterial color="#1f2937" />
        </mesh>
      ))}
    </group>
  );
};

/**
 * Soft billboarded radial smoke/fireball emitter (replaces hard polygonal spheres with wispy clouds).
 */
export const SoftSmokePlume3D: React.FC<{
  position: [number, number, number];
  frame: number;
  fps: number;
  variant?: "black_smoke" | "fireball";
  scale?: number;
  wind?: [number, number, number];
  startSec?: number;
}> = ({
  position,
  frame,
  fps,
  variant = "black_smoke",
  scale = 1,
  wind = [0.6, 2.2, -1.2],
  startSec = 0,
}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const { camera } = useThree();
  const puffTex = useMemo(() => getSoftPuffTexture(), []);
  const count = variant === "fireball" ? 44 : 26;
  const sec = frame / Math.max(1, fps);
  const localSec = sec - startSec;

  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        phase: i / count + hash1d(i * 13) * 0.08,
        ox: (hash1d(i * 17) - 0.5) * 2,
        oy: hash1d(i * 19),
        oz: (hash1d(i * 23) - 0.5) * 2,
        size: 0.75 + hash1d(i * 29) * 0.75,
      })),
    [count],
  );

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      if (localSec < 0) {
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const s = seeds[i];
      if (variant === "fireball") {
        const p = Math.min(1, localSec / 1.5);
        const rad = (0.3 + Math.pow(p, 0.7) * 4.2) * scale;
        dummy.position.set(
          s.ox * rad * 0.85,
          Math.max(0.2, s.oy * rad * 1.15),
          s.oz * rad * 0.85,
        );
        dummy.scale.setScalar(Math.max(0.01, Math.sin(p * Math.PI) * 2.1 * scale * s.size));
        col.set(p < 0.35 ? "#fef08a" : p < 0.7 ? "#f97316" : "#475569");
      } else {
        const p = (localSec * 0.62 + s.phase) % 1;
        dummy.position.set(
          s.ox * (0.14 + p * 0.7) * scale + wind[0] * p * scale,
          p * wind[1] * scale,
          s.oz * (0.14 + p * 0.7) * scale + wind[2] * p * scale,
        );
        const sz = (0.35 + Math.sin(p * Math.PI) * 1.15) * scale * s.size;
        dummy.scale.setScalar(Math.max(0.01, sz));
        const shade = 0.08 + p * 0.14;
        col.setRGB(shade, shade, shade * 1.05);
      }
      dummy.quaternion.copy(camera.quaternion);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [camera.quaternion, count, localSec, scale, seeds, variant, wind]);

  return (
    <group position={position}>
      <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={puffTex ?? undefined}
          transparent
          opacity={variant === "fireball" ? 0.92 : 0.72}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
    </group>
  );
};

/**
 * Diegetic 3D field workstation: green tool chest + calendar + thermometer + vernier caliper.
 */
export const FieldWorkstation3D: React.FC<{
  position: [number, number, number];
  month?: "MAY" | "JULY";
  caliperGap?: number;
}> = ({ position, month = "MAY", caliperGap = 0.14 }) => {
  const calTex = useMemo(() => getCalendarTexture(month, "1880"), [month]);
  const caliperTex = useMemo(() => getCaliperTexture(), []);

  return (
    <group position={position}>
      {/* Green tool chest */}
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.05, 0.48, 0.55]} />
        <meshStandardMaterial color="#15803d" roughness={0.65} />
      </mesh>
      <mesh position={[0, 0.74, -0.24]} castShadow>
        <boxGeometry args={[1.05, 0.52, 0.08]} />
        <meshStandardMaterial color="#166534" roughness={0.65} />
      </mesh>
      {/* 1880 Flip Calendar inside lid */}
      <mesh position={[0.24, 0.74, -0.18]}>
        <planeGeometry args={[0.38, 0.46]} />
        <meshBasicMaterial map={calTex ?? undefined} />
      </mesh>
      {/* Sliding Steel Caliper */}
      <group position={[0, 0.54, 0.34]}>
        <mesh>
          <boxGeometry args={[0.72, 0.12, 0.025]} />
          <meshStandardMaterial map={caliperTex ?? undefined} metalness={0.45} roughness={0.35} />
        </mesh>
        <mesh position={[-caliperGap * 0.5 - 0.04, -0.06, 0]}>
          <boxGeometry args={[0.07, 0.22, 0.03]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.55} roughness={0.3} />
        </mesh>
        <mesh position={[caliperGap * 0.5 + 0.04, -0.06, 0]}>
          <boxGeometry args={[0.07, 0.22, 0.03]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.55} roughness={0.3} />
        </mesh>
      </group>
    </group>
  );
};
