"""Draw charts comparing every machine in benchmarks/results/ (latest run per machine).

    python scripts/benchmark_charts.py

Writes PNG charts to benchmarks/charts/ (16:9, ready for slides) and a summary with all
the numbers to benchmarks/SUMMARY.md.
"""
import json
import re
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import Patch  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "benchmarks" / "results"
CHARTS = ROOT / "benchmarks" / "charts"

# Validated categorical palette (fixed order, never cycled), light mode.
SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
TEXT, TEXT_2, GRID, SURFACE = "#191919", "#666666", "#e6e6e6", "#ffffff"
READ_COLOR, GENERATE_COLOR = SERIES[0], SERIES[1]

plt.rcParams.update({
    "font.size": 12, "axes.edgecolor": GRID, "axes.labelcolor": TEXT_2, "xtick.color": TEXT_2,
    "ytick.color": TEXT, "axes.titlesize": 16, "axes.titleweight": "bold", "axes.titlelocation": "left",
    "axes.titlecolor": TEXT, "figure.facecolor": SURFACE, "axes.facecolor": SURFACE,
    "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False,
    "legend.frameon": False, "savefig.dpi": 200, "savefig.bbox": "tight",
})


SKIPPED = []  # runs where every file failed: a setup problem (e.g. models not installed), not a measurement


def load_latest() -> list[dict]:
    """The latest result file for each machine name."""
    latest = {}
    for path in sorted(RESULTS.glob("*.json")):
        report = json.loads(path.read_text())
        report["_file"] = path.name
        if not report["summary"]["ok"]:
            first = next((r["error"] for r in report["runs"] if r["error"]), "no file ran")
            SKIPPED.append((report["machine"]["name"], path.name, first))
            continue
        name = report["machine"]["name"]
        if name not in latest or report["date"] > latest[name]["date"]:
            latest[name] = report
    return [latest[name] for name in sorted(latest)]  # stable order = stable colors


def short(file: str) -> str:
    return re.sub(r"^samples/", "", file)


def finish(fig, ax, name: str, subtitle: str):
    """Subtitle under the title, recessive grid, save."""
    ax.set_title(ax.get_title(loc="left"), pad=30)
    ax.text(0, 1.02, subtitle, color=TEXT_2, fontsize=10.5, ha="left", va="bottom", transform=ax.transAxes)
    ax.grid(axis="x", color=GRID, linewidth=1)
    ax.set_axisbelow(True)
    ax.tick_params(length=0)
    CHARTS.mkdir(parents=True, exist_ok=True)
    fig.savefig(CHARTS / name)
    plt.close(fig)
    print(f"  benchmarks/charts/{name}")


def label_end(ax, y, x, text):
    ax.text(x, y, f"  {text}", va="center", ha="left", color=TEXT, fontsize=11)


# ---------------------------------------------------------------- charts
def chart_total_time(reports):
    """Where the time goes on each machine: read + generate, all files together."""
    fig, ax = plt.subplots(figsize=(12, 1.2 + 0.9 * len(reports)))
    names = [r["machine"]["name"] for r in reports]
    for y, r in enumerate(reports):
        read, gen = r["summary"]["read_s_total"], r["summary"]["generate_s_total"]
        ax.barh(y, read, color=READ_COLOR, height=0.55, edgecolor=SURFACE, linewidth=2)
        ax.barh(y, gen, left=read, color=GENERATE_COLOR, height=0.55, edgecolor=SURFACE, linewidth=2)
        label_end(ax, y, read + gen, f"{read + gen:.0f} s  (read {read:.0f} s · generate {gen:.0f} s)")
    ax.set_yticks(range(len(names)), names)
    ax.invert_yaxis()
    ax.set_xlabel("seconds (all sample files, one after the other)")
    ax.set_xlim(0, max(r["summary"]["read_s_total"] + r["summary"]["generate_s_total"] for r in reports) * 1.45 or 1)
    ax.legend(handles=[Patch(color=READ_COLOR, label="Read (vision model / PDF text)"),
                       Patch(color=GENERATE_COLOR, label="Generate (text model)")],
              loc="lower right", bbox_to_anchor=(1, 1.16), ncol=2)
    ax.set_title("Total time: read + generate, all samples")
    files = reports[0]["summary"]["files"]
    finish(fig, ax, "01-total-time.png", f"{files} files per machine · lower is better · model loading excluded")


