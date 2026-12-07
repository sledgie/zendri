"""360° stitching: geometry, alignment, XMP, the /api/stitch routes and (with OpenCV) a full stitch."""

from __future__ import annotations

import math
import time

import numpy as np
import pytest

from app.stitch import geometry as g
from app.stitch.align import Pair, candidate_pairs, pair_error, refine
from app.stitch.xmp import add_xmp, gpano_xmp

# ───────────────────────── helpers ─────────────────────────


def look(yaw_deg: float, pitch_deg: float) -> np.ndarray:
    """Device → world rotation of an upright portrait phone whose back camera looks at (yaw, pitch)."""
    y, p = math.radians(yaw_deg), math.radians(pitch_deg)
    fwd = np.array([math.cos(p) * math.sin(y), math.cos(p) * math.cos(y), math.sin(p)])
    right = np.array([math.cos(y), -math.sin(y), 0.0])
    up = np.cross(right, fwd)
    return np.stack([right, up, -fwd], axis=1)


def capture_grid() -> list[np.ndarray]:
    rots = [look(yaw, 0) for yaw in range(0, 360, 36)]
    rots += [look(yaw + 22, 42) for yaw in range(0, 360, 45)]
    rots += [look(yaw + 22, -42) for yaw in range(0, 360, 45)]
    return rots + [look(0, 90), look(0, -90)]


def angle_deg(a: np.ndarray, b: np.ndarray) -> float:
    return math.degrees(np.linalg.norm(g.log_so3(a @ b.T)))


def noisy(rots: list[np.ndarray], sigma_deg: float, rng: np.random.Generator) -> list[np.ndarray]:
    return [g.exp_so3(rng.normal(0, math.radians(sigma_deg), 3)) @ r for r in rots]


# ───────────────────────── geometry ─────────────────────────


def test_rotation_helpers_round_trip():
    rng = np.random.default_rng(1)
    for _ in range(50):
        w = rng.normal(size=3)
        w *= rng.uniform(0, 3) / np.linalg.norm(w)
        assert np.allclose(g.log_so3(g.exp_so3(w)), w, atol=1e-8)
    assert np.allclose(g.exp_so3(np.zeros(3)), np.eye(3))
    r = g.exp_so3(np.array([0.0, 0.0, math.pi - 1e-6]))
    assert np.allclose(g.exp_so3(g.log_so3(r)), r, atol=1e-6)


def test_upright_phone_looks_where_expected():
    # W3C deviceorientation alpha=0, beta=90, gamma=0: upright, back camera facing +Y.
    r = look(0, 0)
    assert np.allclose(g.forward(r), [0, 1, 0])
    assert np.allclose(r @ [0, 1, 0], [0, 0, 1])  # top of the phone points up
    assert math.isclose(g.azimuth(g.forward(look(90, 0))), math.pi / 2)


def test_pixels_rays_and_back():
    f, cx, cy = 800.0, 299.5, 399.5
    pts = np.array([[0, 0], [599, 799], [299.5, 399.5], [100, 700]], dtype=float)
    rays = g.pixel_rays(pts, f, cx, cy)
    assert np.allclose(rays[2], [0, 0, -1])
    assert rays[0, 0] < 0 and rays[0, 1] > 0  # top-left pixel: left and up
    u, v, valid = g.project(rays, f, cx, cy)
    assert valid.all() and np.allclose(np.stack([u, v], 1), pts)
    _, _, valid = g.project(np.array([[0, 0, 1.0]]), f, cx, cy)
    assert not valid[0]


def test_equirect_round_trip_and_layout():
    width, yaw0 = 512, 0.7
    rows, cols = np.arange(0, 256, 17), np.arange(0, 512, 23)
    d = g.equirect_dirs(width, rows, cols, yaw0, dtype=np.float64)
    x, y = g.dir_to_equirect(d, width, yaw0)
    assert np.allclose(x, cols[None, :]) and np.allclose(y, rows[:, None])
    centre = g.equirect_dirs(width, np.array([127.5]), np.array([255.5]), yaw0, dtype=np.float64)[0, 0]
    assert math.isclose(g.azimuth(centre), yaw0, abs_tol=1e-9) and abs(centre[2]) < 1e-9
    top = g.equirect_dirs(width, np.array([0]), np.array([0]), yaw0, dtype=np.float64)[0, 0]
    assert top[2] > 0.99


