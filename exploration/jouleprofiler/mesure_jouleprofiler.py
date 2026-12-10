"""Mesure d'un cas avec Joule Profiler (https://joule-profiler.github.io/). Utilisé par exploration/main.py.

Joule Profiler lit les compteurs RAPL : Linux seulement, CPU Intel, droits root ou kernel.perf_event_paranoid=0.

On lance la CLI du package sous Joule Profiler :
    joule-profiler --output-format json -o <fichier> profile --stdout-file <fichier> -- python -c ... run <cas> ...
La CLI fait setup(), écrit __CALCUL__, fait `repeat` run(), puis écrit __FIN__. Joule Profiler découpe
la mesure à chaque marqueur : on garde la phase __CALCUL__ -> __FIN__ (et la préparation, à part).
"""
import json
import platform
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

NAME = "jouleprofiler"
OUTPUT = Path(__file__).resolve().parent / "results.csv"
START, END = "__CALCUL__", "__FIN__"  # marqueurs écrits par fisher_kpp.cli
J_PER_KWH = 3.6e6
UNIT_TO_J = {"µJ": 1e-6, "uJ": 1e-6, "mJ": 1e-3, "J": 1.0}

# Domaines RAPL regroupés par préfixe : PACKAGE-0 et PACKAGE-1 vont dans package_j, etc.
DOMAINS = ("package", "core", "uncore", "dram", "psys")

COLUMNS = [
    "energy_j", "energy_per_run_j", *(f"{d}_j" for d in DOMAINS), "other_j",
    "setup_duration_s", "setup_energy_j", "joule_command", "exit_code", "raw_metrics",
]


def unavailable(args):
    """Raison pour laquelle l'outil ne peut pas tourner, ou None."""
    if args.dry_run:
        return None
    if not sys.platform.startswith("linux"):
        return "Joule Profiler ne fonctionne que sous Linux (RAPL), utiliser --dry-run pour voir les commandes"
    if shutil.which(args.joule_bin) is None:
        return f"{args.joule_bin} introuvable dans le PATH"
    return None


def algo_command(case, params, repeat):
    """Commande qui lance un cas avec la CLI du package, avec le Python de l'environnement courant."""
    cmd = [sys.executable, "-c", "from fisher_kpp.cli import main; main()", "run", case, "--repeat", str(repeat)]
    for key, value in params.items():
        cmd += [f"--{key.replace('_', '-')}", str(value)]
    return cmd


def joule_command(args, json_file, stdout_file, inner):
    prefix = ["sudo"] if args.sudo else []
    return [
        *prefix, args.joule_bin, *shlex.split(args.joule_args),
        "--output-format", "json", "-o", str(json_file),
        "profile", "--token-pattern", args.token_pattern, "--stdout-file", str(stdout_file),
        "--", *inner,
    ]


def phase_energy(phase):
    """Énergie d'une phase en joules : par domaine regroupé, et le total package + dram."""
    by_domain = defaultdict(float)
    for m in phase.get("metrics", []):
        joules = m["value"] * UNIT_TO_J.get(m.get("unit", "µJ"), 1e-6)
        prefix = m["name"].split("-")[0].lower()
        by_domain[prefix if prefix in DOMAINS else "other"] += joules
    # PACKAGE contient déjà CORE et UNCORE ; DRAM est à part. C'est l'équivalent de cpu + ram dans CodeCarbon.
    # Sans domaine PACKAGE (certaines machines n'exposent que PSYS), on prend PSYS.
    total = by_domain["package"] + by_domain["dram"] if "package" in by_domain else by_domain.get("psys", 0.0)
    return total, dict(by_domain)


def find_phase(report, start, end):
    for phase in report.get("phases", []):
        if phase.get("start_token") == start and phase.get("end_token") == end:
            return phase
    found = [(p.get("start_token"), p.get("end_token")) for p in report.get("phases", [])]
    raise RuntimeError(f"phase {start} -> {end} introuvable, phases du rapport : {found}")


def parse_report(report, stdout_text, repeat):
    """Transforme le JSON de Joule Profiler (et la sortie de la CLI) en colonnes du CSV."""
    calc = find_phase(report, START, END)
    energy, domains = phase_energy(calc)

    # duration_ms de Joule Profiler est arrondi à la ms : on préfère la durée chronométrée par la CLI.
    match = re.search(r":\s*([0-9.]+) s par calcul", stdout_text or "")
    per_run = float(match.group(1)) if match else calc["duration_ms"] / 1000 / repeat

    row = {
        "duration_s": calc["duration_ms"] / 1000,
        "duration_per_run_s": per_run,
        "energy_j": energy,
        "energy_per_run_j": energy / repeat,
        "energy_kwh": energy / J_PER_KWH,
        "energy_per_run_kwh": energy / repeat / J_PER_KWH,
        **{f"{d}_j": domains.get(d, 0.0) for d in (*DOMAINS, "other")},
        "exit_code": report.get("exit_code"),
        "raw_metrics": json.dumps(calc.get("metrics", []), ensure_ascii=False),
    }
    try:
        setup = find_phase(report, "START", START)
        row["setup_duration_s"] = setup["duration_ms"] / 1000
        row["setup_energy_j"] = phase_energy(setup)[0]
    except RuntimeError:
        pass
    return row


def cpu_model():
    try:
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.startswith("model name"):
                return line.split(":", 1)[1].strip()
    except OSError:
        pass
    return platform.processor()


def measure(case, params, args):
    with tempfile.TemporaryDirectory(prefix="joule-") as tmp:
        workdir = args.keep_raw or Path(tmp)
        workdir.mkdir(parents=True, exist_ok=True)
        json_file, stdout_file = workdir / f"{case}.json", workdir / f"{case}.stdout.txt"
        cmd = joule_command(args, json_file, stdout_file, algo_command(case, params, args.repeat))

        row = {"joule_command": shlex.join(cmd), "cpu_model": cpu_model()}
        if args.dry_run:
            print("  " + row["joule_command"])
            return None

        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.returncode != 0 or not json_file.exists():
            raise RuntimeError(f"joule-profiler a échoué (code {proc.returncode}) : {proc.stderr.strip()[-500:]}")

        report = json.loads(json_file.read_text(encoding="utf-8"))
        stdout_text = stdout_file.read_text(encoding="utf-8") if stdout_file.exists() else proc.stdout

    row.update(parse_report(report, stdout_text, args.repeat))
    if row["exit_code"] not in (0, None):
        raise RuntimeError(f"le cas {case} s'est terminé avec le code {row['exit_code']}")
    return row


def summary(row):
    r = row["repeat"]
    return f"package {row['package_j'] / r:.2f} J/run, dram {row['dram_j'] / r:.2f} J/run"
