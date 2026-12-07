import { describe, expect, it } from "vitest";
import {
  angleBetween,
  azimuth,
  captureTargets,
  eulerToMatrix,
  eulerToQuat,
  focalFromFov,
  forward,
  mul,
  nearestTarget,
  projectToScreen,
  quatToMatrix,
  rollDeg,
  rotationAngle,
  type Mat3,
} from "../../src/stitch360/lib/math";

const DEG = Math.PI / 180;
const close = (a: number[], b: number[], eps = 1e-9) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], -Math.log10(eps)));

describe("orientation frames", () => {
  it("matches the W3C deviceorientation convention", () => {
    // Upright phone facing the yaw reference: alpha 0, beta 90, gamma 0.
    const m = eulerToMatrix(0, 90, 0);
    close(forward(m), [0, 1, 0]);
    close(mul(m, [0, 1, 0]), [0, 0, 1]); // top of the phone points up
    // Flat on a table, screen up: the back camera looks down.
    close(forward(eulerToMatrix(0, 0, 0)), [0, 0, -1]);
    // Turning left (alpha grows) moves the view towards -X: azimuth decreases.
    expect(azimuth(forward(eulerToMatrix(30, 90, 0)))).toBeCloseTo(-30 * DEG, 9);
  });

  it("gives the same rotation from Euler angles and from the sensor quaternion", () => {
    for (const [a, b, g] of [
      [0, 90, 0],
      [37, 81, -12],
      [200, -20, 60],
      [310, 150, -80],
    ]) {
      close(quatToMatrix(eulerToQuat(a, b, g)), eulerToMatrix(a, b, g));
    }
  });

  it("measures roll and rotation angles", () => {
    expect(rollDeg(eulerToMatrix(0, 90, 0))).toBeCloseTo(0, 9);
    // Tilt an upright phone sideways: rotate it about its own camera axis (device Z).
    const up = eulerToMatrix(0, 90, 0);
    const c = Math.cos(20 * DEG), s = Math.sin(20 * DEG);
    const rz = [c, -s, 0, s, c, 0, 0, 0, 1];
    const tilted = Array.from({ length: 9 }, (_, k) => {
      const [i, j] = [Math.floor(k / 3), k % 3];
      return up[i * 3] * rz[j] + up[i * 3 + 1] * rz[3 + j] + up[i * 3 + 2] * rz[6 + j];
    });
    expect(rollDeg(tilted)).toBeCloseTo(20, 6);
    close(forward(tilted), forward(up)); // still looking the same way
    expect(rotationAngle(eulerToMatrix(10, 90, 0), eulerToMatrix(25, 90, 0)) / DEG).toBeCloseTo(15, 6);
  });
});

describe("capture targets", () => {
  const targets = captureTargets(65, 3 / 4, 0);

  it("covers the sphere with rings plus straight up and down", () => {
    expect(targets.length).toBeGreaterThan(20);
    expect(targets.length).toBeLessThan(40);
    expect(targets.filter((t) => t.ring === 99)).toHaveLength(1);
    expect(targets.filter((t) => t.ring === -99)).toHaveLength(1);
    expect(targets[0].dir[1]).toBeCloseTo(1, 9); // first spot straight ahead
    // Every direction on the sphere is near some target (≤ about a photo's half-diagonal).
    for (let i = 0; i < 2000; i++) {
      const z = 2 * ((i + 0.5) / 2000) - 1;
      const r = Math.sqrt(1 - z * z);
      const a = i * 2.399963;
      const d: [number, number, number] = [r * Math.cos(a), r * Math.sin(a), z];
      const nearest = Math.min(...targets.map((t) => angleBetween(d, t.dir)));
      expect(nearest / DEG).toBeLessThan(32);
    }
  });

  it("neighbours on a ring overlap", () => {
    const horizon = targets.filter((t) => t.ring === 0);
    const hfov = 2 * Math.atan((3 / 4) * Math.tan((65 / 2) * DEG));
    const spacing = angleBetween(horizon[0].dir, horizon[1].dir);
    expect(spacing).toBeLessThan(hfov * 0.75);
  });

  it("follows the starting direction", () => {
    const turned = captureTargets(65, 3 / 4, 1.0);
    expect(azimuth(turned[0].dir)).toBeCloseTo(1.0, 9);
  });

  it("finds the closest spot still to photograph", () => {
    const m = eulerToMatrix(0, 90, 0);
    expect(nearestTarget(m, targets, new Set())!.target.id).toBe(0);
    const next = nearestTarget(m, targets, new Set([0]))!;
    expect(next.target.id).not.toBe(0);
    expect(nearestTarget(m, targets, new Set(targets.map((t) => t.id)))).toBeNull();
  });
});

describe("screen projection", () => {
  it("puts the view centre in the middle and turns right to the right", () => {
    const m: Mat3 = eulerToMatrix(0, 90, 0);
    const f = focalFromFov(1000, 60);
    const centre = projectToScreen(m, [0, 1, 0], f, 200, 400);
    expect(centre.front).toBe(true);
    expect(centre.x).toBeCloseTo(200, 9);
    expect(centre.y).toBeCloseTo(400, 9);
    const right = projectToScreen(m, [Math.sin(10 * DEG), Math.cos(10 * DEG), 0], f, 200, 400);
    expect(right.x).toBeGreaterThan(200);
    const up = projectToScreen(m, [0, Math.cos(10 * DEG), Math.sin(10 * DEG)], f, 200, 400);
    expect(up.y).toBeLessThan(400);
    expect(projectToScreen(m, [0, -1, 0], f, 200, 400).front).toBe(false);
  });
});
