import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { getDesertSandTexture } from "../ProceduralTextures";
import {
  getCaliperTexture,
  getCalendarTexture,
  getCanyonStrataTextures,
  getPebbleBallastTextures,
  getRiverFlowTextures,
  getSignboardTexture,
  getThermometerTexture,
  getWoodSleeperTexture,
} from "./ProceduralWorldTextures";

function hash1d(n: number): number {
  const s = Math.sin(n * 91.3458) * 47453.5453;
  return s - Math.floor(s);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Closed-form deterministic 300x300m canyon & mesa terrain heightfield.
 * Ensures zero holes from any angle: corridor flats, North valley, South town plaza,
 * 27m wide river gorge at z=26..52, and volumetric closed 360 mesa plateaus.
 */
export function sampleTerrainHeight(x: number, z: number, extendedNorth = false): number {
  const ax = Math.abs(x);

  // 1. Gorge cut from West to East (z = 25.5 .. 52.5), smoothly closing into canyon walls past |x| > 82m
  const meander = Math.sin(x * 0.06) * 2.1;
  const gz = z - meander;
  const gorgeXFade = 1 - smoothstep(76, 102, ax);
  let gorgeDrop = 0;
  if (gz > 25.5 && gz < 52.5 && gorgeXFade > 0.005) {
    const u = Math.sin(((gz - 25.5) / 27.0) * Math.PI);
    const rawDepth = Math.pow(u, 1.35) * 13.4 * gorgeXFade;
    const stepped = rawDepth * 0.72 + (Math.floor(rawDepth * 0.45) / 0.45) * 0.28;
    gorgeDrop = stepped;
  }

  // Optional Northern Dry Canyon Ravine (z = -141 .. -111) spanned by NorthTimberTrestle3D
  let northRavineDrop = 0;
  if (extendedNorth) {
    const nMeander = Math.sin(x * 0.05 + 1.1) * 1.8;
    const nz = z - nMeander;
    const nXFade = 1 - smoothstep(72, 100, ax);
    if (nz > -141.0 && nz < -111.0 && nXFade > 0.005) {
      const nu = Math.sin(((nz + 141.0) / 30.0) * Math.PI);
      const rawN = Math.pow(nu, 1.25) * 9.2 * nXFade;
      northRavineDrop = rawN * 0.75 + (Math.floor(rawN * 0.5) / 0.5) * 0.25;
    }
  }

  // 2. Keep center rail corridor, camp pocket, water tower pocket, north outpost pocket, and South station town plaza flat
  const minTrackZ = extendedNorth ? -252 : -86;
  const inTrackCorridor = ax < 4.8 && z > minTrackZ && z < 108;
  const inWestCamp = x >= -10.5 && x <= -3.0 && z >= -4.5 && z <= 14.0;
  const inEastTower = x >= 3.0 && x <= 10.5 && z >= 4.5 && z <= 17.0;
  const inNorthOutpost = extendedNorth
    ? x >= -11.5 && x <= -3.0 && z >= -224.0 && z <= -205.0
    : x >= -11.5 && x <= -3.0 && z >= -64.5 && z <= -51.5;
  const inSouthPlaza = ax <= 23.0 && z >= 53.5 && z <= 114.0;

  if (gorgeDrop > 0.05) {
    return -0.02 - gorgeDrop;
  }
  if (northRavineDrop > 0.05) {
    return -0.02 - northRavineDrop;
  }
  if (inTrackCorridor || inWestCamp || inEastTower || inNorthOutpost || inSouthPlaza) {
    return -0.02;
  }

  // 3. North Valley open desert
  const northMin = extendedNorth ? -252 : -106;
  const canyonWallMask = smoothstep(9.5, 19.0, ax);
  const valleyFade = z < -43 && z > northMin ? 1 - smoothstep(16, 36, ax) * 0.45 : 1;

  const mesaNoise =
    Math.sin(x * 0.11 + 0.5) * 1.4 +
    Math.cos(z * 0.09 - 0.3) * 1.3 +
    Math.sin((x + z) * 0.05) * 2.1;

  // Inner mesa plateau flanks (solid volumetric top & outer slopes up to |x|=46)
  const mesaPlateauEnvelope = smoothstep(9.8, 17.5, ax) * (1 - smoothstep(42, 62, ax));
  let plateauH = (17.5 + mesaNoise * 1.1) * mesaPlateauEnvelope;
  if (plateauH > 1.2 && plateauH < 16.5) {
    plateauH = plateauH * 0.68 + (Math.round(plateauH * 0.42) / 0.42) * 0.32;
  }

  // North tunnel mountain mound flanking z = -43..-16 for |x| in 3..25
  let tunnelHill = 0;
  if (z > -44.5 && z < -14.5) {
    const zBlend = Math.sin(((z + 44.5) / 30.0) * Math.PI);
    const xOut = smoothstep(2.4, 7.5, ax) * (1 - smoothstep(19.0, 29.0, ax));
    tunnelHill = zBlend * xOut * (14.5 + mesaNoise * 0.7);
  }

  // Outer 360-degree mountain horizon ring (expands when extendedNorth is true)
  const dist = extendedNorth ? Math.hypot(x * 1.45, z + 68) : Math.hypot(x, z);
  const hStart = extendedNorth ? 195 : 82;
  const hEnd = extendedNorth ? 255 : 122;
  const horizonMask = smoothstep(hStart, hEnd, dist);
  const horizonRidge =
    horizonMask * (16.0 + Math.abs(Math.sin(Math.atan2(z, x) * 7.0)) * 14.5 + mesaNoise * 1.3);

  const northDune =
    z < -44
      ? (1 - horizonMask) * (0.45 + Math.sin(x * 0.14) * Math.cos(z * 0.11) * 0.65)
      : 0;

  const height = Math.max(plateauH * valleyFade, tunnelHill, horizonRidge, northDune) - canyonWallMask * 0.01;
  return Math.max(-0.02, height);
}

function buildTerrainGeometry(
  width: number,
  depth: number,
  segW: number,
  segD: number,
  centerZ: number,
  isOuterSkirt: boolean,
  extendedNorth = false,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, depth, segW, segD);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const zMinClamp = extendedNorth ? -255 : -90;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) + centerZ;
    pos.setZ(i, z);
    let y = sampleTerrainHeight(x, z, extendedNorth);
    if (isOuterSkirt && Math.abs(x) < 106 && z > zMinClamp && z < 110) {
      y -= 4.5;
    }
    pos.setY(i, y);
  }
  geo.computeVertexNormals();

  const normals = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const sandCol = new THREE.Color("#e08b4f");
  const deepRiverCol = new THREE.Color("#4a3b34");
  const capCol = new THREE.Color("#d98b26");
  const strataPalette = [
    new THREE.Color("#9a3412"),
    new THREE.Color("#c2410c"),
    new THREE.Color("#ea580c"),
    new THREE.Color("#f97316"),
    new THREE.Color("#b45309"),
  ];

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = normals.getY(i);
    const slope = 1 - ny;

    if (y < -10.3) {
      c.copy(deepRiverCol);
    } else if (slope > 0.19) {
      const band = Math.abs(Math.floor((y + Math.sin(x * 0.1 + z * 0.08) * 0.8) * 0.72)) % strataPalette.length;
      c.copy(strataPalette[band]);
    } else if (y > 12.5) {
      c.copy(capCol);
    } else {
      c.copy(sandCol);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Seamless 300x300m Dual-LOD volumetric canyon & horizon terrain (zero flat backdrop planes).
 */
export const TerrainHeightfield360: React.FC<{ extendedNorth?: boolean }> = ({
  extendedNorth = false,
}) => {
  const sandTex = useMemo(() => getDesertSandTexture(), []);
  const { bumpMap: strataBump } = useMemo(() => getCanyonStrataTextures(), []);
  const innerGeo = useMemo(
    () =>
      extendedNorth
        ? buildTerrainGeometry(224, 380, 144, 220, -72, false, true)
        : buildTerrainGeometry(224, 210, 168, 180, 10, false, false),
    [extendedNorth],
  );
  const outerGeo = useMemo(
    () =>
      extendedNorth
        ? buildTerrainGeometry(620, 660, 100, 110, -72, true, true)
        : buildTerrainGeometry(420, 420, 96, 96, 10, true, false),
    [extendedNorth],
  );

  useEffect(() => {
    return () => {
      innerGeo.dispose();
      outerGeo.dispose();
    };
  }, [innerGeo, outerGeo]);

  return (
    <group>
      <mesh geometry={innerGeo} receiveShadow castShadow>
        <meshStandardMaterial
          vertexColors
          map={sandTex ?? undefined}
          bumpMap={strataBump ?? undefined}
          bumpScale={0.28}
          roughness={0.9}
        />
      </mesh>
      <mesh geometry={outerGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.94} />
      </mesh>
    </group>
  );
};

export interface DesertSignOverrides {
  gap?: [string, string];
  tunnel?: [string, string];
  bridge?: [string, string];
  station?: [string, string];
  banner?: [string, string];
  hideBanner?: boolean;
}

/**
 * Instanced 360 desert ecosystem: prickly-pear cacti, giant saguaros, sagebrush, scree rocks, hoodoo spires, and trackside wooden signs.
 */
export const DesertDetails360: React.FC<{
  signOverrides?: DesertSignOverrides;
  extendedNorth?: boolean;
}> = ({ signOverrides, extendedNorth = false }) => {
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const padLRef = useRef<THREE.InstancedMesh>(null);
  const padRRef = useRef<THREE.InstancedMesh>(null);
  const budRef = useRef<THREE.InstancedMesh>(null);
  const sagStemRef = useRef<THREE.InstancedMesh>(null);
  const sagArmRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);

  const pricklyList = useMemo(() => {
    const list: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
    const total = extendedNorth ? 68 : 42;
    const zStart = extendedNorth ? -235 : -82;
    for (let i = 0; i < total; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (3.2 + hash1d(i * 5 + 1) * 7.8);
      const z = zStart + i * 4.8;
      if (z > 24 && z < 56) continue;
      if (extendedNorth && z > -142 && z < -110) continue;
      if (z > 62 && z < 106) continue;
      if (x < -3.0 && z > -5 && z < 15) continue;
      if (x < -1.0 && x > -12.0 && z > -226 && z < -194) continue;
      if (x < -3.0 && z > -64.5 && z < -51.5) continue;
      if (x > 3.0 && z > 4 && z < 18) continue;
      const y = sampleTerrainHeight(x, z, extendedNorth);
      if (y > 6) continue;
      list.push({ x, y, z, s: 0.78 + hash1d(i * 3) * 0.55, rot: hash1d(i * 19) * Math.PI });
      if (list.length >= (extendedNorth ? 48 : 32)) break;
    }
    return list;
  }, [extendedNorth]);

  const saguaroList = useMemo(() => {
    const list: Array<{ x: number; y: number; z: number; h: number; rot: number }> = [];
    const total = extendedNorth ? 56 : 40;
    for (let i = 0; i < total; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = extendedNorth
        ? i < 36
          ? -48 - i * 5.2
          : -12 + (i - 36) * 6.5
        : i < 20
          ? -48 - i * 2.4
          : -12 + (i - 20) * 6.5;
      const x = side * (7.5 + hash1d(i * 11 + 3) * 18.0);
      if (z > 24 && z < 56) continue;
      if (extendedNorth && z > -142 && z < -110) continue;
      if (z > 58 && Math.abs(x) < 23) continue;
      if (x < -1.0 && x > -12.0 && z > -226 && z < -192) continue;
      if (x < -1.0 && x > -12.0 && z > -66 && z < -45) continue;
      const y = sampleTerrainHeight(x, z, extendedNorth);
      const slopeCheck = Math.max(
        Math.abs(sampleTerrainHeight(x + 0.6, z, extendedNorth) - y),
        Math.abs(sampleTerrainHeight(x, z + 0.6, extendedNorth) - y),
      );
      if (slopeCheck > 0.35) continue;
      list.push({ x, y, z, h: 3.1 + hash1d(i * 7) * 1.6, rot: hash1d(i * 13) * Math.PI * 2 });
      if (list.length >= (extendedNorth ? 34 : 20)) break;
    }
    return list;
  }, [extendedNorth]);

  const shrubList = useMemo(() => {
    const list: Array<{ x: number; y: number; z: number; s: number }> = [];
    const total = extendedNorth ? 170 : 120;
    const zStart = extendedNorth ? -240 : -85;
    for (let i = 0; i < total; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (2.8 + hash1d(i * 17 + 1) * 18.5);
      const z = zStart + i * (extendedNorth ? 2.0 : 1.65);
      if (z > 25 && z < 54) continue;
      if (extendedNorth && z > -142 && z < -110) continue;
      if (z > 62 && z < 107 && Math.abs(x) < 20) continue;
      if (x < -1.0 && x > -12.0 && z > -226 && z < -192) continue;
      if (x < -1.0 && x > -12.0 && z > -66 && z < -45) continue;
      const y = sampleTerrainHeight(x, z, extendedNorth);
      const slopeCheck = Math.max(
        Math.abs(sampleTerrainHeight(x + 0.5, z, extendedNorth) - y),
        Math.abs(sampleTerrainHeight(x, z + 0.5, extendedNorth) - y),
      );
      if (y > 8 || slopeCheck > 0.3) continue;
      list.push({ x, y, z, s: 0.45 + hash1d(i * 23) * 0.55 });
      if (list.length >= (extendedNorth ? 105 : 70)) break;
    }
    return list;
  }, [extendedNorth]);

  const rockList = useMemo(() => {
    const list: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }> = [];
    const total = extendedNorth ? 210 : 160;
    const zStart = extendedNorth ? -240 : -84;
    for (let i = 0; i < total; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (2.8 + hash1d(i * 29 + 2) * 19.0);
      const z = zStart + i * (extendedNorth ? 1.65 : 1.24);
      if (z > 25 && z < 54) continue;
      if (extendedNorth && z > -142 && z < -110) continue;
      if (z > 62 && z < 106 && Math.abs(x) < 21) continue;
      if (x < -1.0 && x > -12.0 && z > -226 && z < -192) continue;
      if (x < -1.0 && x > -12.0 && z > -66 && z < -45) continue;
      if (Math.abs(x) < 2.6 && z < 26) continue;
      const y = sampleTerrainHeight(x, z, extendedNorth);
      const slopeCheck = Math.max(
        Math.abs(sampleTerrainHeight(x + 0.6, z, extendedNorth) - y),
        Math.abs(sampleTerrainHeight(x, z + 0.6, extendedNorth) - y),
      );
      if (slopeCheck > 0.28) continue;
      list.push({
        x,
        y,
        z,
        sx: 0.4 + hash1d(i * 7 + 5) * 1.1,
        sy: 0.25 + hash1d(i * 11 + 7) * 0.65,
        sz: 0.35 + hash1d(i * 13 + 9) * 1.0,
        rot: hash1d(i * 31) * Math.PI,
      });
      if (list.length >= (extendedNorth ? 105 : 75)) break;
    }
    return list;
  }, [extendedNorth]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    pricklyList.forEach((c, idx) => {
      dummy.position.set(c.x, c.y + 0.24 * c.s, c.z);
      dummy.rotation.set(0, c.rot, 0);
      dummy.scale.set(0.24 * c.s, 0.33 * c.s, 0.08 * c.s);
      dummy.updateMatrix();
      trunkRef.current?.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(c.x - Math.cos(c.rot) * 0.22 * c.s, c.y + 0.62 * c.s, c.z + Math.sin(c.rot) * 0.22 * c.s);
      dummy.rotation.set(0, c.rot, 0.36);
      dummy.scale.set(0.20 * c.s, 0.28 * c.s, 0.07 * c.s);
      dummy.updateMatrix();
      padLRef.current?.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(c.x + Math.cos(c.rot) * 0.20 * c.s, c.y + 0.56 * c.s, c.z - Math.sin(c.rot) * 0.20 * c.s);
      dummy.rotation.set(0, c.rot, -0.40);
      dummy.scale.set(0.19 * c.s, 0.26 * c.s, 0.07 * c.s);
      dummy.updateMatrix();
      padRRef.current?.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(c.x - Math.cos(c.rot) * 0.25 * c.s, c.y + 0.88 * c.s, c.z + Math.sin(c.rot) * 0.25 * c.s);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.055 * c.s);
      dummy.updateMatrix();
      budRef.current?.setMatrixAt(idx, dummy.matrix);
    });

    saguaroList.forEach((sg, idx) => {
      dummy.position.set(sg.x, sg.y + sg.h * 0.5, sg.z);
      dummy.rotation.set(0, sg.rot, 0);
      dummy.scale.set(0.24, sg.h, 0.24);
      dummy.updateMatrix();
      sagStemRef.current?.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(sg.x + Math.cos(sg.rot) * 0.24, sg.y + sg.h * 0.56, sg.z - Math.sin(sg.rot) * 0.24);
      dummy.rotation.set(0, sg.rot, -0.52);
      dummy.scale.set(0.15, sg.h * 0.34, 0.15);
      dummy.updateMatrix();
      sagArmRef.current?.setMatrixAt(idx, dummy.matrix);
    });

    shrubList.forEach((sh, idx) => {
      dummy.position.set(sh.x, sh.y + 0.14 * sh.s, sh.z);
      dummy.rotation.set(0, idx * 0.7, 0);
      dummy.scale.set(sh.s * 0.55, sh.s * 0.32, sh.s * 0.52);
      dummy.updateMatrix();
      shrubRef.current?.setMatrixAt(idx, dummy.matrix);
    });

    rockList.forEach((rk, idx) => {
      dummy.position.set(rk.x, rk.y + rk.sy * 0.32, rk.z);
      dummy.rotation.set(0.1, rk.rot, 0.08);
      dummy.scale.set(rk.sx, rk.sy, rk.sz);
      dummy.updateMatrix();
      rockRef.current?.setMatrixAt(idx, dummy.matrix);
    });

    for (const ref of [trunkRef, padLRef, padRRef, budRef, sagStemRef, sagArmRef, shrubRef, rockRef]) {
      if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    }
  }, [pricklyList, rockList, saguaroList, shrubList]);

  const signTextures = useMemo(
    () => ({
      gap: getSignboardTexture(...(signOverrides?.gap ?? ["39 FT EXPANSION GAP", "TRACK SPEC #1880"])),
      tunnel: getSignboardTexture(...(signOverrides?.tunnel ?? ["NORTH MESA TUNNEL", "CLEARANCE 4.3M"])),
      bridge: getSignboardTexture(...(signOverrides?.bridge ?? ["GORGE BRIDGE 80T", "RIVER CROSSING"])),
      station: getSignboardTexture(...(signOverrides?.station ?? ["UNION TERMINAL", "NEXT STOP ->"])),
      banner: getSignboardTexture(
        ...(signOverrides?.banner ?? ["FIRST LINE IN GETS IT ALL!", "GRAND TERMINUS RACE"]),
        "#b91c1c",
        "#d97706",
      ),
    }),
    [signOverrides],
  );

  const hoodoos: Array<{ x: number; z: number; h: number }> = [
    { x: -11.5, z: -56, h: 6.4 },
    { x: 12.2, z: -61, h: 7.8 },
    { x: -14.8, z: -72, h: 5.8 },
    { x: 10.6, z: -49, h: 5.2 },
    ...(extendedNorth
      ? [
          { x: -13.5, z: -98, h: 7.2 },
          { x: 13.8, z: -148, h: 8.4 },
          { x: -12.8, z: -175, h: 6.8 },
          { x: 12.4, z: -202, h: 7.4 },
        ]
      : []),
  ];

  const signs: Array<{ pos: [number, number, number]; rotY: number; tex: THREE.CanvasTexture | null }> = [
    { pos: [-2.15, 0, 2.8], rotY: 0.35, tex: signTextures.gap },
    { pos: [2.35, 0, -13.2], rotY: -0.25, tex: signTextures.tunnel },
    { pos: [-2.45, 0, 24.4], rotY: 0.25, tex: signTextures.bridge },
    { pos: [2.55, 0, 59.0], rotY: -0.25, tex: signTextures.station },
  ];

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, pricklyList.length]} castShadow>
        <sphereGeometry args={[1, 8, 8]} />
        <meshStandardMaterial color="#1f6f5c" roughness={0.82} />
      </instancedMesh>
      <instancedMesh ref={padLRef} args={[undefined, undefined, pricklyList.length]} castShadow>
        <sphereGeometry args={[1, 8, 8]} />
        <meshStandardMaterial color="#2a8c72" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={padRRef} args={[undefined, undefined, pricklyList.length]} castShadow>
        <sphereGeometry args={[1, 8, 8]} />
        <meshStandardMaterial color="#257c66" roughness={0.82} />
      </instancedMesh>
      <instancedMesh ref={budRef} args={[undefined, undefined, pricklyList.length]}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshStandardMaterial color="#ef4444" roughness={0.5} />
      </instancedMesh>

      <instancedMesh ref={sagStemRef} args={[undefined, undefined, saguaroList.length]} castShadow>
        <cylinderGeometry args={[0.8, 1.0, 1, 9]} />
        <meshStandardMaterial color="#166534" roughness={0.84} />
      </instancedMesh>
      <instancedMesh ref={sagArmRef} args={[undefined, undefined, saguaroList.length]} castShadow>
        <capsuleGeometry args={[0.75, 1.0, 4, 8]} />
        <meshStandardMaterial color="#15803d" roughness={0.84} />
      </instancedMesh>

      <instancedMesh ref={shrubRef} args={[undefined, undefined, shrubList.length]} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#6b705c" roughness={0.94} />
      </instancedMesh>
      <instancedMesh ref={rockRef} args={[undefined, undefined, rockList.length]} castShadow receiveShadow>
        <dodecahedronGeometry args={[0.6, 0]} />
        <meshStandardMaterial color="#a14d1c" roughness={0.92} />
      </instancedMesh>

      {/* North Valley Eroded Hoodoo Spires (embedded deeper so hillside bases never float) */}
      {hoodoos.map((hd, idx) => (
        <group key={idx} position={[hd.x, sampleTerrainHeight(hd.x, hd.z, extendedNorth) - 2.4, hd.z]}>
          <mesh position={[0, hd.h * 0.45, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.55, 1.15, hd.h * 0.9, 7]} />
            <meshStandardMaterial color="#c2410c" roughness={0.9} />
          </mesh>
          <mesh position={[0, hd.h * 0.92, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[1.35, 0.95, hd.h * 0.16, 7]} />
            <meshStandardMaterial color="#7c2d12" roughness={0.92} />
          </mesh>
        </group>
      ))}

      {/* Diegetic Trackside Signboards */}
      {signs.map((s, idx) => (
        <group key={idx} position={s.pos} rotation={[0, s.rotY, 0]}>
          <mesh position={[0, 0.72, 0]} castShadow>
            <boxGeometry args={[0.09, 1.44, 0.09]} />
            <meshStandardMaterial color="#5c3a21" roughness={0.85} />
          </mesh>
          <mesh position={[0, 1.25, 0.05]} castShadow>
            <boxGeometry args={[1.28, 0.64, 0.06]} />
            <meshStandardMaterial map={s.tex ?? undefined} color="#ffffff" roughness={0.7} />
          </mesh>
        </group>
      ))}

      {/* Grand Terminal Banner Text Panel Mounted onto station_terminal Entrance */}
      {!signOverrides?.hideBanner && (
        <mesh position={[1.8, 5.2, 66.52]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[8.1, 1.05]} />
          <meshBasicMaterial map={signTextures.banner ?? undefined} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
};

function createBallastProfile(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-2.05, 0);
  s.lineTo(2.05, 0);
  s.lineTo(1.45, 0.1);
  s.lineTo(-1.45, 0.1);
  s.closePath();
  return s;
}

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

/**
 * Full-world precision railroad from North Valley (z=-84) through tunnel, worksite gap (z=1.4),
 * arch bridge, and turnout siding switch (z=54.5) into Station Platforms 1 & 2 (z=104).
 */
export const RailTrackSystemFull: React.FC<{
  gapZ?: number | null;
  gapWidth?: number;
  heatRatio?: number;
  extendedNorth?: boolean;
}> = ({ gapZ = 1.4, gapWidth = 0.16, heatRatio = 0, extendedNorth = false }) => {
  const { map: ballastMap, bumpMap: ballastBump } = useMemo(() => getPebbleBallastTextures(), []);
  const sleeperTex = useMemo(() => getWoodSleeperTexture(), []);

  const sleeperRef = useRef<THREE.InstancedMesh>(null);
  const plateRef = useRef<THREE.InstancedMesh>(null);
  const spikeRef = useRef<THREE.InstancedMesh>(null);

  const minZ = extendedNorth ? -245 : -84;

  const sleeperCoords = useMemo(() => {
    const out: Array<{ x: number; z: number; yaw: number }> = [];
    // Main line (minZ .. +104)
    for (let z = minZ; z <= 104; z += 0.85) {
      out.push({ x: 0, z, yaw: 0 });
    }
    // Siding turnout (54.5 .. 104, shifting from x=0 to x=+3.6 over 16m)
    for (let z = 56.0; z <= 104; z += 0.9) {
      const t = Math.min(1, (z - 54.5) / 14.0);
      const sx = smoothstep(0, 1, t) * 3.6;
      const dx = t < 1 ? 0.35 : 0;
      out.push({ x: sx, z, yaw: dx });
    }
    return out;
  }, [minZ]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    sleeperCoords.forEach((sc, i) => {
      dummy.position.set(sc.x, 0.1, sc.z);
      dummy.rotation.set(0, sc.yaw, 0);
      dummy.scale.set(2.2, 0.085, 0.25);
      dummy.updateMatrix();
      sleeperRef.current?.setMatrixAt(i, dummy.matrix);

      for (let side = 0; side < 2; side++) {
        const lx = side === 0 ? -0.68 : 0.68;
        const wx = sc.x + Math.cos(sc.yaw) * lx;
        const wz = sc.z - Math.sin(sc.yaw) * lx;
        dummy.position.set(wx, 0.148, wz);
        dummy.rotation.set(0, sc.yaw, 0);
        dummy.scale.set(0.21, 0.016, 0.27);
        dummy.updateMatrix();
        plateRef.current?.setMatrixAt(i * 2 + side, dummy.matrix);

        // Two spikes per tie-plate (4 per sleeper)
        for (let sp = 0; sp < 2; sp++) {
          const sx = wx + (sp === 0 ? -0.08 : 0.08);
          dummy.position.set(sx, 0.165, wz);
          dummy.scale.set(0.026, 0.032, 0.026);
          dummy.updateMatrix();
          spikeRef.current?.setMatrixAt(i * 4 + side * 2 + sp, dummy.matrix);
        }
      }
    });
    for (const ref of [sleeperRef, plateRef, spikeRef]) {
      if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    }
  }, [sleeperCoords]);

  const geometries = useMemo(() => {
    const bShape = createBallastProfile();
    const rShape = createIBeamProfile();

    const makeExtrudeZ = (shape: THREE.Shape, len: number) => {
      const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, steps: 1 });
      g.translate(0, 0, -len * 0.5);
      return g;
    };

    // Ballast north of gorge (split cleanly at North Ravine -140..-112 if extendedNorth)
    const ballastN1 = extendedNorth
      ? { geo: makeExtrudeZ(bShape, 138.8), cz: -42.6 } // -112 .. +26.8
      : { geo: makeExtrudeZ(bShape, 111.8), cz: -29.1 };
    const ballastN2 = extendedNorth ? { geo: makeExtrudeZ(bShape, 105.0), cz: -192.5 } : null; // -245 .. -140
    const ballastS = { geo: makeExtrudeZ(bShape, 53.8), cz: 78.1 };
    const ballastSid = { geo: makeExtrudeZ(bShape, 49.0), cz: 80.5, x: 3.6 };

    // Main rail continuous when gapZ === null, otherwise split cleanly at gapZ
    const railStart = minZ - 1;
    const hasGap = gapZ !== null;
    const effectiveGapZ = gapZ ?? 1.4;
    const half = hasGap ? gapWidth * 0.5 : 0;
    const lenA = hasGap ? effectiveGapZ - half - railStart : 105 - railStart;
    const lenB = hasGap ? 105 - (effectiveGapZ + half) : 0;
    const railA = { geo: makeExtrudeZ(rShape, lenA), cz: railStart + lenA * 0.5 };
    const railB = hasGap ? { geo: makeExtrudeZ(rShape, lenB), cz: effectiveGapZ + half + lenB * 0.5 } : null;

    // Siding curved rails (54.5 .. 105)
    const curveL = new THREE.CatmullRomCurve3(
      Array.from({ length: 16 }, (_, idx) => {
        const z = 54.5 + (idx / 15) * 50.5;
        const sx = smoothstep(54.5, 68.5, z) * 3.6;
        return new THREE.Vector3(sx - 0.68, 0.22, z);
      }),
    );
    const curveR = new THREE.CatmullRomCurve3(
      Array.from({ length: 16 }, (_, idx) => {
        const z = 54.5 + (idx / 15) * 50.5;
        const sx = smoothstep(54.5, 68.5, z) * 3.6;
        return new THREE.Vector3(sx + 0.68, 0.22, z);
      }),
    );

    return {
      ballastN1,
      ballastN2,
      ballastS,
      ballastSid,
      railA,
      railB,
      sidingL: new THREE.TubeGeometry(curveL, 36, 0.055, 6, false),
      sidingR: new THREE.TubeGeometry(curveR, 36, 0.055, 6, false),
    };
  }, [extendedNorth, gapWidth, gapZ, minZ]);

  useEffect(() => {
    return () => {
      geometries.ballastN1.geo.dispose();
      geometries.ballastN2?.geo.dispose();
      geometries.ballastS.geo.dispose();
      geometries.ballastSid.geo.dispose();
      geometries.railA.geo.dispose();
      geometries.railB?.geo.dispose();
      geometries.sidingL.dispose();
      geometries.sidingR.dispose();
    };
  }, [geometries]);

  const railColor = heatRatio > 0.05 ? "#f59e0b" : "#94a3b8";

  const ballastList = [
    { g: geometries.ballastN1.geo, x: 0, z: geometries.ballastN1.cz },
    ...(geometries.ballastN2 ? [{ g: geometries.ballastN2.geo, x: 0, z: geometries.ballastN2.cz }] : []),
    { g: geometries.ballastS.geo, x: 0, z: geometries.ballastS.cz },
    { g: geometries.ballastSid.geo, x: geometries.ballastSid.x, z: geometries.ballastSid.cz },
  ];

  return (
    <group>
      {/* Pebble Ballast Roadbeds */}
      {ballastList.map((b, idx) => (
        <mesh key={idx} geometry={b.g} position={[b.x, -0.01, b.z]} receiveShadow>
          <meshStandardMaterial
            map={ballastMap ?? undefined}
            bumpMap={ballastBump ?? undefined}
            bumpScale={0.2}
            color="#ffffff"
            roughness={0.88}
          />
        </mesh>
      ))}

      {/* Instanced Sleepers, Tie Plates & Spikes */}
      <instancedMesh ref={sleeperRef} args={[undefined, undefined, sleeperCoords.length]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial map={sleeperTex ?? undefined} color="#ffffff" roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={plateRef} args={[undefined, undefined, sleeperCoords.length * 2]} receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.38} />
      </instancedMesh>
      <instancedMesh ref={spikeRef} args={[undefined, undefined, sleeperCoords.length * 4]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#1e293b" metalness={0.85} roughness={0.32} />
      </instancedMesh>

      {/* Main Flanged I-Beam Steel Rails + Optional Gap Hardware */}
      {[-0.68, 0.68].map((rx) => (
        <React.Fragment key={rx}>
          <mesh geometry={geometries.railA.geo} position={[rx, 0.145, geometries.railA.cz]} castShadow receiveShadow>
            <meshStandardMaterial color={railColor} metalness={0.82} roughness={0.22} />
          </mesh>
          {geometries.railB && gapZ !== null && (
            <>
              <mesh geometry={geometries.railB.geo} position={[rx, 0.145, geometries.railB.cz]} castShadow receiveShadow>
                <meshStandardMaterial color={railColor} metalness={0.82} roughness={0.22} />
              </mesh>
              <mesh position={[rx, 0.22, gapZ - gapWidth * 0.5]}>
                <boxGeometry args={[0.1, 0.14, 0.012]} />
                <meshStandardMaterial color="#f8fafc" metalness={0.94} roughness={0.12} />
              </mesh>
              <mesh position={[rx, 0.22, gapZ + gapWidth * 0.5]}>
                <boxGeometry args={[0.1, 0.14, 0.012]} />
                <meshStandardMaterial color="#f8fafc" metalness={0.94} roughness={0.12} />
              </mesh>
            </>
          )}
        </React.Fragment>
      ))}

      {/* Unbolted Joint Fishplate resting beside Left Gap as Saw Evidence */}
      {gapZ !== null && (
        <mesh position={[-0.94, 0.16, gapZ]} rotation={[0.05, 0.22, 0]} castShadow>
          <boxGeometry args={[0.06, 0.09, 0.44]} />
          <meshStandardMaterial color="#475569" metalness={0.82} roughness={0.35} />
        </mesh>
      )}

      {/* Siding Turnout Rails + Switch Stand Lever at z=54.5 */}
      <mesh geometry={geometries.sidingL} castShadow>
        <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.26} />
      </mesh>
      <mesh geometry={geometries.sidingR} castShadow>
        <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.26} />
      </mesh>
      <group position={[-1.45, 0.1, 54.5]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.06, 0.9, 8]} />
          <meshStandardMaterial color="#1e293b" metalness={0.75} />
        </mesh>
        <mesh position={[0, 0.85, 0]} rotation={[0, 0.4, 0]}>
          <boxGeometry args={[0.32, 0.24, 0.03]} />
          <meshStandardMaterial color="#facc15" roughness={0.4} />
        </mesh>
      </group>
    </group>
  );
};

