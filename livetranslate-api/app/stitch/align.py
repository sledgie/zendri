"""Aligning the photos: which ones overlap, and the robust least-squares fit (NumPy only)."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from . import geometry as g

FOV_RANGE = (30.0, 120.0)


@dataclass
class Pair:
    i: int
    j: int
    pi: np.ndarray  # N x 2 pixel coordinates in photo i (render scale)
    pj: np.ndarray


def candidate_pairs(rotations: list[np.ndarray], fov_deg: float) -> list[tuple[int, int]]:
    """Pairs whose sensor directions are close enough that the photos could overlap."""
    limit = math.radians(min(fov_deg * 1.1, 120.0))
    fwd = [g.forward(r) for r in rotations]
    return [
        (i, j)
        for i in range(len(fwd))
        for j in range(i + 1, len(fwd))
        if g.angle_between(fwd[i], fwd[j]) < limit
    ]



def _hats(v: np.ndarray) -> np.ndarray:
    """Skew-symmetric matrices for N vectors: N x 3 x 3."""
    out = np.zeros((len(v), 3, 3))
    out[:, 0, 1], out[:, 0, 2] = -v[:, 2], v[:, 1]
    out[:, 1, 0], out[:, 1, 2] = v[:, 2], -v[:, 0]
    out[:, 2, 0], out[:, 2, 1] = -v[:, 1], v[:, 0]
    return out


def refine(
    rotations0: list[np.ndarray],
    f0: float,
    cx: float,
    cy: float,
    long_side: int,
    pairs: list[Pair],
    *,
    prior_deg: float = 3.0,
    focal_prior: float = 0.3,
    huber_px: float = 2.0,
    max_iter: int = 40,
) -> tuple[list[np.ndarray], float]:
    """Levenberg–Marquardt over every rotation (left-multiplied corrections) and log focal length.

    Residual of a match: f * (R_i ray_i - R_j ray_j), about the pixel distance between where the
    two photos put the point (robust Huber loss). Priors: each rotation stays near its sensor
    rotation (sigma prior_deg), the focal length near the guess (sigma focal_prior in log space).
    """
    n = len(rotations0)
    p = 3 * n + 1
    sig_p2 = math.radians(prior_deg) ** 2
    sig_f2 = focal_prior**2
    s0 = math.log(f0)
    s_lo = math.log(g.focal_from_fov(long_side, FOV_RANGE[1]))
    s_hi = math.log(g.focal_from_fov(long_side, FOV_RANGE[0]))
    rays_i = [lambda f, pr=pr: g.pixel_rays(pr.pi, f, cx, cy) for pr in pairs]
    rays_j = [lambda f, pr=pr: g.pixel_rays(pr.pj, f, cx, cy) for pr in pairs]

    def terms(rots: list[np.ndarray], f: float):
        for k, pr in enumerate(pairs):
            ni = rays_i[k](f) @ rots[pr.i].T
            nj = rays_j[k](f) @ rots[pr.j].T
            yield pr, ni, nj, f * (ni - nj)

    def cost(rots: list[np.ndarray], s: float) -> float:
        total = 0.0
        for _, _, _, r in terms(rots, math.exp(s)):
            x = np.linalg.norm(r, axis=1)
            total += float(np.sum(np.where(x <= huber_px, x * x, 2 * huber_px * x - huber_px**2)))
        for rot, rot0 in zip(rots, rotations0):
            total += float(np.sum(g.log_so3(rot @ rot0.T) ** 2)) / sig_p2
        return total + (s - s0) ** 2 / sig_f2

    rots = [r.copy() for r in rotations0]
    s = s0
    lam = 1e-3
    current = cost(rots, s)
    for _ in range(max_iter):
        f = math.exp(s)
        eps = 1e-5
        h = np.zeros((p, p))
        grad = np.zeros(p)
        c = p - 1
        for (pr, ni, nj, r), (_, _, _, r_eps) in zip(terms(rots, f), terms(rots, f * math.exp(eps))):
            x = np.linalg.norm(r, axis=1)
            w = np.where(x <= huber_px, 1.0, huber_px / np.maximum(x, 1e-12))
            ji = -f * _hats(ni)
            jj = f * _hats(nj)
            jf = (r_eps - r) / eps
            a, b = slice(3 * pr.i, 3 * pr.i + 3), slice(3 * pr.j, 3 * pr.j + 3)
            h[a, a] += np.einsum("k,kxa,kxb->ab", w, ji, ji)
            h[b, b] += np.einsum("k,kxa,kxb->ab", w, jj, jj)
            hab = np.einsum("k,kxa,kxb->ab", w, ji, jj)
            h[a, b] += hab
            h[b, a] += hab.T
            haf = np.einsum("k,kxa,kx->a", w, ji, jf)
            hbf = np.einsum("k,kxa,kx->a", w, jj, jf)
            h[a, c] += haf
            h[c, a] += haf
            h[b, c] += hbf
            h[c, b] += hbf
            h[c, c] += float(np.einsum("k,kx,kx->", w, jf, jf))
            grad[a] += np.einsum("k,kxa,kx->a", w, ji, r)
            grad[b] += np.einsum("k,kxa,kx->a", w, jj, r)
            grad[c] += float(np.einsum("k,kx,kx->", w, jf, r))
        for i, (rot, rot0) in enumerate(zip(rots, rotations0)):
            a = slice(3 * i, 3 * i + 3)
            h[a, a] += np.eye(3) / sig_p2
            grad[a] += g.log_so3(rot @ rot0.T) / sig_p2
        h[c, c] += 1 / sig_f2
        grad[c] += (s - s0) / sig_f2

        improved = False
        for _ in range(12):
            delta = np.linalg.solve(h + lam * np.diag(np.diag(h)) + 1e-9 * np.eye(p), -grad)
            new_rots = [g.exp_so3(delta[3 * i : 3 * i + 3]) @ rots[i] for i in range(n)]
            new_s = min(s_hi, max(s_lo, s + float(delta[-1])))
            new_cost = cost(new_rots, new_s)
            if new_cost < current:
                gain = (current - new_cost) / max(current, 1e-12)
                rots, s, current = new_rots, new_s, new_cost
                lam = max(lam / 3, 1e-9)
                improved = True
                break
            lam *= 10
        if not improved or gain < 1e-7 or np.max(np.abs(delta)) < 1e-8:
            break
    return [g.orthonormalize(r) for r in rots], math.exp(s)


def pair_error(pr: Pair, rots: list[np.ndarray], f: float, cx: float, cy: float) -> float:
    """Median distance (px) between where the two photos put their matched points."""
    ni = g.pixel_rays(pr.pi, f, cx, cy) @ rots[pr.i].T
    nj = g.pixel_rays(pr.pj, f, cx, cy) @ rots[pr.j].T
    return float(np.median(f * np.linalg.norm(ni - nj, axis=1)))
