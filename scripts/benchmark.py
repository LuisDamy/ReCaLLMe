"""Benchmark READ -> GENERATE on this machine and save the results for the charts.

Run it on the HOST (not inside Docker): inside a container you would measure the
container, not the machine running the models.

    pip install -r requirements-bench.txt
    python scripts/benchmark.py --name "MacBook Pro M1 Pro 32GB"
    python scripts/benchmark.py --name "..." --files samples/demo/lambda-quick.jpg   # just one file

It records:
  - the machine: OS, CPU, cores, RAM, GPU, model server and models
  - for every file in samples/ (all of them by default): read time, generate time, total, cards made, errors
  - CPU % and RAM used, sampled every 0.5 s during the whole run
  - model load time (the first call to each model), measured apart from the runs

Simulate a smaller laptop (CPU only, memory and cores capped) with the sim8 / sim16
containers, see the README:  make sim8  then  make bench-sim8 MODELS=4b

Results go to benchmarks/results/<name>-<date>.json.
Then draw the charts for all machines with:  python scripts/benchmark_charts.py
"""
import argparse
import json
import os
import platform
import re
import socket
import subprocess
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ["CACHE_DIR"] = ""  # always measure the real work, never the cache

import urllib.request  # noqa: E402

import psutil  # noqa: E402

from llm import config, generate_cards, read_file  # noqa: E402

QUICK_FILES = [  # --quick: 5 files covering every kind of input, ~5x faster than all 16
    "samples/demo/photosynthesis.md",
    "samples/demo/photosynthesis.pdf",
    "samples/demo/lambda-quick.jpg",
    "samples/notes/03-lambda-architecture.jpg",
    "samples/pdf/pipeline-slides.pdf",
]
OS_OVERHEAD_GB = 3.0  # simulated machines: memory assumed for the OS, browser and app

SUPPORTED = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".pdf", ".txt", ".md"}


def all_samples() -> list[str]:
    """Every supported file under samples/, sorted by folder then name."""
    return sorted(str(p.relative_to(ROOT)) for p in (ROOT / "samples").rglob("*")
                  if p.is_file() and p.suffix.lower() in SUPPORTED)


def get_json(url: str):
    try:
        with urllib.request.urlopen(url, timeout=5) as response:
            return json.loads(response.read())
    except Exception:
        return None  # not Ollama, or not reachable: just skip this info


# ---------------------------------------------------------------- machine info
def run(cmd: list[str]) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def cpu_name() -> str:
    if sys.platform == "darwin":
        return run(["sysctl", "-n", "machdep.cpu.brand_string"]) or platform.processor()
    if sys.platform.startswith("linux"):
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.startswith("model name"):
                return line.split(":", 1)[1].strip()
    return platform.processor() or platform.machine()


def gpu_name() -> str:
    nvidia = run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"])
    if nvidia:
        return "NVIDIA " + nvidia.replace("\n", " + ")
    if sys.platform == "darwin" and platform.machine() == "arm64":
        cores = re.search(r"Total Number of Cores:\s*(\d+)", run(["system_profiler", "SPDisplaysDataType"]))
        return f"Apple GPU ({cores.group(1)} cores, unified memory)" if cores else "Apple GPU (unified memory)"
    return "none detected"


def machine_info(name: str) -> dict:
    return {
        "name": name,
        "hostname": socket.gethostname(),
        "os": f"{platform.system()} {platform.release()}",
        "arch": platform.machine(),
        "cpu": cpu_name(),
        "cpu_cores_physical": psutil.cpu_count(logical=False),
        "cpu_cores_logical": psutil.cpu_count(logical=True),
        "ram_gb": round(psutil.virtual_memory().total / 1e9, 1),
        "gpu": gpu_name(),
        "python": platform.python_version(),
    }