def test_circular_runs():
    assert g.circular_runs(np.array([0, 1, 1, 0, 1], bool)) == [(1, 3), (4, 5)]
    assert g.circular_runs(np.array([1, 1, 0, 0, 1], bool)) == [(-1, 2)] or g.circular_runs(np.array([1, 1, 0, 0, 1], bool)) == [(4, 7)]
    assert g.circular_runs(np.ones(4, bool)) == [(0, 4)]
    assert g.circular_runs(np.zeros(4, bool)) == []
    for a, b in g.circular_runs(np.array([1, 1, 0, 0, 1], bool)):
        assert sorted(np.arange(a, b) % 5) == [0, 1, 4]


# ───────────────────────── alignment ─────────────────────────


def synthetic_pairs(truth, f, w, h, rng, noise_px=0.3):
    cx, cy = (w - 1) / 2, (h - 1) / 2
    dirs = rng.normal(size=(20000, 3))
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    fov = g.fov_from_focal(max(w, h), f)
    pairs = []
    for i, j in candidate_pairs(truth, fov):
        ui, vi, oki = g.project(dirs @ truth[i], f, cx, cy)
        uj, vj, okj = g.project(dirs @ truth[j], f, cx, cy)
        both = oki & okj & (ui >= 0) & (ui < w) & (vi >= 0) & (vi < h) & (uj >= 0) & (uj < w) & (vj >= 0) & (vj < h)
        idx = np.flatnonzero(both)[:80]
        if len(idx) < 16:
            continue
        pi = np.stack([ui[idx], vi[idx]], 1) + rng.normal(0, noise_px, (len(idx), 2))
        pj = np.stack([uj[idx], vj[idx]], 1) + rng.normal(0, noise_px, (len(idx), 2))
        pairs.append(Pair(i, j, pi, pj))
    return pairs


def test_refine_recovers_rotations_and_focal_length():
    rng = np.random.default_rng(7)
    w, h = 600, 800
    truth = capture_grid()
    f_true = g.focal_from_fov(h, 62.0)
    pairs = synthetic_pairs(truth, f_true, w, h, rng)
    assert len(pairs) > len(truth)
    sensor = noisy(truth, 2.5, rng)
    f0 = g.focal_from_fov(h, 70.0)  # the FOV guess is 8° off
    rots, f = refine(sensor, f0, (w - 1) / 2, (h - 1) / 2, h, pairs)

    assert abs(g.fov_from_focal(h, f) - 62.0) < 0.3
    # Rotations relative to the first photo are what the matches fix; the overall orientation comes from the sensor priors.
    worst = max(angle_deg(rots[0].T @ rots[i], truth[0].T @ truth[i]) for i in range(len(truth)))
    assert worst < 0.1
    before = np.median([pair_error(p, sensor, f0, (w - 1) / 2, (h - 1) / 2) for p in pairs])
    after = np.median([pair_error(p, rots, f, (w - 1) / 2, (h - 1) / 2) for p in pairs])
    assert before > 10 and after < 1
    # Gravity stays put: the horizon isn't tilted by more than the sensor noise.
    assert abs(math.degrees(math.asin((rots[0] @ [1, 0, 0])[2]))) < 3


def test_refine_keeps_unmatched_photos_at_the_sensor_rotation():
    rng = np.random.default_rng(3)
    w, h = 600, 800
    truth = capture_grid()
    f = g.focal_from_fov(h, 65.0)
    pairs = [p for p in synthetic_pairs(truth, f, w, h, rng) if 5 not in (p.i, p.j)]
    sensor = noisy(truth, 2.0, rng)
    rots, _ = refine(sensor, f, (w - 1) / 2, (h - 1) / 2, h, pairs)
    assert angle_deg(rots[5], sensor[5]) < 0.01


def test_refine_ignores_a_bad_match_set():
    rng = np.random.default_rng(11)
    w, h = 600, 800
    truth = capture_grid()
    f = g.focal_from_fov(h, 65.0)
    pairs = synthetic_pairs(truth, f, w, h, rng)
    junk = pairs[0]
    junk.pj = junk.pj.copy()
    junk.pj[:10] = rng.uniform(0, 600, (10, 2))  # a few wild outliers in one pair
    rots, _ = refine(noisy(truth, 2.0, rng), f, (w - 1) / 2, (h - 1) / 2, h, pairs)
    worst = max(angle_deg(rots[0].T @ rots[i], truth[0].T @ truth[i]) for i in range(len(truth)))
    assert worst < 0.15


# ───────────────────────── XMP ─────────────────────────