def chart_time_per_file(reports):
    """Time for each sample file, one bar per machine."""
    files = sorted({run["file"] for r in reports for run in r["runs"]})
    n = len(reports)
    height = 0.8 / n
    fig, ax = plt.subplots(figsize=(12, 1.5 + 0.42 * len(files) * max(1, n * 0.7)))
    worst = 0
    for i, r in enumerate(reports):
        by_file = {}
        for run in r["runs"]:  # average over repeats
            by_file.setdefault(run["file"], []).append(run)
        for j, file in enumerate(files):
            runs = by_file.get(file)
            if not runs:
                continue
            total = sum(x["total_s"] for x in runs) / len(runs)
            failed = any(x["error"] for x in runs)
            y = j + i * height - 0.4 + height / 2
            ax.barh(y, total, height=height * 0.9, color=SERIES[i % len(SERIES)],
                    hatch="//" if failed else None, edgecolor=SURFACE, linewidth=1)
            label_end(ax, y, total, f"{total:.1f} s" + ("  ERROR" if failed else ""))
            worst = max(worst, total)
    ax.set_yticks(range(len(files)), [short(f) for f in files])
    ax.invert_yaxis()
    ax.set_xlim(0, worst * 1.25 or 1)
    ax.set_xlabel("seconds (read + generate)")
    ax.legend(handles=[Patch(color=SERIES[i % len(SERIES)], label=r["machine"]["name"])
                       for i, r in enumerate(reports)], loc="lower right", bbox_to_anchor=(1, 1.16),
              ncol=min(4, len(reports)))
    ax.set_title("Time per sample file")
    finish(fig, ax, "02-time-per-file.png", "lower is better · hatched bar = the file failed (see SUMMARY.md)")


def chart_read_vs_generate_by_type(reports):
    """Average read and generate time for each kind of input, per machine."""
    kinds = {"photo": {"jpg", "jpeg", "png", "webp", "heic", "heif"}, "PDF": {"pdf"}, "text": {"md", "txt"}}
    fig, axes = plt.subplots(1, len(kinds), figsize=(14, 1.4 + 0.8 * len(reports)), sharey=True)
    for ax, (kind, exts) in zip(axes, kinds.items()):
        worst = 0
        for y, r in enumerate(reports):
            runs = [x for x in r["runs"] if x["type"] in exts and not x["error"]]
            if not runs:
                continue
            read = sum(x["read_s"] or 0 for x in runs) / len(runs)
            gen = sum(x["generate_s"] or 0 for x in runs) / len(runs)
            ax.barh(y, read, color=READ_COLOR, height=0.55, edgecolor=SURFACE, linewidth=2)
            ax.barh(y, gen, left=read, color=GENERATE_COLOR, height=0.55, edgecolor=SURFACE, linewidth=2)
            label_end(ax, y, read + gen, f"{read + gen:.1f} s")
            worst = max(worst, read + gen)
        ax.set_xlim(0, worst * 1.5 or 1)
        ax.set_title(f"{kind}", fontsize=13)
        ax.grid(axis="x", color=GRID)
        ax.set_axisbelow(True)
        ax.tick_params(length=0)
        ax.set_xlabel("seconds per file")
    axes[0].set_yticks(range(len(reports)), [r["machine"]["name"] for r in reports])
    axes[0].invert_yaxis()
    fig.legend(handles=[Patch(color=READ_COLOR, label="Read"), Patch(color=GENERATE_COLOR, label="Generate")],
               loc="upper right", ncol=2)
    fig.suptitle("Average time per file, by input type", x=0.01, ha="left", fontsize=16, fontweight="bold",
                 color=TEXT)
    fig.tight_layout()
    CHARTS.mkdir(parents=True, exist_ok=True)
    fig.savefig(CHARTS / "03-time-by-input-type.png")
    plt.close(fig)
    print("  benchmarks/charts/03-time-by-input-type.png")


def chart_memory(reports):
    """Peak RAM used during the benchmark, against the machine's total RAM."""
    fig, ax = plt.subplots(figsize=(12, 1.2 + 0.9 * len(reports)))
    for y, r in enumerate(reports):
        peak, total = r["summary"]["ram_peak_gb"] or 0, r["machine"]["ram_gb"]
        ax.barh(y, total, color=GRID, height=0.55)
        ax.barh(y, peak, color=SERIES[y % len(SERIES)], height=0.55)
        label_end(ax, y, total, f"{peak:.1f} of {total:.0f} GB  ({100 * peak / total:.0f}%)")
    ax.set_yticks(range(len(reports)), [r["machine"]["name"] for r in reports])
    ax.invert_yaxis()
    ax.set_xlim(0, max(r["machine"]["ram_gb"] for r in reports) * 1.45)
    ax.set_xlabel("GB of RAM (whole machine, models included)")
    ax.set_title("Peak memory used")
    finish(fig, ax, "04-memory.png", "colored = peak used during the run · gray = total RAM")


