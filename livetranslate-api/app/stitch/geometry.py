"""Camera and panorama geometry for the 360° stitcher (NumPy only).

Frames
  World:  Z up, X and Y horizontal. The phone's orientation sensor fixes Z with gravity; its yaw
          reference is arbitrary, so the panorama is centred on the first shot instead.
  Device: the W3C device frame. X to the right of the screen, Y up the screen, Z out of the screen.
          The back camera looks along -Z.
  Image:  pixel u to the right (device +X), v down (device -Y), pixel centres at integers, so the
          principal point is ((w - 1) / 2, (h - 1) / 2).

A shot's rotation R maps device vectors to world vectors: v_world = R @ v_device.

Equirectangular output, W x H with W = 2H: column x holds azimuth yaw0 + (x + 0.5) / W * 2π - π
(azimuth = atan2(X, Y), so turning right moves right in the picture) and row y holds elevation
π/2 - (y + 0.5) / H * π.
"""

from __future__ import annotations

import math

import numpy as np

BACK = np.array([0.0, 0.0, -1.0])


def hat(w: np.ndarray) -> np.ndarray:
    x, y, z = w
    return np.array([[0.0, -z, y], [z, 0.0, -x], [-y, x, 0.0]])


def exp_so3(w: np.ndarray) -> np.ndarray:
    """Rotation matrix for a rotation vector (Rodrigues)."""
    theta = float(np.linalg.norm(w))
    if theta < 1e-12:
        return np.eye(3) + hat(w)
    k = hat(np.asarray(w, dtype=float) / theta)
    return np.eye(3) + math.sin(theta) * k + (1 - math.cos(theta)) * (k @ k)


def log_so3(r: np.ndarray) -> np.ndarray:
    """Rotation vector for a rotation matrix."""
    cos = min(1.0, max(-1.0, (np.trace(r) - 1) / 2))
    theta = math.acos(cos)
    v = np.array([r[2, 1] - r[1, 2], r[0, 2] - r[2, 0], r[1, 0] - r[0, 1]])
    if theta < 1e-6:
        return v / 2
    if math.pi - theta < 1e-4:
        # Near 180°: take the axis from the symmetric part.
        m = (r + np.eye(3)) / 2
        axis = m[np.argmax(np.diag(m))]
        axis = axis / np.linalg.norm(axis)
        return axis * theta
    return v * (theta / (2 * math.sin(theta)))


def orthonormalize(r: np.ndarray) -> np.ndarray:
    u, _, vt = np.linalg.svd(r)
    out = u @ vt
    if np.linalg.det(out) < 0:
        u[:, -1] *= -1
        out = u @ vt
    return out


def angle_between(a: np.ndarray, b: np.ndarray) -> float:
    """Angle in radians between two direction vectors."""
    c = float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b)))
    return math.acos(min(1.0, max(-1.0, c)))


def forward(r: np.ndarray) -> np.ndarray:
    """World direction the back camera looks in."""
    return r @ BACK


def azimuth(d: np.ndarray) -> float:
    return math.atan2(float(d[0]), float(d[1]))


def focal_from_fov(long_side: int, fov_deg: float) -> float:
    """Focal length in pixels for a field of view measured across the image's long side."""
    return (long_side / 2) / math.tan(math.radians(fov_deg) / 2)


def fov_from_focal(long_side: int, focal: float) -> float:
    return math.degrees(2 * math.atan((long_side / 2) / focal))


def pixel_rays(pts: np.ndarray, f: float, cx: float, cy: float) -> np.ndarray:
    """Unit rays in the device frame for pixel coordinates pts (N x 2)."""
    pts = np.asarray(pts, dtype=np.float64)
    v = np.stack([pts[:, 0] - cx, -(pts[:, 1] - cy), np.full(len(pts), -f)], axis=1)
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def project(rays: np.ndarray, f: float, cx: float, cy: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Pixel coordinates of device-frame rays (..., 3). Rays behind the camera are marked invalid."""
    z = -rays[..., 2]
    valid = z > 1e-6
    zs = np.where(valid, z, 1.0)
    u = cx + f * rays[..., 0] / zs
    v = cy - f * rays[..., 1] / zs
    return u, v, valid


def equirect_dirs(width: int, rows: np.ndarray, cols: np.ndarray, yaw0: float, dtype=np.float32) -> np.ndarray:
    """World directions (len(rows) x len(cols) x 3) for pixels of a width x width/2 panorama."""
    height = width // 2
    az = yaw0 + (cols.astype(np.float64) + 0.5) / width * (2 * math.pi) - math.pi
    el = math.pi / 2 - (rows.astype(np.float64) + 0.5) / height * math.pi
    ce, se = np.cos(el)[:, None], np.sin(el)[:, None]
    out = np.empty((len(rows), len(cols), 3), dtype=dtype)
    out[..., 0] = ce * np.sin(az)[None, :]
    out[..., 1] = ce * np.cos(az)[None, :]
    out[..., 2] = se
    return out


def dir_to_equirect(d: np.ndarray, width: int, yaw0: float) -> tuple[np.ndarray, np.ndarray]:
    """Continuous pixel coordinates (x, y) in a width x width/2 panorama for world directions (..., 3)."""
    height = width // 2
    d = d / np.linalg.norm(d, axis=-1, keepdims=True)
    az = np.arctan2(d[..., 0], d[..., 1]) - yaw0
    az = (az + math.pi) % (2 * math.pi)
    el = np.arcsin(np.clip(d[..., 2], -1, 1))
    return az / (2 * math.pi) * width - 0.5, (math.pi / 2 - el) / math.pi * height - 0.5


def circular_runs(present: np.ndarray) -> list[tuple[int, int]]:
    """[start, end) runs of True in a 1-D array that wraps around (a run may have end > len)."""
    n = len(present)
    if present.all():
        return [(0, n)]
    if not present.any():
        return []
    start = int(np.argmin(present))  # a False position: runs never cross it
    rolled = np.roll(present, -start)
    runs: list[tuple[int, int]] = []
    i = 0
    while i < n:
        if rolled[i]:
            j = i
            while j < n and rolled[j]:
                j += 1
            runs.append((i + start, j + start))
            i = j
        else:
            i += 1
    return [(a - n, b - n) if a >= n else (a, b) for a, b in runs]