def ollama_status() -> dict:
    """Where Ollama keeps the loaded models: how much is on the GPU (Ollama only)."""
    root = config.LLM_BASE_URL.removesuffix("/").removesuffix("/v1")
    data = get_json(f"{root}/api/ps")
    version = get_json(f"{root}/api/version") or {}
    models = []
    for m in (data or {}).get("models", []):
        size, vram = m.get("size", 0), m.get("size_vram", 0)
        models.append({"model": m.get("name"), "size_gb": round(size / 1e9, 2),
                       "on_gpu_pct": round(100 * vram / size) if size else 0,
                       "context_length": m.get("context_length")})
    return {"ollama_version": version.get("version"), "loaded_models": models}


# ---------------------------------------------------------------- container memory (simulated machines)
UNITS = {"b": 1e-9, "kib": 1024 / 1e9, "kb": 1e-6, "mib": 1024 ** 2 / 1e9, "mb": 1e-3,
         "gib": 1024 ** 3 / 1e9, "gb": 1.0}


class ContainerMemory(threading.Thread):
    """Reads `docker stats` for one container about once a second (it is slow to call)."""

    def __init__(self, name: str):
        super().__init__(daemon=True)
        self.name, self.gb, self.peak_gb = name, 0.0, 0.0
        self._halt = threading.Event()

    def run(self):
        while not self._halt.is_set():
            text = run(["docker", "stats", "--no-stream", "--format", "{{.MemUsage}}", self.name])
            match = re.match(r"([\d.]+)\s*([a-zA-Z]+)", text)
            if match:
                self.gb = float(match.group(1)) * UNITS.get(match.group(2).lower(), 0)
                self.peak_gb = max(self.peak_gb, self.gb)
            self._halt.wait(1.0)

    def stop(self):
        self._halt.set()


# ---------------------------------------------------------------- resource sampler
class Sampler(threading.Thread):
    """Samples CPU % and RAM used every `every` seconds, tagged with the current phase."""

    def __init__(self, every: float = 0.5, container: "ContainerMemory | None" = None):
        super().__init__(daemon=True)
        self.every, self.phase, self.samples, self.container = every, "idle", [], container
        self.start_time = time.time()
        self._halt = threading.Event()
        psutil.cpu_percent(None)  # first call primes the counter

    def run(self):
        while not self._halt.wait(self.every):
            memory = psutil.virtual_memory()
            if self.container:  # simulated machine: Ollama's container + an estimate for the OS
                used = self.container.gb + OS_OVERHEAD_GB
            else:
                used = (memory.total - memory.available) / 1e9
            self.samples.append({
                "t": round(time.time() - self.start_time, 2),
                "cpu_pct": psutil.cpu_percent(None),
                "ram_used_gb": round(used, 2),
                "swap_used_gb": round(psutil.swap_memory().used / 1e9, 2),
                "phase": self.phase,
            })

    def stop(self):
        self._halt.set()
        self.join()

    def window(self, start: float, end: float) -> dict:
        """Peak and average usage between two moments (seconds since start)."""
        inside = [s for s in self.samples if start <= s["t"] <= end] or self.samples[-1:]
        if not inside:
            return {"cpu_avg_pct": None, "cpu_peak_pct": None, "ram_peak_gb": None}
        cpu = [s["cpu_pct"] for s in inside]
        return {"cpu_avg_pct": round(sum(cpu) / len(cpu), 1), "cpu_peak_pct": max(cpu),
                "ram_peak_gb": max(s["ram_used_gb"] for s in inside)}