def chart_cpu(reports):
    """Average and peak CPU use during the benchmark."""
    fig, ax = plt.subplots(figsize=(12, 1.2 + 0.9 * len(reports)))
    for y, r in enumerate(reports):
        cpu = [s["cpu_pct"] for s in r["timeline"] if s["phase"] in ("read", "generate")] or [0]
        avg, peak = sum(cpu) / len(cpu), max(cpu)
        ax.barh(y, avg, color=SERIES[y % len(SERIES)], height=0.55)
        ax.plot([peak], [y], marker="|", markersize=26, markeredgewidth=3, color=TEXT)
        label_end(ax, y, max(avg, peak), f"avg {avg:.0f}% · peak {peak:.0f}%")
    ax.set_yticks(range(len(reports)), [r["machine"]["name"] for r in reports])
    ax.invert_yaxis()
    ax.set_xlim(0, 150)
    ax.set_xticks([0, 25, 50, 75, 100])
    ax.set_xlabel("CPU use, % of all cores (while reading and generating)")
    ax.set_title("CPU use")
    finish(fig, ax, "05-cpu.png", "bar = average · black tick = peak · low CPU with fast times means the GPU does the work")


def chart_quality(reports):
    """Files that worked and cards produced, per machine."""
    fig, ax = plt.subplots(figsize=(12, 1.2 + 0.9 * len(reports)))
    for y, r in enumerate(reports):
        s = r["summary"]
        pct = 100 * s["cards"] / max(1, s["cards_requested"])
        ax.barh(y, pct, color=SERIES[y % len(SERIES)], height=0.55)
        label_end(ax, y, pct, f"{s['cards']}/{s['cards_requested']} cards · {s['ok']}/{s['files']} files OK"
                  + (f" · {s['errors']} error{'s' if s['errors'] > 1 else ''}" if s["errors"] else ""))
    ax.set_yticks(range(len(reports)), [r["machine"]["name"] for r in reports])
    ax.invert_yaxis()
    ax.set_xlim(0, 175)
    ax.set_xticks([0, 25, 50, 75, 100])
    ax.set_xlabel("% of requested cards actually produced (valid, no duplicates)")
    ax.set_title("Results: cards produced and errors")
    finish(fig, ax, "06-results.png", "higher is better · details of every error in SUMMARY.md")


def chart_timeline(report, index):
    """CPU and RAM over time for one machine, with the read / generate phases shaded."""
    t = [s["t"] for s in report["timeline"]]
    if not t:
        return
    fig, (cpu_ax, ram_ax) = plt.subplots(2, 1, figsize=(14, 6.5), sharex=True)
    shades = {"load": "#d9d9d9", "read": READ_COLOR, "generate": GENERATE_COLOR}
    for ax in (cpu_ax, ram_ax):  # shade each phase
        start, phase = t[0], report["timeline"][0]["phase"]
        for s in report["timeline"][1:] + [{"t": t[-1], "phase": None}]:
            if s["phase"] != phase:
                if phase in shades:
                    ax.axvspan(start, s["t"], color=shades[phase], alpha=0.12, linewidth=0)
                start, phase = s["t"], s["phase"]
        ax.grid(axis="y", color=GRID)
        ax.set_axisbelow(True)
        ax.tick_params(length=0)
    color = SERIES[index % len(SERIES)]
    cpu_ax.plot(t, [s["cpu_pct"] for s in report["timeline"]], color=color, linewidth=2)
    cpu_ax.set_ylabel("CPU %")
    cpu_ax.set_ylim(0, 105)
    ram_ax.plot(t, [s["ram_used_gb"] for s in report["timeline"]], color=color, linewidth=2)
    ram_ax.set_ylabel("RAM used (GB)")
    ram_ax.set_ylim(0, report["machine"]["ram_gb"])
    ram_ax.set_xlabel("seconds since the start of the benchmark")
    cpu_ax.set_title(f"{report['machine']['name']}: CPU and memory over time")
    cpu_ax.legend(handles=[Patch(color=shades[p], alpha=0.35, label=label) for p, label in
                           [("load", "loading models"), ("read", "read"), ("generate", "generate")]],
                  loc="upper right", ncol=3)
    slug = re.sub(r"[^a-z0-9]+", "-", report["machine"]["name"].lower()).strip("-")
    name = f"timeline-{slug}.png"
    fig.tight_layout()
    fig.savefig(CHARTS / name)
    plt.close(fig)
    print(f"  benchmarks/charts/{name}")


