/**
 * Orientation maths for the 360° capture guide. Same frames as the server (livetranslate-api/app/stitch/geometry.py):
 *  - World: Z up (gravity), X/Y horizontal; the yaw reference is arbitrary.
 *  - Device (W3C): X right of the screen, Y up the screen, Z out of the screen. The back camera looks along -Z.
 *  - A rotation matrix M (row-major, 9 numbers) maps device vectors to world vectors: v_world = M · v_device.
 */

export type Vec3 = [number, number, number];
export type Mat3 = number[];

const RAD = Math.PI / 180;
export const BACK: Vec3 = [0, 0, -1];

export const mul = (m: Mat3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

/** Mᵀ · v: a world vector in the device frame. */
export const mulT = (m: Mat3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Angle (radians) between two directions. */
export const angleBetween = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, Math.max(-1, dot(norm(a), norm(b)))));

/** Angle (radians) of the rotation taking orientation a to orientation b. */
export function rotationAngle(a: Mat3, b: Mat3): number {
  let trace = 0;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) trace += a[k * 3 + i] * b[k * 3 + i];
  return Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2)));
}

/** deviceorientation angles (degrees) → device-to-world matrix, R = Rz(alpha) · Rx(beta) · Ry(gamma). */
export function eulerToMatrix(alpha: number, beta: number, gamma: number): Mat3 {
  const cz = Math.cos(alpha * RAD), sz = Math.sin(alpha * RAD);
  const cx = Math.cos(beta * RAD), sx = Math.sin(beta * RAD);
  const cy = Math.cos(gamma * RAD), sy = Math.sin(gamma * RAD);
  return [
    cz * cy - sz * sx * sy, -sz * cx, cz * sy + sz * sx * cy,
    sz * cy + cz * sx * sy, cz * cx, sz * sy - cz * sx * cy,
    -cx * sy, sx, cx * cy,
  ];
}

/** The same rotation as a quaternion [x, y, z, w] (the W3C spec's conversion). */
export function eulerToQuat(alpha: number, beta: number, gamma: number): [number, number, number, number] {
  const x = (beta * RAD) / 2, y = (gamma * RAD) / 2, z = (alpha * RAD) / 2;
  const cX = Math.cos(x), cY = Math.cos(y), cZ = Math.cos(z);
  const sX = Math.sin(x), sY = Math.sin(y), sZ = Math.sin(z);
  return [
    sX * cY * cZ - cX * sY * sZ,
    cX * sY * cZ + sX * cY * sZ,
    cX * cY * sZ + sX * sY * cZ,
    cX * cY * cZ - sX * sY * sZ,
  ];
}

/** Unit quaternion [x, y, z, w] (as OrientationSensor.quaternion gives it) → matrix. */
export function quatToMatrix(q: ArrayLike<number>): Mat3 {
  const [x, y, z, w] = [q[0], q[1], q[2], q[3]];
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}

/** World direction the back camera looks in. */
export const forward = (m: Mat3): Vec3 => mul(m, BACK);

/** Azimuth (radians) of a direction: atan2(x, y), so turning right increases it. */
export const azimuth = (v: Vec3) => Math.atan2(v[0], v[1]);

export const dirFromYawPitch = (yaw: number, pitch: number): Vec3 => [Math.cos(pitch) * Math.sin(yaw), Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch)];

/** How far (degrees) the phone is tilted sideways: the screen's X axis above or below the horizon. */
export const rollDeg = (m: Mat3) => Math.asin(Math.max(-1, Math.min(1, m[6]))) / RAD;

/** Focal length in pixels for a field of view across an image's long side. */
export const focalFromFov = (longSide: number, fovDeg: number) => longSide / 2 / Math.tan((fovDeg * RAD) / 2);

export interface Target {
  id: number;
  ring: number; // 0 = horizon, ±1… above/below, ±99 = straight up/down
  dir: Vec3;
}

export const OVERLAP = 0.3;

/**
 * The spots to photograph so neighbouring photos overlap by about 30%, for a portrait camera whose
 * long (vertical) side spans fovDeg and whose short side is `aspect` (short / long) of it.
 * Rings of photos at the horizon and above/below it, then one straight up and one straight down.
 * yaw0 turns the whole grid so the first spot is straight ahead.
 */
export function captureTargets(fovDeg: number, aspect: number, yaw0 = 0, overlap = OVERLAP): Target[] {
  const vfov = fovDeg;
  const hfov = (2 * Math.atan(aspect * Math.tan((vfov * RAD) / 2))) / RAD;
  const hstep = hfov * (1 - overlap);
  const vstep = vfov * (1 - overlap);
  // The highest ring must reach far enough up that the photo straight up overlaps it.
  const capReach = 90 - (hfov / 2) * (1 - overlap);
  const span = capReach - vfov / 2;
  const rings = span > 0 ? Math.ceil(span / vstep) : 0;
  const elevations = [0];
  for (let k = 1; k <= rings; k++) elevations.push((k * span) / rings, (-k * span) / rings);

  const out: Target[] = [];
  for (const el of elevations) {
    const count = Math.max(3, Math.ceil((360 * Math.cos(el * RAD)) / hstep));
    const ring = Math.round((el / (span || 1)) * rings) || 0;
    const offset = Math.abs(ring) % 2 ? 180 / count : 0; // stagger alternate rings
    for (let i = 0; i < count; i++) {
      out.push({ id: out.length, ring, dir: dirFromYawPitch(yaw0 + ((i * 360) / count + offset) * RAD, el * RAD) });
    }
  }
  out.push({ id: out.length, ring: 99, dir: [0, 0, 1] });
  out.push({ id: out.length, ring: -99, dir: [0, 0, -1] });
  return out;
}

/** Screen position of a world direction for a camera view (centre cx, cy; focal f in screen px). */
export function projectToScreen(m: Mat3, dir: Vec3, f: number, cx: number, cy: number): { x: number; y: number; front: boolean; dx: number; dy: number } {
  const d = mulT(m, dir);
  const z = -d[2];
  const front = z > 1e-3;
  return { x: cx + (f * d[0]) / (front ? z : 1), y: cy - (f * d[1]) / (front ? z : 1), front, dx: d[0], dy: -d[1] };
}

/** The uncaptured target closest to where the camera points. */
export function nearestTarget(m: Mat3, targets: Target[], done: ReadonlySet<number>): { target: Target; angle: number } | null {
  const fwd = forward(m);
  let best: { target: Target; angle: number } | null = null;
  for (const t of targets) {
    if (done.has(t.id)) continue;
    const angle = angleBetween(fwd, t.dir);
    if (!best || angle < best.angle) best = { target: t, angle };
  }
  return best;
}
