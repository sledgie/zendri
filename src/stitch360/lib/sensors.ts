import { eulerToMatrix, quatToMatrix, type Mat3 } from "./math";

/**
 * The phone's orientation as a device-to-world matrix, as often as the sensors give it.
 *  - Chrome on Android: RelativeOrientationSensor (gyroscope + accelerometer, no compass jitter).
 *  - Everywhere else (Safari on iOS, Firefox…): the deviceorientation event.
 * iOS asks for motion permission, and only from a tap, so call requestMotionPermission() inside one.
 */

export interface OrientationFeed {
  stop(): void;
  kind: "sensor" | "event";
}

type PermissionFn = () => Promise<"granted" | "denied">;

/** Must run inside a click/tap handler (iOS). Resolves false only when the person refused. */
export async function requestMotionPermission(): Promise<boolean> {
  const request = (globalThis.DeviceOrientationEvent as unknown as { requestPermission?: PermissionFn } | undefined)?.requestPermission;
  if (!request) return true;
  try {
    return (await request()) === "granted";
  } catch {
    return false;
  }
}

interface SensorLike extends EventTarget {
  quaternion?: number[];
  start(): void;
  stop(): void;
}

function startSensor(onReading: (m: Mat3) => void): Promise<OrientationFeed> {
  const Ctor = (globalThis as unknown as { RelativeOrientationSensor?: new (o: object) => SensorLike }).RelativeOrientationSensor;
  if (!Ctor) return Promise.reject(new Error("no sensor"));
  return new Promise((resolve, reject) => {
    let sensor: SensorLike;
    try {
      sensor = new Ctor({ frequency: 60, referenceFrame: "device" });
    } catch (e) {
      reject(e);
      return;
    }
    let started = false;
    const timer = setTimeout(() => {
      if (!started) {
        sensor.stop();
        reject(new Error("sensor timeout"));
      }
    }, 1500);
    sensor.addEventListener("reading", () => {
      if (!sensor.quaternion) return;
      onReading(quatToMatrix(sensor.quaternion));
      if (!started) {
        started = true;
        clearTimeout(timer);
        resolve({ stop: () => sensor.stop(), kind: "sensor" });
      }
    });
    sensor.addEventListener("error", (e) => {
      clearTimeout(timer);
      if (!started) reject((e as unknown as { error?: Error }).error ?? new Error("sensor error"));
    });
    sensor.start();
  });
}

function startEvents(onReading: (m: Mat3) => void): Promise<OrientationFeed> {
  return new Promise((resolve, reject) => {
    let started = false;
    const handler = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return;
      onReading(eulerToMatrix(e.alpha, e.beta, e.gamma));
      if (!started) {
        started = true;
        clearTimeout(timer);
        resolve({ stop: () => window.removeEventListener("deviceorientation", handler), kind: "event" });
      }
    };
    const timer = setTimeout(() => {
      window.removeEventListener("deviceorientation", handler);
      reject(new Error("This device doesn't report its motion. Use a phone with a gyroscope."));
    }, 2000);
    window.addEventListener("deviceorientation", handler);
  });
}

export async function startOrientation(onReading: (m: Mat3) => void): Promise<OrientationFeed> {
  try {
    return await startSensor(onReading);
  } catch {
    return startEvents(onReading);
  }
}
