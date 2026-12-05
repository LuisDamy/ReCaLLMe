"""Estimate which RAM sizes can run each configuration, from the benchmark results.

    python scripts/estimate_tiers.py

No new measurement: it reads benchmarks/results/*.json, takes the memory Ollama reported
for each loaded model (`ollama ps`, saved by benchmark.py) and checks it against 8, 16, 24
and 32 GB laptops, keeping OS_OVERHEAD_GB for macOS/Windows, the browser and the app.

Writes benchmarks/TIERS.md and benchmarks/charts/07-memory-fit.png.
Speed is NOT estimated: it depends on the GPU and can only be measured on the machine
(or roughly, for CPU-only laptops, with the sim8 / sim16 containers).
"""
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import Patch  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RESULTS, CHARTS = ROOT / "benchmarks" / "results", ROOT / "benchmarks" / "charts"
TIERS = [8, 16, 24, 32]
OS_OVERHEAD_GB = 3.0   # OS + browser + the app, an estimate
HEADROOM = 0.9         # using more than 90% of RAM already means swapping on most laptops

BOTH, ONE, GRID, TEXT, TEXT_2, SURFACE = "#257de0", "#f47230", "#e6e6e6", "#191919", "#666666", "#ffffff"


def configurations() -> list[dict]:
    """One row per measured configuration that recorded its model sizes (latest per name)."""
    rows = {}
    for path in sorted(RESULTS.glob("*.json")):
        r = json.loads(path.read_text())
        models = r.get("server", {}).get("loaded_models") or []
        if not models:
            continue
        sizes = [m["size_gb"] for m in models]
        s = r["settings"]
        rows[r["machine"]["name"]] = {
            "name": r["machine"]["name"],
            "date": r["date"],
            "models": ", ".join(f"{m['model']} {m['size_gb']} GB"
                                + (f" (context {m['context_length']})" if m.get("context_length") else "")
                                for m in models),
            "single_model": s["vision_model"] == s["text_model"],
            "both_gb": round(sum(sizes), 2),     # both models in memory at once (Ollama's default)
            "one_gb": round(max(sizes), 2),      # one at a time (OLLAMA_MAX_LOADED_MODELS=1, or one model)
        }
    return sorted(rows.values(), key=lambda x: x["both_gb"])


def verdict(need_gb: float, ram_gb: int) -> str:
    total = need_gb + OS_OVERHEAD_GB
    if total <= ram_gb * HEADROOM:
        return "fits"
    if total <= ram_gb:
        return "tight"
    return "swaps"


ICON = {"fits": "✅ fits", "tight": "⚠️ tight", "swaps": "❌ swaps"}


def write_markdown(rows):
    lines = ["# Which laptops can run it? (estimate)", "",
             "Estimated from the model memory Ollama reported in each benchmark run (`ollama ps`),",
             f"plus {OS_OVERHEAD_GB:.0f} GB for the OS, browser and app. *fits*: under {HEADROOM:.0%} of RAM;",
             "*tight*: under 100%, expect some swapping; *swaps*: does not fit, heavy swapping or a crash.",
             "Speed is not estimated here.", "",
             "| Configuration (benchmark run) | Models as loaded | Both at once | One at a time | "
             + " | ".join(f"{t} GB" for t in TIERS) + " |",
             "|---|---|---|---|" + "---|" * len(TIERS)]
    for r in rows:
        cells = []
        for t in TIERS:
            both, one = verdict(r["both_gb"], t), verdict(r["one_gb"], t)
            if r["single_model"] or both == one:
                cells.append(ICON[both])
            else:
                cells.append(f"{ICON[both]} · one at a time: {ICON[one]}")
        lines.append(f"| **{r['name']}** | {r['models']} | {r['both_gb']} GB | {r['one_gb']} GB | " + " | ".join(cells) + " |")
    lines += ["", "*One at a time* = start Ollama with `OLLAMA_MAX_LOADED_MODELS=1`: it unloads the vision",
              "model before loading the text model (slower: a reload per step), or use one model for both steps.",
              "", "![memory fit](charts/07-memory-fit.png)", ""]
    (ROOT / "benchmarks" / "TIERS.md").write_text("\n".join(lines))
    print("  benchmarks/TIERS.md")


def write_chart(rows):
    fig, ax = plt.subplots(figsize=(12, 1.6 + 1.0 * len(rows)))
    height = 0.36
    for y, r in enumerate(rows):
        ax.barh(y - height / 2, r["both_gb"] + OS_OVERHEAD_GB, height=height, color=BOTH, edgecolor=SURFACE, linewidth=2)
        ax.barh(y + height / 2, r["one_gb"] + OS_OVERHEAD_GB, height=height, color=ONE, edgecolor=SURFACE, linewidth=2)
        ax.text(r["both_gb"] + OS_OVERHEAD_GB, y - height / 2, f"  {r['both_gb'] + OS_OVERHEAD_GB:.1f} GB",
                va="center", color=TEXT, fontsize=11)
        ax.text(r["one_gb"] + OS_OVERHEAD_GB, y + height / 2, f"  {r['one_gb'] + OS_OVERHEAD_GB:.1f} GB",
                va="center", color=TEXT, fontsize=11)
    for t in TIERS:
        ax.axvline(t, color=TEXT_2, linewidth=1, linestyle="--")
    ax.set_xticks([0] + TIERS, ["0"] + [f"{t} GB laptop" for t in TIERS])
    ax.set_yticks(range(len(rows)), [r["name"] for r in rows])
    ax.invert_yaxis()
    ax.set_xlim(0, max(TIERS) + 6)
    ax.set_xlabel(f"GB of RAM needed (models + {OS_OVERHEAD_GB:.0f} GB for OS, browser and app)")
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color(GRID)
    ax.tick_params(length=0, colors=TEXT)
    ax.set_title("Which laptops can run it? (estimate)", loc="left", fontsize=16, fontweight="bold", color=TEXT, pad=30)
    ax.text(0, 1.02, "estimated from the model memory measured in each run · left of a dashed line = fits that laptop",
            transform=ax.transAxes, color=TEXT_2, fontsize=10.5)
    ax.legend(handles=[Patch(color=BOTH, label="both models loaded (default)"),
                       Patch(color=ONE, label="one model at a time")],
              loc="lower right", bbox_to_anchor=(1, 1.08), ncol=2, frameon=False)
    CHARTS.mkdir(parents=True, exist_ok=True)
    fig.savefig(CHARTS / "07-memory-fit.png", dpi=200, bbox_inches="tight")
    plt.close(fig)
    print("  benchmarks/charts/07-memory-fit.png")


def main():
    rows = configurations()
    if not rows:
        raise SystemExit("No benchmark result with model sizes yet: run scripts/benchmark.py first.")
    for r in rows:
        print(f"{r['name']}: both {r['both_gb']} GB · one at a time {r['one_gb']} GB · "
              + " · ".join(f"{t} GB {verdict(r['both_gb'], t)}" for t in TIERS))
    write_markdown(rows)
    write_chart(rows)


if __name__ == "__main__":
    main()