# ---------------------------------------------------------------- one run
def bench_file(path: Path, count: int, sampler: Sampler) -> dict:
    result = {"file": str(path.relative_to(ROOT)), "type": path.suffix.lower().lstrip("."),
              "size_kb": round(path.stat().st_size / 1024), "read_s": None, "generate_s": None,
              "total_s": None, "chars": 0, "cards": 0, "cards_requested": count,
              "flashcards": 0, "mcq": 0, "error": None, "error_step": None}
    start = time.time() - sampler.start_time

    sampler.phase = "read"
    t = time.time()
    try:
        text = read_file(path.name, path.read_bytes())
        result["read_s"] = round(time.time() - t, 2)
        result["chars"] = len(text)
    except Exception as error:  # record and move on: errors are results too
        result.update(read_s=round(time.time() - t, 2), error=f"{type(error).__name__}: {error}"[:300],
                      error_step="read")
        text = ""

    if text.strip():
        sampler.phase = "generate"
        t = time.time()
        try:
            cards = generate_cards(text, count)
            result["generate_s"] = round(time.time() - t, 2)
            result["cards"] = len(cards)
            result["flashcards"] = sum(c.type == "flashcard" for c in cards)
            result["mcq"] = sum(c.type == "mcq" for c in cards)
            if not cards:
                result.update(error="no valid cards in the model's answer", error_step="generate")
        except Exception as error:
            result.update(generate_s=round(time.time() - t, 2),
                          error=f"{type(error).__name__}: {error}"[:300], error_step="generate")
    elif not result["error"]:
        result.update(error="no text was read", error_step="read")

    sampler.phase = "idle"
    end = time.time() - sampler.start_time
    result["total_s"] = round(end - start, 2)
    result["window"] = [round(start, 2), round(end, 2)]
    result.update(sampler.window(start, end))
    return result


def warm_up(sampler: Sampler) -> dict:
    """First call to each model loads it into memory: time it separately."""
    times = {}
    sampler.phase = "load"
    t = time.time()
    try:
        generate_cards("Water boils at 100 degrees Celsius at sea level.", 2)
    except Exception as error:
        times["text_model_error"] = str(error)[:200]
    times["text_model_load_s"] = round(time.time() - t, 2)
    t = time.time()
    try:
        read_file("warmup.jpg", (ROOT / "samples/demo/lambda-quick.jpg").read_bytes())
    except Exception as error:
        times["vision_model_error"] = str(error)[:200]
    times["vision_model_load_s"] = round(time.time() - t, 2)
    sampler.phase = "idle"
    return times


