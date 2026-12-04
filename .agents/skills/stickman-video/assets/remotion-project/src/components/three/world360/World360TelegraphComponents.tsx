import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { getSignboardTexture, getSoftPuffTexture, getWoodSleeperTexture } from "./ProceduralWorldTextures";

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hash1d(n: number): number {
  const s = Math.sin(n * 91.3458) * 47453.5453;
  return s - Math.floor(s);
}

/**
 * Open heavy steel round bank vault door + scattered U.S. gold bars & bags outside PACIFIC BANK.
 */
export const BankVaultProp3D: React.FC<{
  position: [number, number, number];
  doorOpenProgress?: number;
}> = ({ position, doorOpenProgress = 1 }) => {
  const swingAngle = -1.75 * Math.max(0, Math.min(1, doorOpenProgress));

  return (
    <group position={position} rotation={[0, Math.PI * 0.5, 0]}>
      {/* Steel Vault Safe Frame sitting beside Bank porch */}
      <mesh position={[0, 1.05, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.65, 2.1, 1.15]} />
        <meshStandardMaterial color="#1e293b" metalness={0.82} roughness={0.34} />
      </mesh>
      {/* Inner dark cavity */}
      <mesh position={[0, 1.05, 0.52]}>
        <boxGeometry args={[1.22, 1.66, 0.14]} />
        <meshStandardMaterial color="#090d16" roughness={0.9} />
      </mesh>
      {/* Remaining Gold Ingot Stacks inside lower vault */}
      {[-0.28, 0.16].map((gx, i) => (
        <mesh key={i} position={[gx, 0.42, 0.36]} castShadow>
          <boxGeometry args={[0.32, 0.14, 0.42]} />
          <meshStandardMaterial color="#facc15" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
      {/* Swung-Open Round Steel Vault Door with Spoked Locking Wheel */}
      <group position={[-0.64, 1.05, 0.58]} rotation={[0, swingAngle, 0]}>
        <mesh position={[0.62, 0, 0]} castShadow>
          <boxGeometry args={[1.26, 1.66, 0.14]} />
          <meshStandardMaterial color="#475569" metalness={0.86} roughness={0.28} />
        </mesh>
        <mesh position={[0.62, 0, 0.09]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.42, 0.42, 0.08, 18]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.22} />
        </mesh>
        {/* Brass Locking Spokes */}
        {[0, Math.PI / 3, (Math.PI * 2) / 3].map((rot, idx) => (
          <mesh key={idx} position={[0.62, 0, 0.14]} rotation={[0, 0, rot]}>
            <boxGeometry args={[0.64, 0.06, 0.04]} />
            <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.25} />
          </mesh>
        ))}
      </group>
      {/* Dropped Gold Coin Cluster & Toppled Crate on Boardwalk */}
      <mesh position={[1.05, 0.22, 0.85]} rotation={[0, 0.35, 0]} castShadow>
        <boxGeometry args={[0.56, 0.42, 0.46]} />
        <meshStandardMaterial color="#92400e" roughness={0.82} />
      </mesh>
      <mesh position={[0.55, 0.05, 1.05]}>
        <cylinderGeometry args={[0.24, 0.26, 0.08, 12]} />
        <meshStandardMaterial color="#facc15" metalness={0.9} roughness={0.2} emissive="#ca8a04" emissiveIntensity={0.25} />
      </mesh>
    </group>
  );
};

/**
 * Animated 1880 Morse Brass Telegraph Key Desk with Twin Coils, Electric Spark & Ticker Paper Tape.
 */
export const TelegraphDesk3D: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  frame: number;
  fps: number;
  transmitting?: boolean;
  tapeMessage?: string;
}> = ({
  position,
  rotationY = 0,
  frame,
  fps,
  transmitting = true,
  tapeMessage = "STOP EXPRESS BANDIT!",
}) => {
  const woodTex = useMemo(() => getWoodSleeperTexture(), []);
  const signTex = useMemo(
    () => getSignboardTexture(tapeMessage, ".-.. MORSE DISPATCH .-.", "#fef9c3", "#1e293b"),
    [tapeMessage],
  );
  const sec = frame / Math.max(1, fps);
  const tapOsc = transmitting ? Math.max(0, Math.sin(sec * 26) * Math.cos(sec * 7)) : 0;
  const keyPitch = tapOsc * -0.14;
  const sparkScale = transmitting ? 0.025 + 0.045 * tapOsc : 0.0001;
  const tapePull = transmitting ? Math.min(1, (sec * 0.45) % 1) : 0.7;

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Sturdy Mahogany Telegraph Operator Desk */}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.38, 0.08, 0.72]} />
        <meshStandardMaterial map={woodTex ?? undefined} color="#78350f" roughness={0.68} />
      </mesh>
      {[
        [-0.58, -0.28],
        [0.58, -0.28],
        [-0.58, 0.28],
        [0.58, 0.28],
      ].map(([lx, lz], idx) => (
        <mesh key={idx} position={[lx, 0.39, lz]} castShadow>
          <boxGeometry args={[0.08, 0.78, 0.08]} />
          <meshStandardMaterial color="#451a03" roughness={0.8} />
        </mesh>
      ))}

      {/* Brass Morse Sounder & Twin Copper Coils */}
      <mesh position={[0, 0.85, 0.04]} castShadow>
        <boxGeometry args={[0.54, 0.06, 0.34]} />
        <meshStandardMaterial color="#b45309" roughness={0.45} metalness={0.35} />
      </mesh>
      {[-0.14, -0.02].map((cx, ci) => (
        <mesh key={ci} position={[cx, 0.98, -0.04]} castShadow>
          <cylinderGeometry args={[0.055, 0.055, 0.2, 12]} />
          <meshStandardMaterial color="#d97706" metalness={0.82} roughness={0.22} />
        </mesh>
      ))}

      {/* Animated Brass Tapper Arm + Contact Spark */}
      <group position={[0.14, 0.93, 0.05]} rotation={[keyPitch, 0, 0]}>
        <mesh position={[0, 0, 0.04]} castShadow>
          <boxGeometry args={[0.05, 0.03, 0.32]} />
          <meshStandardMaterial color="#facc15" metalness={0.88} roughness={0.18} />
        </mesh>
        <mesh position={[0, 0.035, 0.17]}>
          <cylinderGeometry args={[0.042, 0.036, 0.04, 12]} />
          <meshStandardMaterial color="#1e1b1c" roughness={0.4} />
        </mesh>
      </group>
      <mesh position={[0.14, 0.92, -0.04]} scale={sparkScale} visible={transmitting}>
        <sphereGeometry args={[1, 10, 10]} />
        <meshBasicMaterial color="#fef08a" transparent opacity={0.85} depthWrite={false} />
      </mesh>

      {/* Scrolling Paper Morse Ticker Reel & Readable Message Strip */}
      <mesh position={[-0.42, 1.02, -0.06]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.16, 0.16, 0.09, 16]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.7} />
      </mesh>
      <mesh position={[0.02, 1.06, -0.2]} rotation={[-0.22, 0, 0]}>
        <boxGeometry args={[0.74, 0.36, 0.025]} />
        <meshBasicMaterial map={signTex ?? undefined} />
      </mesh>
      <mesh position={[-0.22 + tapePull * 0.25, 0.89, 0.18]} rotation={[0, 0.18, 0]}>
        <boxGeometry args={[0.55, 0.015, 0.09]} />
        <meshStandardMaterial color="#fef3c7" roughness={0.6} />
      </mesh>
    </group>
  );
};