def test_gpano_xmp_is_inserted_after_jfif():
    jfif = b"\xff\xd8" + b"\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00" + b"\xff\xdb\x00\x02" + b"\xff\xd9"
    out = add_xmp(jfif, gpano_xmp(4096, 2048))
    assert out.startswith(jfif[:20] + b"\xff\xe1")
    assert b'GPano:ProjectionType="equirectangular"' in out and b'GPano:FullPanoWidthPixels="4096"' in out
    length = int.from_bytes(out[22:24], "big")
    assert out[20 + 2 + length :] == jfif[20:]
    bare = b"\xff\xd8\xff\xdb\x00\x02\xff\xd9"
    assert add_xmp(bare, gpano_xmp(2, 1)).startswith(b"\xff\xd8\xff\xe1")
    with pytest.raises(ValueError):
        add_xmp(b"PNG", b"")


# ───────────────────────── routes ─────────────────────────

ROT = ",".join(str(x) for x in look(0, 0).ravel())
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 100


@pytest.fixture()
def stitch_api(client, monkeypatch, tmp_path):
    import app.routers.stitch as route
    from app.stitch.jobs import Jobs, StitchSettings

    cfg = StitchSettings(root=tmp_path / "stitch", max_jobs=2, max_shots=3, max_shot_bytes=1000)
    fresh = Jobs(cfg)

    def fake_run(job):
        job.state = "running"
        (job.dir / "pano.jpg").write_bytes(b"\xff\xd8pano")
        (job.dir / "preview.jpg").write_bytes(b"\xff\xd8preview")
        job.result = {"width": job.width, "height": job.width // 2, "shots": len(job.rotations), "warnings": []}
        job.state, job.progress = "done", 1.0

    monkeypatch.setattr(fresh, "_run", fake_run)
    monkeypatch.setattr(route, "jobs", fresh)
    monkeypatch.setattr(route, "settings", cfg)
    monkeypatch.setattr(route, "opencv_available", lambda: True)
    return client


def wait_done(client, job_id):
    for _ in range(100):
        job = client.get(f"/api/stitch/jobs/{job_id}").json()
        if job["state"] in ("done", "failed"):
            return job
        time.sleep(0.02)
    raise AssertionError("job never finished")


def test_stitch_flow(stitch_api):
    c = stitch_api
    assert c.get("/api/stitch/status").json()["ready"] is True
    job = c.post("/api/stitch/jobs", json={"fov_deg": 66}).json()
    jid = job["id"]
    assert job["state"] == "uploading" and len(jid) >= 16

    for i in range(3):
        r = c.post(f"/api/stitch/jobs/{jid}/shots/{i}?r={ROT}", content=JPEG, headers={"Content-Type": "image/jpeg"})
        assert r.status_code == 200, r.text
    assert r.json()["shots"] == [0, 1, 2]
    # Retake: replacing an index is fine; a fourth photo is over the cap.
    assert c.post(f"/api/stitch/jobs/{jid}/shots/1?r={ROT}", content=JPEG).status_code == 200
    assert c.post(f"/api/stitch/jobs/{jid}/shots/3?r={ROT}", content=JPEG).status_code == 413
    assert c.delete(f"/api/stitch/jobs/{jid}/shots/2").json()["shots"] == [0, 1]

    assert c.get(f"/api/stitch/jobs/{jid}/result").status_code == 409
    assert c.post(f"/api/stitch/jobs/{jid}/start", json={"width": 5000}).status_code == 422
    assert c.post(f"/api/stitch/jobs/{jid}/start", json={"width": 6144}).status_code == 200
    assert c.post(f"/api/stitch/jobs/{jid}/shots/2?r={ROT}", content=JPEG).status_code == 409
    done = wait_done(c, jid)
    assert done["result"]["width"] == 6144

    full = c.get(f"/api/stitch/jobs/{jid}/result")
    assert full.content == b"\xff\xd8pano" and "panorama-360.jpg" in full.headers["content-disposition"]
    assert c.get(f"/api/stitch/jobs/{jid}/result?preview=1").content == b"\xff\xd8preview"
    assert c.delete(f"/api/stitch/jobs/{jid}").status_code == 204
    assert c.get(f"/api/stitch/jobs/{jid}").status_code == 404


def test_stitch_rejects_bad_uploads(stitch_api):
    c = stitch_api
    jid = c.post("/api/stitch/jobs", json={}).json()["id"]
    url = f"/api/stitch/jobs/{jid}/shots/0"
    assert c.post(f"{url}?r=1,2,3", content=JPEG).status_code == 422
    assert c.post(f"{url}?r={','.join(['2'] * 9)}", content=JPEG).status_code == 422  # not a rotation
    assert c.post(f"{url}?r=nan,0,0,0,1,0,0,0,1", content=JPEG).status_code == 422
    assert c.post(f"{url}?r={ROT}", content=b"GIF89a....").status_code == 415
    assert c.post(f"{url}?r={ROT}", content=JPEG + b"\x00" * 1000).status_code == 413
    assert c.post(f"/api/stitch/jobs/{jid}/start", json={}).status_code == 400  # fewer than two photos
    assert c.post(f"/api/stitch/jobs/{'x' * 22}/shots/0?r={ROT}", content=JPEG).status_code == 404
    assert c.get("/api/stitch/jobs/../../etc").status_code == 404
    assert c.post("/api/stitch/jobs", json={"fov_deg": 10}).status_code == 422


def test_stitch_job_cap(stitch_api):
    c = stitch_api
    assert c.post("/api/stitch/jobs", json={}).status_code == 201
    assert c.post("/api/stitch/jobs", json={}).status_code == 201
    assert c.post("/api/stitch/jobs", json={}).status_code == 429


def test_stitch_off_without_opencv(client, monkeypatch):
    import app.routers.stitch as route

    monkeypatch.setattr(route, "opencv_available", lambda: False)
    assert client.get("/api/stitch/status").json()["ready"] is False
    assert client.post("/api/stitch/jobs", json={}).status_code == 503


# ───────────────────────── full stitch (needs OpenCV) ─────────────────────────


def test_full_stitch_of_a_synthetic_scene(tmp_path):
    cv2 = pytest.importorskip("cv2")
    from app.stitch.pipeline import Shot, stitch

    rng = np.random.default_rng(5)
    # A detailed, colourful 360° scene: noise at several scales.
    src_w = 2048
    scene = np.zeros((src_w // 2, src_w, 3), np.float32)
    for scale in (4, 16, 64):
        layer = rng.uniform(0, 255, (src_w // 2 // scale, src_w // scale, 3)).astype(np.float32)
        scene += cv2.resize(layer, (src_w, src_w // 2), interpolation=cv2.INTER_CUBIC) / 3
    scene = np.clip(scene, 0, 255).astype(np.uint8)

    w, h, fov = 480, 640, 64.0
    f = g.focal_from_fov(h, fov)
    cx, cy = (w - 1) / 2, (h - 1) / 2
    uu, vv = np.meshgrid(np.arange(w), np.arange(h))
    rays = g.pixel_rays(np.stack([uu.ravel(), vv.ravel()], 1), f, cx, cy)
    truth = capture_grid()
    shots = []
    for k, rot in enumerate(truth):
        x, y = g.dir_to_equirect(rays @ rot.T, src_w, 0.0)
        img = cv2.remap(scene, x.reshape(h, w).astype(np.float32), y.reshape(h, w).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
        img = np.clip(img.astype(np.float32) * rng.uniform(0.85, 1.15), 0, 255).astype(np.uint8)  # exposure differences
        path = tmp_path / f"{k}.jpg"
        cv2.imwrite(str(path), img, [cv2.IMWRITE_JPEG_QUALITY, 92])
        shots.append(Shot(k, rot, path))
    for shot, sensed in zip(shots, noisy(truth, 2.0, rng)):
        shot.rotation = sensed

    out = tmp_path / "out"
    res = stitch(shots, fov_deg=70.0, width=1024, out_dir=out)
    assert res.aligned == len(shots), res
    assert abs(res.fov_deg - fov) < 1.0
    assert res.coverage > 0.97
    data = (out / "pano.jpg").read_bytes()
    assert b"GPano:ProjectionType" in data[:4000]

    # The panorama matches the scene (both centred on the first photo's direction).
    pano = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    yaw0 = g.azimuth(g.forward(truth[0]))
    d = g.equirect_dirs(1024, np.arange(128, 384), np.arange(1024), yaw0)
    x, y = g.dir_to_equirect(d, src_w, 0.0)
    expected = cv2.remap(scene, x.astype(np.float32), y.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    blur = lambda im: cv2.GaussianBlur(im.astype(np.float32), (0, 0), 2)  # noqa: E731
    diff = np.abs(blur(pano[128:384]) - blur(expected)).mean()
    assert diff < 15, diff