# ---------------------------------------------------------------- main
def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--name", help='machine label for the charts, e.g. "MacBook Pro M1 Pro 32GB"')
    parser.add_argument("--files", nargs="+", help="files to run (default: every file in samples/)")
    parser.add_argument("--quick", action="store_true", help="only 5 files, one of each kind of input")
    parser.add_argument("--sim-ram", type=float, help="simulated machine: its total RAM in GB (e.g. 8)")
    parser.add_argument("--sim-cpus", type=int, help="simulated machine: its CPU cores")
    parser.add_argument("--container", help="simulated machine: the Ollama container to measure (docker stats)")
    parser.add_argument("--count", type=int, default=6, help="cards per file (default 6)")
    parser.add_argument("--repeat", type=int, default=1, help="run every file N times (default 1)")
    parser.add_argument("--no-warmup", action="store_true", help="include model loading in the first run")
    parser.add_argument("--out", default=str(ROOT / "benchmarks" / "results"))
    args = parser.parse_args()

    machine = machine_info(args.name or "")
    if not machine["name"]:
        machine["name"] = f"{machine['cpu']} {machine['ram_gb']:.0f}GB".strip()
    if args.sim_ram:  # describe the simulated laptop, keep the real host for reference
        machine["simulated"] = {"ram_gb": args.sim_ram, "cpus": args.sim_cpus, "container": args.container,
                                "os_overhead_gb": OS_OVERHEAD_GB, "host": machine["cpu"],
                                "host_ram_gb": machine["ram_gb"]}
        machine.update(ram_gb=args.sim_ram, gpu="none (simulated CPU-only laptop)",
                       cpu_cores_logical=args.sim_cpus or machine["cpu_cores_logical"])
    print(f"Machine : {machine['name']}\n  {machine['cpu']} · {machine['cpu_cores_logical']} cores · "
          f"{machine['ram_gb']} GB RAM · GPU: {machine['gpu']}")
    print(f"Server  : {config.LLM_BASE_URL}\nModels  : vision={config.VISION_MODEL} text={config.TEXT_MODEL}\n")

    container = ContainerMemory(args.container) if args.container else None
    if container:
        container.start()
    sampler = Sampler(container=container)
    sampler.start()
    load = {} if args.no_warmup else warm_up(sampler)
    if load:
        print(f"Model load: text {load['text_model_load_s']} s · vision {load['vision_model_load_s']} s\n")

    files = args.files or (QUICK_FILES if args.quick else all_samples())
    print(f"Files   : {len(files)} (x{args.repeat})\n")
    runs = []
    try:
        for repeat in range(1, args.repeat + 1):
            for file in files:
                path = (ROOT / file).resolve()
                if not path.exists():
                    print(f"  skip (not found): {file}")
                    continue
                result = bench_file(path, args.count, sampler)
                result["repeat"] = repeat
                runs.append(result)
                status = f"ERROR in {result['error_step']}: {result['error']}" if result["error"] else \
                    f"{result['cards']}/{args.count} cards"
                print(f"  {result['file']:<50} read {result['read_s'] or 0:>6.1f}s  generate "
                      f"{result['generate_s'] or 0:>6.1f}s  total {result['total_s']:>6.1f}s  "
                      f"RAM peak {result['ram_peak_gb']} GB  {status}")
    except KeyboardInterrupt:
        print("\nStopped: saving the files measured so far.")

    server = ollama_status()
    sampler.stop()
    if container:
        container.stop()
        if not container.peak_gb:
            print(f"\nWARNING: could not read the memory of container '{args.container}' (is it running? "
                  "is `docker` on the PATH?). RAM figures show only the OS estimate.")

    ok = [r for r in runs if not r["error"]]
    summary = {
        "files": len(runs), "ok": len(ok), "errors": len(runs) - len(ok),
        "read_s_total": round(sum(r["read_s"] or 0 for r in runs), 1),
        "generate_s_total": round(sum(r["generate_s"] or 0 for r in runs), 1),
        "total_s": round(sum(r["total_s"] for r in runs), 1),
        "cards": sum(r["cards"] for r in runs),
        "cards_requested": args.count * len(runs),
        "ram_peak_gb": max((s["ram_used_gb"] for s in sampler.samples), default=None),
        "cpu_avg_pct": round(sum(s["cpu_pct"] for s in sampler.samples) / max(1, len(sampler.samples)), 1),
        "swap_peak_gb": max((s.get("swap_used_gb", 0) for s in sampler.samples), default=None),
        "models_loaded_gb": round(sum(m["size_gb"] for m in server.get("loaded_models", [])), 2) or None,
    }
    report = {
        "machine": machine,
        "settings": {"llm_base_url": config.LLM_BASE_URL, "vision_model": config.VISION_MODEL,
                     "text_model": config.TEXT_MODEL, "image_max_side": config.IMAGE_MAX_SIDE,
                     "cards_per_call": config.CARDS_PER_CALL, "parallel_calls": config.PARALLEL_CALLS,
                     "count": args.count, "repeat": args.repeat},
        "server": server,
        "model_load": load,
        "summary": summary,
        "runs": runs,
        "timeline": sampler.samples,
        "date": datetime.now().isoformat(timespec="seconds"),
    }

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    slug = re.sub(r"[^a-z0-9]+", "-", machine["name"].lower()).strip("-") or "machine"
    path = out / f"{slug}-{datetime.now():%Y%m%d-%H%M}.json"
    path.write_text(json.dumps(report, indent=2))

    print(f"\n{summary['ok']}/{summary['files']} files OK · {summary['cards']}/{summary['cards_requested']} cards · "
          f"total {summary['total_s']} s · RAM peak {summary['ram_peak_gb']} GB · swap peak {summary['swap_peak_gb']} GB · "
          f"CPU avg {summary['cpu_avg_pct']} %")
    for model in server.get("loaded_models", []):
        print(f"  {model['model']}: {model['size_gb']} GB, {model['on_gpu_pct']}% on GPU, "
              f"context {model.get('context_length')}")
    print(f"\nSaved {path}\nCharts: python scripts/benchmark_charts.py")


if __name__ == "__main__":
    main()