/**
 * Glowing electromagnetic pulse packets streaking deterministically along the overhead telegraph wires (Bloom-ready).
 * Evaluates exact catenary segments matching TelegraphLine3D plus final aerial drop to North Outpost mast.
 */
export const TelegraphPulse3D: React.FC<{
  x?: number;
  zList: number[];
  tunnelInteriorWire?: boolean;
  progress: number;
  pulseCount?: number;
  outpostPos?: [number, number, number];
  interiorProgressWindow?: [number, number];
}> = ({
  x = 3.8,
  zList,
  tunnelInteriorWire = true,
  progress,
  pulseCount = 12,
  outpostPos = [-7.18, 5.5, -58.0],
  interiorProgressWindow = [0.54, 0.76],
}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const haloRef = useRef<THREE.InstancedMesh>(null);
  const [outX, outY, outZ] = outpostPos;
  const [winStart, winEnd] = interiorProgressWindow;

  const wireCurve = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    // Build continuous South -> North spline matching TelegraphLine3D poles + aerial drop to North Outpost
    for (let i = 0; i < zList.length; i++) {
      const z0 = zList[i];
      pts.push(new THREE.Vector3(x + 0.45, 4.15, z0));
      if (i < zList.length - 1) {
        const z1 = zList[i + 1];
        pts.push(new THREE.Vector3(x + 0.45, 3.62, (z0 + z1) * 0.5));
      }
    }
    // Final aerial drop across tracks to north_telegraph_outpost mast
    pts.push(new THREE.Vector3((x + 0.45 + outX) * 0.5, Math.max(4.5, outY - 0.65), outZ));
    pts.push(new THREE.Vector3(outX, outY, outZ));
    return new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.35);
  }, [outX, outY, outZ, x, zList]);

  const interiorCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(1.42, 2.55, -15.5),
        new THREE.Vector3(1.42, 2.55, -29.5),
        new THREE.Vector3(1.42, 2.55, -43.5),
      ]),
    [],
  );

  const conduitGeo = useMemo(() => new THREE.TubeGeometry(interiorCurve, 18, 0.018, 5, false), [interiorCurve]);
  const dropGeo = useMemo(() => {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x + 0.45, 4.15, zList[zList.length - 1]),
      new THREE.Vector3((x + 0.45 + outX) * 0.5, Math.max(4.5, outY - 0.65), outZ),
      new THREE.Vector3(outX, outY, outZ),
    ]);
    return new THREE.TubeGeometry(c, 16, 0.016, 5, false);
  }, [outX, outY, outZ, x, zList]);

  useEffect(() => {
    return () => {
      conduitGeo.dispose();
      dropGeo.dispose();
    };
  }, [conduitGeo, dropGeo]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    const halo = haloRef.current;
    if (!mesh || !halo) return;
    const dummy = new THREE.Object3D();
    const totalCount = pulseCount + (tunnelInteriorWire ? 4 : 0);

    for (let i = 0; i < totalCount; i++) {
      if (progress <= 0.001) {
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        halo.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const isInterior = i >= pulseCount;
      if (!isInterior) {
        // Staggered Morse train of glowing electric dots & dashes racing along the main wire
        const trailSpacing = 0.022;
        const u = Math.max(0, Math.min(1, progress - i * trailSpacing));
        if (u <= 0 || u >= 0.998) {
          dummy.scale.setScalar(0.0001);
        } else {
          const p = wireCurve.getPoint(u);
          const tan = wireCurve.getTangent(u);
          dummy.position.copy(p);
          dummy.lookAt(p.clone().add(tan));
          const lenMul = i % 3 === 1 ? 2.4 : 1.0; // Morse dash vs dot!
          dummy.scale.set(0.16, 0.16, 0.65 * lenMul);
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (dummy.scale.x > 0.01) {
          dummy.scale.multiplyScalar(2.1);
        }
        dummy.updateMatrix();
        halo.setMatrixAt(i, dummy.matrix);
      } else {
        // Simultaneous pulse relay along inside of mountain tunnel wall so interior fly-through sees sparks!
        const subIdx = i - pulseCount;
        const winSpan = Math.max(0.05, winEnd - winStart);
        const localU = Math.max(0, Math.min(1, (progress - winStart) / winSpan - subIdx * 0.14));
        if (progress < winStart - 0.02 || localU <= 0 || localU >= 1) {
          dummy.scale.setScalar(0.0001);
        } else {
          const p = interiorCurve.getPoint(localU);
          const tan = interiorCurve.getTangent(localU);
          dummy.position.copy(p);
          dummy.lookAt(p.clone().add(tan));
          dummy.scale.set(0.14, 0.14, 0.55);
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (dummy.scale.x > 0.01) dummy.scale.multiplyScalar(2.0);
        dummy.updateMatrix();
        halo.setMatrixAt(i, dummy.matrix);
      }
    }

    mesh.instanceMatrix.needsUpdate = true;
    halo.instanceMatrix.needsUpdate = true;
  }, [interiorCurve, progress, pulseCount, tunnelInteriorWire, winEnd, winStart, wireCurve]);

  const totalInstances = pulseCount + (tunnelInteriorWire ? 4 : 0);

  return (
    <group>
      <mesh geometry={dropGeo}>
        <meshBasicMaterial color="#1f2937" />
      </mesh>
      {tunnelInteriorWire && (
        <mesh geometry={conduitGeo}>
          <meshBasicMaterial color="#fbbf24" />
        </mesh>
      )}
      <instancedMesh ref={meshRef} args={[undefined, undefined, totalInstances]}>
        <sphereGeometry args={[0.5, 10, 8]} />
        <meshBasicMaterial color="#fef08a" />
      </instancedMesh>
      <instancedMesh ref={haloRef} args={[undefined, undefined, totalInstances]}>
        <sphereGeometry args={[0.5, 8, 8]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.42} depthWrite={false} />
      </instancedMesh>
    </group>
  );
};

/**
 * North Valley emergency catch-siding turnout diverging from X=0 (z=-46.5) to Outpost Barricade at X=-3.4 (z=-65),
 * with animated switch lever & red/white track barricade.
 */
export const NorthCatchSiding3D: React.FC<{ switchProgress?: number; switchZ?: number }> = ({
  switchProgress = 1,
  switchZ = -46.5,
}) => {
  const woodTex = useMemo(() => getWoodSleeperTexture(), []);
  const sleeperRef = useRef<THREE.InstancedMesh>(null);
  const sleeperCoords = useMemo(() => {
    const out: Array<{ x: number; z: number; yaw: number }> = [];
    for (let z = switchZ - 1.0; z >= switchZ - 19.0; z -= 0.9) {
      const t = Math.min(1, Math.max(0, (switchZ - z) / 11.5));
      const sx = -smoothstep(0, 1, t) * 3.4;
      const yaw = t < 1 && t > 0 ? 0.3 : 0;
      out.push({ x: sx, z, yaw });
    }
    return out;
  }, [switchZ]);

  useLayoutEffect(() => {
    const mesh = sleeperRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    sleeperCoords.forEach((sc, i) => {
      dummy.position.set(sc.x, 0.1, sc.z);
      dummy.rotation.set(0, sc.yaw, 0);
      dummy.scale.set(2.2, 0.085, 0.25);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [sleeperCoords]);

  const rails = useMemo(() => {
    const buildCurve = (offsetX: number) =>
      new THREE.CatmullRomCurve3(
        Array.from({ length: 18 }, (_, i) => {
          const z = switchZ - (i / 17) * 19.0;
          const sx = -smoothstep(switchZ, switchZ - 11.5, z) * 3.4;
          return new THREE.Vector3(sx + offsetX, 0.22, z);
        }),
      );
    return {
      left: new THREE.TubeGeometry(buildCurve(-0.68), 32, 0.055, 6, false),
      right: new THREE.TubeGeometry(buildCurve(0.68), 32, 0.055, 6, false),
    };
  }, [switchZ]);

  useEffect(() => {
    return () => {
      rails.left.dispose();
      rails.right.dispose();
    };
  }, [rails]);

  const leverTilt = -0.55 + Math.max(0, Math.min(1, switchProgress)) * 1.1;
  const switched = switchProgress > 0.5;

  return (
    <group>
      {/* Instanced curved siding sleepers */}
      <instancedMesh ref={sleeperRef} args={[undefined, undefined, sleeperCoords.length]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial map={woodTex ?? undefined} color="#ffffff" roughness={0.78} />
      </instancedMesh>
      <mesh geometry={rails.left} castShadow>
        <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.24} />
      </mesh>
      <mesh geometry={rails.right} castShadow>
        <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.24} />
      </mesh>

      {/* Sheriff-Operated Mechanical Switch Lever & Signal Vane */}
      <group position={[-1.65, 0.05, switchZ]}>
        <mesh position={[0, 0.42, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.07, 0.84, 8]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} />
        </mesh>
        <group position={[0, 0.55, 0]} rotation={[0, 0, leverTilt]}>
          <mesh position={[0, 0.35, 0]} castShadow>
            <cylinderGeometry args={[0.025, 0.025, 0.72, 8]} />
            <meshStandardMaterial color="#facc15" metalness={0.7} />
          </mesh>
          <mesh position={[0, 0.72, 0]}>
            <sphereGeometry args={[0.075, 10, 10]} />
            <meshStandardMaterial color="#ef4444" roughness={0.35} />
          </mesh>
        </group>
        <mesh position={[0, 0.98, 0]} rotation={[0, switched ? Math.PI * 0.5 : 0, 0]}>
          <boxGeometry args={[0.38, 0.28, 0.04]} />
          <meshBasicMaterial color={switched ? "#ef4444" : "#22c55e"} />
        </mesh>
      </group>

      {/* Red-and-White Timber Bumper Block Barricade at Catch Siding End */}
      <group position={[-3.4, 0, switchZ - 18.0]}>
        {[-0.68, 0.68].map((bx, i) => (
          <mesh key={i} position={[bx, 0.56, 0]} rotation={[0.42, 0, 0]} castShadow>
            <boxGeometry args={[0.16, 1.25, 0.16]} />
            <meshStandardMaterial color="#78350f" roughness={0.84} />
          </mesh>
        ))}
        <mesh position={[0, 0.92, 0.12]} castShadow>
          <boxGeometry args={[2.15, 0.34, 0.18]} />
          <meshStandardMaterial color="#dc2626" roughness={0.6} />
        </mesh>
        {[-0.55, 0.55].map((wx, wi) => (
          <mesh key={wi} position={[wx, 0.92, 0.22]}>
            <boxGeometry args={[0.42, 0.34, 0.03]} />
            <meshStandardMaterial color="#ffffff" roughness={0.5} />
          </mesh>
        ))}
        {/* Warning red lantern on top of barricade */}
        <mesh position={[0, 1.24, 0.12]}>
          <sphereGeometry args={[0.12, 10, 10]} />
          <meshBasicMaterial color="#ef4444" />
        </mesh>
      </group>
    </group>
  );
};

/**
 * Deterministic wheel-friction brake sparks + twin side steam release clouds during emergency train stop.
 */
export const EmergencyBrakeFx3D: React.FC<{
  position: [number, number, number];
  frame: number;
  fps: number;
  brakeActive?: boolean;
  intensity?: number;
}> = ({ position, frame, fps, brakeActive = false, intensity = 1 }) => {
  const sparkRef = useRef<THREE.InstancedMesh>(null);
  const steamRef = useRef<THREE.InstancedMesh>(null);
  const { camera } = useThree();
  const puffTex = useMemo(() => getSoftPuffTexture(), []);
  const sec = frame / Math.max(1, fps);

  const sparkSeeds = useMemo(
    () =>
      Array.from({ length: 34 }, (_, i) => ({
        phase: (i / 34) + hash1d(i * 11) * 0.1,
        side: i % 2 === 0 ? -1 : 1,
        zOff: (hash1d(i * 17) - 0.5) * 3.8,
        vx: (i % 2 === 0 ? -1 : 1) * (0.9 + hash1d(i * 23) * 1.4),
        vy: 0.6 + hash1d(i * 29) * 1.5,
        vz: 1.4 + hash1d(i * 31) * 2.1,
      })),
    [],
  );

  const steamSeeds = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => ({
        phase: i / 24,
        side: i % 2 === 0 ? -1 : 1,
        zOff: (hash1d(i * 7) - 0.5) * 3.0,
        size: 0.7 + hash1d(i * 13) * 0.65,
      })),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const sMesh = sparkRef.current;
    const pMesh = steamRef.current;

    for (let i = 0; i < sparkSeeds.length; i++) {
      if (!brakeActive || intensity <= 0.05) {
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        sMesh?.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const s = sparkSeeds[i];
      const p = (sec * 2.1 + s.phase) % 1;
      dummy.position.set(
        s.side * 0.68 + s.vx * p,
        0.18 + Math.max(0, s.vy * p - 1.9 * p * p),
        s.zOff + s.vz * p,
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(Math.max(0.01, (1 - p) * 0.08 * intensity));
      dummy.updateMatrix();
      sMesh?.setMatrixAt(i, dummy.matrix);
    }

    for (let i = 0; i < steamSeeds.length; i++) {
      if (!brakeActive || intensity <= 0.05) {
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        pMesh?.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const st = steamSeeds[i];
      const p = (sec * 1.15 + st.phase) % 1;
      dummy.position.set(
        st.side * (0.9 + p * 2.4),
        0.5 + p * 1.35,
        st.zOff + p * 0.8,
      );
      dummy.quaternion.copy(camera.quaternion);
      dummy.scale.setScalar(Math.max(0.01, Math.sin(p * Math.PI) * 1.35 * st.size * intensity));
      dummy.updateMatrix();
      pMesh?.setMatrixAt(i, dummy.matrix);
    }

    if (sMesh) sMesh.instanceMatrix.needsUpdate = true;
    if (pMesh) pMesh.instanceMatrix.needsUpdate = true;
  }, [brakeActive, camera.quaternion, intensity, sec, sparkSeeds, steamSeeds]);

  return (
    <group position={position}>
      <instancedMesh ref={sparkRef} args={[undefined, undefined, sparkSeeds.length]}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial color="#fef08a" />
      </instancedMesh>
      <instancedMesh ref={steamRef} args={[undefined, undefined, steamSeeds.length]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={puffTex ?? undefined}
          color="#f8fafc"
          transparent
          opacity={0.78}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
    </group>
  );
};

/**
 * Northern high-span timber trestle bridge crossing the dry northern canyon ravine (Z = -142..-110m).
 */
export const NorthTimberTrestle3D: React.FC<{ zCenter?: number }> = ({ zCenter = -126 }) => {
  const woodTex = useMemo(() => getWoodSleeperTexture(), []);
  const bentZs = useMemo(() => [-14, -10.5, -7, -3.5, 0, 3.5, 7, 10.5, 14], []);

  return (
    <group position={[0, 0, zCenter]}>
      {/* Main deck longitudinal stringers & side catwalks */}
      {[-0.95, 0.95].map((sx, idx) => (
        <mesh key={`str-${idx}`} position={[sx, 0.02, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.38, 0.32, 32]} />
          <meshStandardMaterial map={woodTex ?? undefined} color="#7c2d12" roughness={0.85} />
        </mesh>
      ))}
      {[-1.55, 1.55].map((rx, idx) => (
        <mesh key={`guard-${idx}`} position={[rx, 0.65, 0]} castShadow>
          <boxGeometry args={[0.1, 0.1, 31.6]} />
          <meshStandardMaterial color="#9a3412" roughness={0.8} />
        </mesh>
      ))}

      {/* Vertical timber bents + diagonal X-bracing down into northern ravine (-9.5m) */}
      {bentZs.map((bz, bi) => {
        const edgeRatio = Math.min(1, Math.abs(bz) / 15.5);
        const depth = Math.max(2.6, 9.8 * (1 - edgeRatio * 0.72));
        return (
          <group key={`bent-${bi}`} position={[0, 0, bz]}>
            {/* Cross-cap timber beam */}
            <mesh position={[0, -0.22, 0]} castShadow receiveShadow>
              <boxGeometry args={[3.5, 0.28, 0.34]} />
              <meshStandardMaterial map={woodTex ?? undefined} color="#78350f" roughness={0.84} />
            </mesh>
            {/* Guard rail posts */}
            {[-1.55, 1.55].map((px, pi) => (
              <mesh key={`post-${pi}`} position={[px, 0.35, 0]} castShadow>
                <boxGeometry args={[0.12, 0.72, 0.12]} />
                <meshStandardMaterial color="#78350f" roughness={0.84} />
              </mesh>
            ))}
            {/* Four battered trestle legs per bent */}
            {[-1.45, -0.58, 0.58, 1.45].map((lx, li) => (
              <mesh
                key={`leg-${li}`}
                position={[lx * 1.12, -depth * 0.5 - 0.1, 0]}
                rotation={[0, 0, lx < 0 ? -0.09 : 0.09]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[0.26, depth, 0.26]} />
                <meshStandardMaterial map={woodTex ?? undefined} color="#6b3410" roughness={0.86} />
              </mesh>
            ))}
            {/* Diagonal X-brace crossbeams */}
            {[-0.48, 0.48].map((dir, xi) => (
              <mesh
                key={`brace-${xi}`}
                position={[0, -depth * 0.45, 0]}
                rotation={[0, 0, dir]}
                castShadow
              >
                <boxGeometry args={[0.14, Math.min(8.5, depth * 0.92), 0.14]} />
                <meshStandardMaterial color="#57290b" roughness={0.88} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
};

/**
 * Painted timber railroad milepost markers along the corridor shoulder (MI 1 / MI 2 / MI 3).
 */
export const MilepostMarkers3D: React.FC<{
  posts?: Array<{ z: number; label: string }>;
  x?: number;
}> = ({
  posts = [
    { z: 40, label: "MI 1" },
    { z: -50, label: "MI 2" },
    { z: -150, label: "MI 3" },
  ],
  x = 2.68,
}) => {
  const texList = useMemo(
    () => posts.map((p) => getSignboardTexture(p.label, "RED MESA RR", "#f8fafc", "#0f172a")),
    [posts],
  );

  return (
    <group>
      {posts.map((p, idx) => (
        <group key={p.label} position={[x, 0, p.z]} rotation={[0, -0.35, 0]}>
          <mesh position={[0, 0.72, 0]} castShadow>
            <boxGeometry args={[0.14, 1.44, 0.14]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.78} />
          </mesh>
          <mesh position={[0, 1.24, 0.08]}>
            <boxGeometry args={[0.48, 0.44, 0.05]} />
            <meshBasicMaterial map={texList[idx] ?? undefined} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/**
 * Northern State Border overhead timber gantry & red/white stop gate beyond the North Outpost.
 */
export const BorderGateProp3D: React.FC<{ z?: number }> = ({ z = -226 }) => {
  const boardTex = useMemo(
    () => getSignboardTexture("STATE BORDER", "STOP! END OF LINE", "#7f1d1d", "#fef2f2"),
    [],
  );

  return (
    <group position={[0, 0, z]}>
      {[-2.35, 2.35].map((px, i) => (
        <mesh key={i} position={[px, 2.75, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.34, 5.5, 0.34]} />
          <meshStandardMaterial color="#451a03" roughness={0.84} />
        </mesh>
      ))}
      <mesh position={[0, 5.25, 0]} castShadow>
        <boxGeometry args={[5.4, 0.42, 0.38]} />
        <meshStandardMaterial color="#78350f" roughness={0.8} />
      </mesh>
      <mesh position={[0, 4.95, 0.22]}>
        <boxGeometry args={[3.4, 0.92, 0.08]} />
        <meshBasicMaterial map={boardTex ?? undefined} />
      </mesh>
      {/* Closed striped timber barrier bar */}
      <mesh position={[0, 1.08, 0.25]} castShadow>
        <boxGeometry args={[4.6, 0.22, 0.12]} />
        <meshStandardMaterial color="#dc2626" roughness={0.62} />
      </mesh>
      {[-1.4, -0.45, 0.45, 1.4].map((wx, wi) => (
        <mesh key={wi} position={[wx, 1.08, 0.32]}>
          <boxGeometry args={[0.38, 0.22, 0.03]} />
          <meshStandardMaterial color="#ffffff" roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
};

/**
 * Cinematic wind speed streaks gliding alongside the speeding express locomotive & camera.
 */
export const WindStreak3D: React.FC<{
  trainZ: number;
  frame: number;
  fps: number;
  speedRatio: number;
  count?: number;
}> = ({ trainZ, frame, fps, speedRatio, count = 26 }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const sec = frame / Math.max(1, fps);
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: (hash1d(i * 19 + 1) > 0.5 ? 1 : -1) * (1.85 + hash1d(i * 23) * 3.8),
        y: 0.75 + hash1d(i * 31) * 3.4,
        zOff: (hash1d(i * 41) - 0.5) * 26.0,
        len: 1.6 + hash1d(i * 53) * 2.8,
        phase: hash1d(i * 61),
      })),
    [count],
  );

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const active = Math.max(0, Math.min(1, (speedRatio - 0.28) / 0.55));
    for (let i = 0; i < seeds.length; i++) {
      if (active <= 0.04) {
        dummy.scale.setScalar(0.0001);
      } else {
        const s = seeds[i];
        const cycle = (sec * (1.8 + active * 2.4) + s.phase) % 1;
        // Streaks sweep South (+Z) past the Northward (-Z) speeding train
        const z = trainZ - 14.0 + cycle * 28.0 + s.zOff * 0.25;
        dummy.position.set(s.x, s.y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.045, 0.045, s.len * active * Math.sin(cycle * Math.PI));
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [sec, seeds, speedRatio, trainZ]);

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#e0f2fe" transparent opacity={0.42} depthWrite={false} />
    </instancedMesh>
  );
};

/**
 * Translucent warm golden locomotive headlight beam cone pointing North (-Z) from the headlamp.
 */
export const LocomotiveHeadlightCone3D: React.FC<{
  position: [number, number, number];
  intensity?: number;
}> = ({ position, intensity = 1 }) => {
  if (intensity <= 0.04) return null;
  return (
    <group position={position}>
      {/* Lamp face */}
      <mesh position={[0, 0, -0.05]}>
        <sphereGeometry args={[0.18, 12, 10]} />
        <meshBasicMaterial color="#fef08a" />
      </mesh>
      {/* Projected translucent light cone pointing along -Z */}
      <mesh position={[0, -0.35, -4.6]} rotation={[-Math.PI * 0.5 - 0.075, 0, 0]}>
        <coneGeometry args={[2.1, 9.2, 18, 1, true]} />
        <meshBasicMaterial
          color="#fef3c7"
          transparent
          opacity={Math.min(0.24, 0.16 * intensity)}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
};
