"""Real machine metrics. Unavailable values are None with a note, never a made-up 0."""

from __future__ import annotations

import shutil
import socket
import subprocess
import time

import psutil

from .schemas import GpuStatus, Metric

_gpu_cache: tuple[float, GpuStatus] | None = None

# Prime psutil's CPU counter so the first reading isn't 0.0.
psutil.cpu_percent(interval=None)


def host_name() -> str:
    return socket.gethostname()


def cpu_percent() -> Metric:
    return Metric(value=round(psutil.cpu_percent(interval=None), 1))


def memory() -> tuple[Metric, float, float]:
    vm = psutil.virtual_memory()
    used = (vm.total - vm.available) / 1024**3
    return Metric(value=round(vm.percent, 1)), round(used, 1), round(vm.total / 1024**3, 1)


def _num(s: str) -> float | None:
    try:
        return float(s)
    except ValueError:
        return None  # "[N/A]" or "[Not Supported]"


def gpu() -> GpuStatus:
    """NVIDIA GPUs through nvidia-smi. Other GPUs: reported as not available (no fabricated numbers)."""
    global _gpu_cache
    if _gpu_cache and time.monotonic() - _gpu_cache[0] < 2.5:
        return _gpu_cache[1]
    smi = shutil.which("nvidia-smi")
    result: GpuStatus
    if not smi:
        result = GpuStatus(
            available=False,
            utilization_percent=Metric(note="No NVIDIA driver tools found on the server"),
            memory_used_gb=Metric(note="Not available"),
            memory_total_gb=Metric(note="Not available"),
        )
    else:
        try:
            out = subprocess.run(
                [smi, "--query-gpu=name,utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"],
                capture_output=True,
                text=True,
                timeout=4,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            line = next((ln for ln in out.stdout.splitlines() if ln.strip()), "")
            name, util, used, total = [x.strip() for x in line.split(",")] if line.count(",") == 3 else ("", "", "", "")
            if not name:
                raise ValueError("no GPU listed")
            u, mu, mt = _num(util), _num(used), _num(total)
            result = GpuStatus(
                available=True,
                name=name,
                utilization_percent=Metric(value=u, note=None if u is not None else "The driver doesn't report utilisation"),
                memory_used_gb=Metric(value=round(mu / 1024, 1) if mu is not None else None, note=None if mu is not None else "Not reported"),
                memory_total_gb=Metric(value=round(mt / 1024, 1) if mt is not None else None, note=None if mt is not None else "Not reported"),
            )
        except (subprocess.SubprocessError, ValueError, OSError):
            result = GpuStatus(
                available=False,
                utilization_percent=Metric(note="nvidia-smi didn't answer"),
                memory_used_gb=Metric(note="Not available"),
                memory_total_gb=Metric(note="Not available"),
            )
    _gpu_cache = (time.monotonic(), result)
    return result
