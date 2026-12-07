"""Stitches guided phone shots into a 360° equirectangular JPEG.

Each shot arrives with the phone's rotation at capture time (see geometry.py for the frames).
The sensors place every photo to within a few degrees, which is enough to know which photos
overlap but not enough for clean seams, so:

  1. Load: decode, check all photos share one shape, scale to the size the output needs.
  2. Features: SIFT on each photo.
  3. Match: only pairs the sensors say overlap; RANSAC homography (a rotating camera maps
     overlapping photos by a homography); drop pairs that disagree with the sensors.
  4. Align: robust least squares over every photo's rotation and the shared focal length,
     with a weak prior pulling each photo towards its sensor rotation. The prior keeps photos
     with no matches (blank sky, walls) where the sensors put them and keeps the horizon level.
  5. Exposure: one gain per photo and colour channel from the colours at matched points.
  6. Render: the panorama is built in horizontal strips. Each photo is split into a low band
     (blurred) blended smoothly across overlaps and a high band (detail) taken from the single
     best photo at each pixel, so overlaps neither show a hard seam nor ghost.
  7. Gaps that no photo covered are filled from the surrounding colours.
  8. JPEG with Google's GPano XMP, so Google Photos, Facebook and other viewers treat it as 360°.
"""

from __future__ import annotations

import logging
import math
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

import cv2
import numpy as np

from . import geometry as g
from .align import Pair, candidate_pairs, pair_error, refine
from .xmp import add_xmp, gpano_xmp

log = logging.getLogger("stitch")

Progress = Callable[[float, str], None]

FEATURE_LONG = 1100  # long side (px) features are detected at
MIN_INLIERS = 16
MAX_MATCHES_PER_PAIR = 150
SENSOR_TOLERANCE_DEG = 20.0  # a pair whose matches disagree with the sensors by more is a false match
LOW_RES = (128, 256)  # rows, cols of the grid used to find where each photo lands
JPEG_QUALITY = 92
PREVIEW_WIDTH = 2048


class StitchError(Exception):
    """A problem with the photos the person can act on; the message is shown to them."""


@dataclass
class Shot:
    index: int
    rotation: np.ndarray  # 3x3, device -> world
    path: Path


@dataclass
class Result:
    width: int
    height: int
    shots: int
    aligned: int
    fov_deg: float
    coverage: float
    warnings: list[str] = field(default_factory=list)


# ───────────────────────────── 1. Load ─────────────────────────────


def render_long_side(width: int, fov_deg: float) -> int:
    """Long side (px) the photos need so they're as sharp as the panorama, with a little margin."""
    return int(min(2400, max(640, math.ceil(width / 360 * fov_deg * 1.15))))