# ---------------------------------------------------------------- summary
def write_summary(reports):
    lines = ["# Benchmark results", "",
             "Generated by `python scripts/benchmark_charts.py` from the latest run of each machine in",
             "`benchmarks/results/`. Run `python scripts/benchmark.py --name \"...\"` on a machine to add it.", "",
             "## Machines", "",
             "| Machine | CPU | Cores | RAM | GPU | Vision model | Text model | Run on |",
             "|---|---|---|---|---|---|---|---|"]
    for r in reports:
        m, s = r["machine"], r["settings"]
        lines.append(f"| **{m['name']}** | {m['cpu']} | {m['cpu_cores_logical']} | {m['ram_gb']} GB | {m['gpu']} "
                     f"| {s['vision_model']} | {s['text_model']} | {r['date'][:16].replace('T', ' ')} |")
    lines += ["", "## Results", "",
              "| Machine | Total | Read | Generate | Files OK | Cards | Peak RAM | Avg CPU | Model load (text / vision) | Models on GPU |",
              "|---|---|---|---|---|---|---|---|---|---|"]
    for r in reports:
        s, load = r["summary"], r.get("model_load") or {}
        gpu = ", ".join(f"{m['on_gpu_pct']}%" for m in r.get("server", {}).get("loaded_models", [])) or "n/a"
        lines.append(f"| **{r['machine']['name']}** | {s['total_s']} s | {s['read_s_total']} s | {s['generate_s_total']} s "
                     f"| {s['ok']}/{s['files']} | {s['cards']}/{s['cards_requested']} | {s['ram_peak_gb']} GB "
                     f"| {s['cpu_avg_pct']}% | {load.get('text_model_load_s', '-')} s / {load.get('vision_model_load_s', '-')} s "
                     f"| {gpu} |")
    if SKIPPED:
        lines += ["", "Not in the charts: every file failed, so these runs measure a setup problem, not the machine.", ""]
        lines += [f"- **{name}** (`{file}`): {error}" for name, file, error in SKIPPED]
    excluded = [(r["machine"]["name"], x) for r in reports for x in r.get("excluded", [])]
    if excluded:
        lines += ["", "Files removed from these results after the run:", ""]
        lines += [f"- **{name}**: `{x['file']}`, {x['reason']} (was {x['original']['total_s']} s, "
                  f"{x['original']['cards']} cards{', ' + x['original']['error'] if x['original']['error'] else ''})"
                  for name, x in excluded]
    lines += ["", "## Charts", ""]
    for chart in sorted(CHARTS.glob("*.png")):
        lines += [f"![{chart.stem}](charts/{chart.name})", ""]
    for r in reports:
        lines += [f"## {r['machine']['name']}: every file", "",
                  "| File | Size | Read | Generate | Total | Text chars | Cards (flash / MCQ) | Peak RAM | Error |",
                  "|---|---|---|---|---|---|---|---|---|"]
        for x in r["runs"]:
            error = f"{x['error_step']}: {x['error']}".replace("|", "/") if x["error"] else ""
            lines.append(f"| {short(x['file'])} | {x['size_kb']} KB | {x['read_s']} s | {x['generate_s'] or '-'} s "
                         f"| {x['total_s']} s | {x['chars']} | {x['cards']} ({x['flashcards']} / {x['mcq']}) "
                         f"| {x['ram_peak_gb']} GB | {error} |")
        lines.append("")
    (ROOT / "benchmarks" / "SUMMARY.md").write_text("\n".join(lines))
    print("  benchmarks/SUMMARY.md")


def main():
    reports = load_latest()
    for name, file, error in SKIPPED:
        print(f"  skipped {name} ({file}): every file failed: {error}")
    if not reports:
        sys.exit("No results yet: run  python scripts/benchmark.py --name \"<this machine>\"  first.")
    print(f"{len(reports)} machine(s): " + ", ".join(r["machine"]["name"] for r in reports))
    chart_total_time(reports)
    chart_time_per_file(reports)
    chart_read_vs_generate_by_type(reports)
    chart_memory(reports)
    chart_cpu(reports)
    chart_quality(reports)
    for i, r in enumerate(reports):
        chart_timeline(r, i)
    write_summary(reports)


if __name__ == "__main__":
    main()