/**
 * Animated river flowing West->East through deep canyon gorge below arch_bridge.
 */
export const CanyonRiverWater3D: React.FC<{ frame: number; fps: number }> = ({ frame, fps }) => {
  const { map: waterMap, bumpMap: waterBump } = useMemo(() => getRiverFlowTextures(), []);
  const sec = frame / Math.max(1, fps);

  useLayoutEffect(() => {
    if (waterMap) {
      waterMap.offset.x = (sec * 0.14) % 1;
      waterMap.needsUpdate = true;
    }
    if (waterBump) {
      waterBump.offset.x = (sec * 0.19) % 1;
      waterBump.needsUpdate = true;
    }
  }, [sec, waterBump, waterMap]);

  const riverRocks = useMemo(
    () => [
      { x: -12, z: 36, s: 1.3 },
      { x: -5, z: 42, s: 0.95 },
      { x: 4, z: 37, s: 1.15 },
      { x: 9, z: 43, s: 1.45 },
      { x: -18, z: 40, s: 1.2 },
      { x: 16, z: 38, s: 1.1 },
    ],
    [],
  );

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -11.2, 39.0]} receiveShadow>
        <planeGeometry args={[186, 24]} />
        <meshStandardMaterial
          map={waterMap ?? undefined}
          bumpMap={waterBump ?? undefined}
          bumpScale={0.14}
          color="#38bdf8"
          roughness={0.16}
          metalness={0.28}
        />
      </mesh>
      {riverRocks.map((rr, idx) => (
        <group key={idx} position={[rr.x, -11.18, rr.z]}>
          <mesh position={[0, 0.25 * rr.s, 0]} scale={[rr.s, rr.s * 0.65, rr.s * 0.9]} castShadow>
            <dodecahedronGeometry args={[0.7, 0]} />
            <meshStandardMaterial color="#57534e" roughness={0.35} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
            <ringGeometry args={[rr.s * 0.65, rr.s * (0.95 + Math.sin(sec * 3 + idx) * 0.12), 18]} />
            <meshBasicMaterial color="#e0f2fe" transparent opacity={0.55} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/**
 * Full 360 sky cloud clusters (fog={false}), flapping hawk flock, and golden hour dust motes.
 */
export const Atmosphere360Extras: React.FC<{ frame: number; fps: number }> = ({ frame, fps }) => {
  const sec = frame / Math.max(1, fps);
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const wingLRef = useRef<THREE.InstancedMesh>(null);
  const wingRRef = useRef<THREE.InstancedMesh>(null);
  const dustRef = useRef<THREE.InstancedMesh>(null);

  const clouds = useMemo(() => {
    const out: Array<{ x: number; y: number; z: number; sx: number; rot: number }> = [];
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const r = 82 + hash1d(i * 11) * 26;
      out.push({
        x: Math.cos(ang) * r,
        y: 56 + hash1d(i * 7) * 14,
        z: Math.sin(ang) * r,
        sx: 3.5 + hash1d(i * 13) * 3.5,
        rot: ang,
      });
    }
    return out;
  }, []);

  const birds = useMemo(
    () =>
      Array.from({ length: 9 }, (_, i) => ({
        r: 22 + (i % 3) * 11,
        y: 19 + (i % 4) * 2.4,
        speed: 0.24 + (i % 3) * 0.06,
        phase: (i / 9) * Math.PI * 2,
        cz: i < 5 ? -32 : 34,
      })),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    birds.forEach((b, i) => {
      const ang = sec * b.speed + b.phase;
      const bx = Math.cos(ang) * b.r;
      const bz = b.cz + Math.sin(ang) * b.r * 0.7;
      const yaw = -ang;
      const flap = Math.sin(sec * 8.5 + i * 1.4) * 0.52;

      dummy.position.set(bx, b.y, bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(0.16, 0.14, 0.55);
      dummy.updateMatrix();
      bodyRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(bx - Math.cos(yaw) * 0.35, b.y + flap * 0.15, bz + Math.sin(yaw) * 0.35);
      dummy.rotation.set(0, yaw, flap);
      dummy.scale.set(0.7, 0.04, 0.22);
      dummy.updateMatrix();
      wingLRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(bx + Math.cos(yaw) * 0.35, b.y + flap * 0.15, bz - Math.sin(yaw) * 0.35);
      dummy.rotation.set(0, yaw, -flap);
      dummy.scale.set(0.7, 0.04, 0.22);
      dummy.updateMatrix();
      wingRRef.current?.setMatrixAt(i, dummy.matrix);
    });

    for (let i = 0; i < 40; i++) {
      const x = (hash1d(i * 3) - 0.5) * 12;
      const y = 0.6 + ((hash1d(i * 5) * 4 + sec * 0.35) % 4);
      const z = -16 + hash1d(i * 7) * 32;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.032);
      dummy.updateMatrix();
      dustRef.current?.setMatrixAt(i, dummy.matrix);
    }

    for (const ref of [bodyRef, wingLRef, wingRRef, dustRef]) {
      if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    }
  }, [birds, sec]);

  return (
    <group>
      <group rotation={[0, sec * 0.015, 0]}>
        {clouds.map((c, idx) => (
          <group key={idx} position={[c.x, c.y, c.z]} rotation={[0, c.rot, 0]} scale={c.sx}>
            <mesh scale={[2.2, 0.65, 1.1]}>
              <sphereGeometry args={[1, 10, 8]} />
              <meshBasicMaterial color="#ffffff" transparent opacity={0.82} fog={false} />
            </mesh>
            <mesh position={[1.1, -0.15, 0.2]} scale={[1.4, 0.5, 0.9]}>
              <sphereGeometry args={[1, 8, 8]} />
              <meshBasicMaterial color="#f8fafc" transparent opacity={0.78} fog={false} />
            </mesh>
            <mesh position={[-1.0, -0.18, -0.15]} scale={[1.3, 0.48, 0.85]}>
              <sphereGeometry args={[1, 8, 8]} />
              <meshBasicMaterial color="#f8fafc" transparent opacity={0.78} fog={false} />
            </mesh>
          </group>
        ))}
      </group>

      <instancedMesh ref={bodyRef} args={[undefined, undefined, birds.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#1e1b1c" />
      </instancedMesh>
      <instancedMesh ref={wingLRef} args={[undefined, undefined, birds.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#292524" />
      </instancedMesh>
      <instancedMesh ref={wingRRef} args={[undefined, undefined, birds.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#292524" />
      </instancedMesh>

      <instancedMesh ref={dustRef} args={[undefined, undefined, 40]}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial color="#fef08a" transparent opacity={0.55} />
      </instancedMesh>
    </group>
  );
};

/**
 * Upgraded Open Timber X-Frame Field Workstation: wooden workbench, red open tool chest,
 * 1880 Calendar, mercury thermometer gauge, sliding vernier caliper, vise & oil can.
 */
export const FieldWorkstationDetailed3D: React.FC<{
  position: [number, number, number];
  month?: "MAY" | "JULY";
  caliperGap?: number;
  heatRatio?: number;
}> = ({ position, month = "MAY", caliperGap = 0.16, heatRatio = 0.42 }) => {
  const calTex = useMemo(() => getCalendarTexture(month, "1880"), [month]);
  const caliperTex = useMemo(() => getCaliperTexture(), []);
  const thermoTex = useMemo(() => getThermometerTexture(heatRatio), [heatRatio]);
  const woodTex = useMemo(() => getWoodSleeperTexture(), []);

  return (
    <group position={position} rotation={[0, 0.25, 0]}>
      {/* Timber X-frame workbench legs + plank top */}
      {[-0.58, 0.58].map((lx, i) => (
        <group key={i} position={[lx, 0.36, 0]}>
          <mesh rotation={[0.42, 0, 0]} castShadow>
            <boxGeometry args={[0.07, 0.84, 0.07]} />
            <meshStandardMaterial color="#78350f" roughness={0.84} />
          </mesh>
          <mesh rotation={[-0.42, 0, 0]} castShadow>
            <boxGeometry args={[0.07, 0.84, 0.07]} />
            <meshStandardMaterial color="#78350f" roughness={0.84} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.45, 0.07, 0.68]} />
        <meshStandardMaterial map={woodTex ?? undefined} color="#e7c39c" roughness={0.76} />
      </mesh>

      {/* Open Red Steel Tool Chest */}
      <mesh position={[-0.36, 0.88, -0.05]} castShadow>
        <boxGeometry args={[0.58, 0.25, 0.36]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.5} metalness={0.35} />
      </mesh>
      <mesh position={[-0.36, 1.12, -0.22]} rotation={[-0.25, 0, 0]} castShadow>
        <boxGeometry args={[0.58, 0.28, 0.04]} />
        <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.35} />
      </mesh>

      {/* 1880 Calendar */}
      <mesh position={[0.08, 0.98, -0.18]} rotation={[-0.18, 0, 0]}>
        <boxGeometry args={[0.38, 0.46, 0.03]} />
        <meshBasicMaterial map={calTex ?? undefined} />
      </mesh>

      {/* Graduated Mercury Thermometer Stand */}
      <mesh position={[0.48, 1.02, -0.16]} rotation={[-0.12, 0, 0]} castShadow>
        <boxGeometry args={[0.16, 0.56, 0.04]} />
        <meshBasicMaterial map={thermoTex ?? undefined} />
      </mesh>

      {/* Sliding Steel Caliper + Bench Vise */}
      <group position={[0.18, 0.79, 0.16]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh>
          <boxGeometry args={[0.64, 0.11, 0.025]} />
          <meshStandardMaterial map={caliperTex ?? undefined} metalness={0.5} roughness={0.35} />
        </mesh>
        <mesh position={[-caliperGap * 0.5 - 0.03, -0.06, 0]}>
          <boxGeometry args={[0.06, 0.2, 0.03]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.28} />
        </mesh>
        <mesh position={[caliperGap * 0.5 + 0.03, -0.06, 0]}>
          <boxGeometry args={[0.06, 0.2, 0.03]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.28} />
        </mesh>
      </group>
      <mesh position={[-0.64, 0.82, 0.24]} castShadow>
        <boxGeometry args={[0.12, 0.14, 0.16]} />
        <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.4} />
      </mesh>
    </group>
  );
};
