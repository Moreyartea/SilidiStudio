/**
 * SilidiStudio — Analytical 2-Bone IK Solver (2D Canvas & 3D World Space)
 * Ported directly from `.agents/skills/blender-cinema/lib/lit25d_rig.py` (`solve_2bone_ik`)
 * for lightweight deterministic Remotion + Three.js execution (zero gimbal flip, zero clipping).
 */

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export interface IK2DResult {
  mid: Vec2;
  end: Vec2;
}

export interface IK3DResult {
  mid: Vec3;
  end: Vec3;
}

/**
 * Exact analytical 2-bone IK in 2D canvas coordinates (origin top-left, +X right, +Y down).
 * `bendSign`: +1 bends elbow/knee clockwise relative to root->target, -1 counter-clockwise.
 */
export function solve2BoneIK2D(
  root: Vec2,
  target: Vec2,
  l1: number,
  l2: number,
  bendSign: 1 | -1 = 1,
): IK2DResult {
  let dx = target[0] - root[0];
  let dy = target[1] - root[1];
  let dist = Math.hypot(dx, dy);
  if (dist < 1e-4) {
    dx = 0;
    dy = 1;
    dist = 1e-4;
  }

  const minD = Math.abs(l1 - l2) + 0.5;
  const maxD = Math.max(minD + 0.5, l1 + l2 - 0.5);
  const d = Math.max(minD, Math.min(maxD, dist));

  const ax = dx / dist;
  const ay = dy / dist;

  // Law of cosines: projection length `a` along axis and perpendicular height `h`
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const hSq = Math.max(0, l1 * l1 - a * a);
  const h = Math.sqrt(hSq);

  // Perpendicular vector
  const px = -ay * bendSign;
  const py = ax * bendSign;

  return {
    mid: [root[0] + ax * a + px * h, root[1] + ay * a + py * h],
    end: [root[0] + ax * d, root[1] + ay * d],
  };
}

/**
 * Exact analytical 2-bone IK in 3D world space (Three.js +Y up, +Z front, +X right).
 */
export function solve2BoneIK3D(
  root: Vec3,
  target: Vec3,
  l1: number,
  l2: number,
  poleDir: Vec3 = [0, 0, 1],
): IK3DResult {
  let dx = target[0] - root[0];
  let dy = target[1] - root[1];
  let dz = target[2] - root[2];
  let dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) {
    dx = 0;
    dy = -1;
    dz = 0;
    dist = 1e-4;
  }

  const minD = Math.abs(l1 - l2) + 0.015;
  const maxD = Math.max(minD + 0.005, l1 + l2 - 0.004);
  const d = Math.max(minD, Math.min(maxD, dist));

  const ax = dx / dist;
  const ay = dy / dist;
  const az = dz / dist;

  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const hSq = Math.max(0, l1 * l1 - a * a);
  const h = Math.sqrt(hSq);

  // Orthogonalize poleDir against axis
  const dot = poleDir[0] * ax + poleDir[1] * ay + poleDir[2] * az;
  let bx = poleDir[0] - ax * dot;
  let by = poleDir[1] - ay * dot;
  let bz = poleDir[2] - az * dot;
  let bLen = Math.hypot(bx, by, bz);

  if (bLen < 1e-4) {
    const fb: Vec3 = Math.abs(ay) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const fDot = fb[0] * ax + fb[1] * ay + fb[2] * az;
    bx = fb[0] - ax * fDot;
    by = fb[1] - ay * fDot;
    bz = fb[2] - az * fDot;
    bLen = Math.max(1e-4, Math.hypot(bx, by, bz));
  }
  bx /= bLen;
  by /= bLen;
  bz /= bLen;

  return {
    mid: [
      root[0] + ax * a + bx * h,
      root[1] + ay * a + by * h,
      root[2] + az * a + bz * h,
    ],
    end: [root[0] + ax * d, root[1] + ay * d, root[2] + az * d],
  };
}