def load_images(shots: list[Shot], long_side: int) -> list[np.ndarray]:
    images: list[np.ndarray] = []
    size: tuple[int, int] | None = None
    for n, shot in enumerate(shots, 1):
        img = cv2.imdecode(np.fromfile(str(shot.path), dtype=np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            raise StitchError(f"Photo {n} could not be read.")
        h, w = img.shape[:2]
        if size is None:
            scale = min(1.0, long_side / max(w, h))
            size = (max(1, round(w * scale)), max(1, round(h * scale)))
        elif abs(w / h - size[0] / size[1]) > 0.02:
            raise StitchError("The photos have different shapes. Take them all in one session without rotating the phone to landscape.")
        if (w, h) != size:
            img = cv2.resize(img, size, interpolation=cv2.INTER_AREA)
        images.append(img)
    return images


# ───────────────────────────── 2–3. Features and matching ─────────────────────────────


def detect_features(images: list[np.ndarray]) -> list[tuple[np.ndarray, np.ndarray | None]]:
    sift = cv2.SIFT_create(nfeatures=2500)
    out = []
    for img in images:
        h, w = img.shape[:2]
        s = min(1.0, FEATURE_LONG / max(w, h))
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        if s < 1:
            gray = cv2.resize(gray, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
        kps, desc = sift.detectAndCompute(gray, None)
        pts = (np.array([k.pt for k in kps], dtype=np.float64).reshape(-1, 2) + 0.5) / s - 0.5
        out.append((pts, desc))
    return out


def match_pair(
    a: tuple[np.ndarray, np.ndarray | None],
    b: tuple[np.ndarray, np.ndarray | None],
    ri: np.ndarray,
    rj: np.ndarray,
    f: float,
    cx: float,
    cy: float,
    long_side: int,
    rng: np.random.Generator,
) -> tuple[np.ndarray, np.ndarray] | None:
    (pts_a, desc_a), (pts_b, desc_b) = a, b
    if desc_a is None or desc_b is None or len(desc_a) < MIN_INLIERS or len(desc_b) < MIN_INLIERS:
        return None
    knn = cv2.BFMatcher(cv2.NORM_L2).knnMatch(desc_a, desc_b, k=2)
    good = [p[0] for p in knn if len(p) == 2 and p[0].distance < 0.75 * p[1].distance]
    if len(good) < MIN_INLIERS:
        return None
    pi = pts_a[[m.queryIdx for m in good]]
    pj = pts_b[[m.trainIdx for m in good]]
    _, mask = cv2.findHomography(pi, pj, cv2.RANSAC, max(2.0, 0.003 * long_side))
    if mask is None:
        return None
    keep = mask.ravel().astype(bool)
    if keep.sum() < MIN_INLIERS:
        return None
    pi, pj = pi[keep], pj[keep]
    # The sensors are off by a few degrees at most; a pair far from them is repeated texture.
    ni = g.pixel_rays(pi, f, cx, cy) @ ri.T
    nj = g.pixel_rays(pj, f, cx, cy) @ rj.T
    disagreement = np.degrees(np.arccos(np.clip(np.sum(ni * nj, axis=1), -1, 1)))
    if np.median(disagreement) > SENSOR_TOLERANCE_DEG:
        return None
    if len(pi) > MAX_MATCHES_PER_PAIR:
        pick = rng.choice(len(pi), MAX_MATCHES_PER_PAIR, replace=False)
        pi, pj = pi[pick], pj[pick]
    return pi, pj


# ───────────────────────────── 5. Exposure ─────────────────────────────


def exposure_gains(images: list[np.ndarray], pairs: list[Pair], sigma_n: float = 10.0, sigma_g: float = 0.1) -> np.ndarray:
    """Per photo and channel gains (N x 3) that make overlaps match, staying near 1 (OpenCV's gain model)."""
    n = len(images)
    blurred = [cv2.blur(img, (7, 7)).astype(np.float64) for img in images]

    def sample(i: int, pts: np.ndarray) -> np.ndarray:
        h, w = images[i].shape[:2]
        x = np.clip(np.round(pts[:, 0]).astype(int), 0, w - 1)
        y = np.clip(np.round(pts[:, 1]).astype(int), 0, h - 1)
        return blurred[i][y, x].mean(axis=0)

    gains = np.ones((n, 3))
    for ch in range(3):
        a = np.zeros((n, n))
        b = np.zeros(n)
        for pr in pairs:
            m = len(pr.pi)
            iij, iji = sample(pr.i, pr.pi)[ch], sample(pr.j, pr.pj)[ch]
            a[pr.i, pr.i] += m * (iij * iij / sigma_n**2 + 1 / sigma_g**2)
            a[pr.j, pr.j] += m * (iji * iji / sigma_n**2 + 1 / sigma_g**2)
            a[pr.i, pr.j] -= m * iij * iji / sigma_n**2
            a[pr.j, pr.i] -= m * iij * iji / sigma_n**2
            b[pr.i] += m / sigma_g**2
            b[pr.j] += m / sigma_g**2
        for i in range(n):
            if a[i, i] == 0:
                a[i, i], b[i] = 1.0, 1.0
        gains[:, ch] = np.clip(np.linalg.solve(a, b), 0.5, 2.0)
    return gains


# ───────────────────────────── 6–7. Render ─────────────────────────────


def footprints(rots: list[np.ndarray], f: float, w: int, h: int, yaw0: float) -> list[np.ndarray]:
    """Low-resolution mask per photo of where it lands in the panorama (slightly enlarged)."""
    rows, cols = LOW_RES
    dirs = g.equirect_dirs(cols, np.arange(rows), np.arange(cols), yaw0, dtype=np.float64)
    cx, cy = (w - 1) / 2, (h - 1) / 2
    out = []
    for rot in rots:
        u, v, valid = g.project(dirs @ rot, f, cx, cy)
        m = valid & (u >= -1) & (u <= w) & (v >= -1) & (v <= h)
        grown = m.copy()
        for _ in range(2):
            grown = grown | np.roll(grown, 1, 1) | np.roll(grown, -1, 1)
            grown[1:] |= grown[:-1].copy()
            grown[:-1] |= grown[1:].copy()
        out.append(grown)
    return out


def render(
    images: list[np.ndarray],
    rots: list[np.ndarray],
    f: float,
    width: int,
    yaw0: float,
    progress: Callable[[float], None] = lambda _x: None,
) -> tuple[np.ndarray, np.ndarray]:
    """Equirectangular panorama (H x W x 3 uint8) and the mask of pixels a photo covered."""
    height = width // 2
    h, w = images[0].shape[:2]
    cx, cy = (w - 1) / 2, (h - 1) / 2
    low_scale = 0.25
    sw, sh = max(2, round(w * low_scale)), max(2, round(h * low_scale))
    sigma = max(1.0, 0.012 * max(w, h) * low_scale)
    lows = [cv2.GaussianBlur(cv2.resize(img, (sw, sh), interpolation=cv2.INTER_AREA).astype(np.float32), (0, 0), sigma) for img in images]
    fps = footprints(rots, f, w, h, yaw0)
    rows_lo, cols_lo = LOW_RES
    rots32 = [r.astype(np.float32) for r in rots]

    pano = np.zeros((height, width, 3), dtype=np.uint8)
    covered = np.zeros((height, width), dtype=bool)
    strip = max(8, min(height, 1_000_000 // width))
    for y0 in range(0, height, strip):
        y1 = min(height, y0 + strip)
        ly0 = y0 * rows_lo // height
        ly1 = max(ly0 + 1, -(-y1 * rows_lo // height))
        rows = np.arange(y0, y1)
        low_acc = np.zeros((y1 - y0, width, 3), np.float32)
        wsum = np.zeros((y1 - y0, width), np.float32)
        best = np.zeros((y1 - y0, width), np.float32)
        high = np.zeros((y1 - y0, width, 3), np.float32)
        for k, fp in enumerate(fps):
            present = fp[ly0:ly1].any(axis=0)
            for a, b in g.circular_runs(present):
                x0, x1 = a * width // cols_lo, -(-b * width // cols_lo)
                cols = np.arange(x0, x1) % width
                dirs = g.equirect_dirs(width, rows, cols, yaw0)
                u, v, valid = g.project(dirs @ rots32[k], f, cx, cy)
                inside = valid & (u >= 0) & (u <= w - 1) & (v >= 0) & (v <= h - 1)
                if not inside.any():
                    continue
                u = np.where(inside, u, -10).astype(np.float32)
                v = np.where(inside, v, -10).astype(np.float32)
                wt = np.clip(1 - np.abs(2 * u / (w - 1) - 1), 0, 1) * np.clip(1 - np.abs(2 * v / (h - 1) - 1), 0, 1)
                wt = np.where(inside, wt, 0).astype(np.float32)
                full = cv2.remap(images[k], u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
                us = (u + 0.5) * (sw / w) - 0.5
                vs = (v + 0.5) * (sh / h) - 0.5
                low = cv2.remap(lows[k], us, vs, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                # Scatter into the strip (columns may wrap past the right edge).
                low_acc[:, cols] += low * wt[..., None]
                wsum[:, cols] += wt
                take = wt > best[:, cols]
                hb = high[:, cols]
                hb[take] = (full - low)[take]
                high[:, cols] = hb
                bb = best[:, cols]
                bb[take] = wt[take]
                best[:, cols] = bb
        has = wsum > 0
        out = np.where(has[..., None], low_acc / np.maximum(wsum, 1e-6)[..., None] + high, 0)
        pano[y0:y1] = np.clip(out, 0, 255).astype(np.uint8)
        covered[y0:y1] = has
        progress(y1 / height)
    return pano, covered


def coverage(covered: np.ndarray) -> float:
    """Share of the sphere covered (rows weighted by their true area)."""
    height = covered.shape[0]
    weights = np.cos((np.arange(height) + 0.5) / height * math.pi - math.pi / 2)
    return float(np.sum(covered.mean(axis=1) * weights) / np.sum(weights))


def fill_gaps(pano: np.ndarray, covered: np.ndarray) -> np.ndarray:
    """Fill uncovered pixels (e.g. the floor below the phone) from the surrounding colours."""
    if covered.all():
        return pano
    height, width = covered.shape
    small_w = min(1024, width)
    small_h = small_w // 2
    small = cv2.resize(pano, (small_w, small_h), interpolation=cv2.INTER_AREA)
    hole = cv2.resize((~covered).astype(np.uint8) * 255, (small_w, small_h), interpolation=cv2.INTER_NEAREST)
    hole = cv2.dilate(hole, np.ones((3, 3), np.uint8))
    filled = cv2.inpaint(small, hole, 9, cv2.INPAINT_TELEA)
    filled = cv2.GaussianBlur(filled, (0, 0), 3)
    big = cv2.resize(filled, (width, height), interpolation=cv2.INTER_LINEAR)
    out = pano.copy()
    out[~covered] = big[~covered]
    return out


# ───────────────────────────── 8. Output ─────────────────────────────


def encode_jpeg(img: np.ndarray, quality: int) -> bytes:
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not ok:
        raise RuntimeError("JPEG encoding failed")
    return buf.tobytes()


# ───────────────────────────── Everything ─────────────────────────────


def stitch(shots: list[Shot], *, fov_deg: float, width: int, out_dir: Path, progress: Progress = lambda _p, _s: None) -> Result:
    """Writes out_dir/pano.jpg (full size, with GPano XMP) and out_dir/preview.jpg."""
    if len(shots) < 2:
        raise StitchError("Take at least two photos.")
    shots = sorted(shots, key=lambda s: s.index)
    cv2.setNumThreads(max(1, (os.cpu_count() or 2) // 2))
    n = len(shots)

    progress(0.02, "Loading photos")
    long_side = render_long_side(width, fov_deg)
    images = load_images(shots, long_side)
    h, w = images[0].shape[:2]
    long_side = max(w, h)
    cx, cy = (w - 1) / 2, (h - 1) / 2
    f0 = g.focal_from_fov(long_side, fov_deg)
    sensor = [s.rotation for s in shots]

    progress(0.05, "Finding details in each photo")
    feats = []
    for k, img in enumerate(images):
        feats.extend(detect_features([img]))
        progress(0.05 + 0.25 * (k + 1) / n, "Finding details in each photo")

    progress(0.3, "Matching neighbouring photos")
    rng = np.random.default_rng(360)
    cands = candidate_pairs(sensor, fov_deg)
    pairs: list[Pair] = []
    for k, (i, j) in enumerate(cands):
        m = match_pair(feats[i], feats[j], sensor[i], sensor[j], f0, cx, cy, long_side, rng)
        if m is not None:
            pairs.append(Pair(i, j, *m))
        progress(0.3 + 0.2 * (k + 1) / max(1, len(cands)), "Matching neighbouring photos")
    log.info("stitch: %d photos, %d candidate pairs, %d matched", n, len(cands), len(pairs))

    progress(0.5, "Aligning")
    rots, f = refine(sensor, f0, cx, cy, long_side, pairs)
    tolerance = max(4.0, 0.004 * long_side)
    bad = [pr for pr in pairs if pair_error(pr, rots, f, cx, cy) > tolerance]
    if bad:
        log.info("stitch: dropping %d inconsistent pairs and re-aligning", len(bad))
        pairs = [pr for pr in pairs if pr not in bad]
        rots, f = refine(sensor, f0, cx, cy, long_side, pairs)
    matched = {pr.i for pr in pairs} | {pr.j for pr in pairs}

    progress(0.6, "Balancing exposure")
    gains = exposure_gains(images, pairs)
    images = [np.clip(img.astype(np.float32) * gains[k].astype(np.float32), 0, 255).astype(np.uint8) for k, img in enumerate(images)]

    progress(0.62, "Blending the panorama")
    yaw0 = g.azimuth(g.forward(rots[0]))
    pano, covered = render(images, rots, f, width, yaw0, lambda x: progress(0.62 + 0.3 * x, "Blending the panorama"))
    cover = coverage(covered)

    progress(0.93, "Saving")
    pano = fill_gaps(pano, covered)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "pano.jpg").write_bytes(add_xmp(encode_jpeg(pano, JPEG_QUALITY), gpano_xmp(width, width // 2)))
    preview = cv2.resize(pano, (PREVIEW_WIDTH, PREVIEW_WIDTH // 2), interpolation=cv2.INTER_AREA) if width > PREVIEW_WIDTH else pano
    (out_dir / "preview.jpg").write_bytes(encode_jpeg(preview, 85))

    warnings = []
    if len(matched) < n:
        k = n - len(matched)
        many = k > 1
        warnings.append(
            f"{k} photo{'s' if many else ''} had nothing to match with {'their' if many else 'its'} neighbours "
            f"(plain sky, walls or ceilings) and {'were' if many else 'was'} placed by the motion sensor alone, so seams may show there."
        )
    if cover < 0.985:
        warnings.append(f"{round((1 - cover) * 100)}% of the sphere wasn't photographed and was filled in.")
    progress(1.0, "Done")
    return Result(
        width=width,
        height=width // 2,
        shots=n,
        aligned=len(matched),
        fov_deg=round(g.fov_from_focal(long_side, f), 1),
        coverage=round(cover, 4),
        warnings=warnings,
    )
