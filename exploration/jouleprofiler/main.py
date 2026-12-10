"""Mesure l'énergie des 3 algorithmes Fisher-KPP avec Joule Profiler et écrit un CSV pour l'UI.

Même principe que exploration/codecarbon/main.py, mais avec Joule Profiler (https://joule-profiler.github.io/),
qui lit les compteurs RAPL : Linux seulement, CPU Intel, droits root ou kernel.perf_event_paranoid=0.

Pour chaque cas, on lance la CLI du package sous Joule Profiler :
    joule-profiler --output-format json -o <fichier> profile --stdout-file <fichier> -- python -c ... run <cas> ...
La CLI fait setup(), écrit __CALCUL__, fait `repeat` run(), puis écrit __FIN__. Joule Profiler découpe
la mesure à chaque marqueur : on garde la phase __CALCUL__ -> __FIN__ (et la préparation, à part).

Lancement, depuis src/algos (pour avoir l'environnement du package) :
    uv run python ../../exploration/jouleprofiler/main.py
    uv run python ../../exploration/jouleprofiler/main.py --sudo --joule-args="-D profiler.rapl_backend=powercap"
    uv run python ../../exploration/jouleprofiler/main.py --dry-run     # affiche les commandes sans les lancer
"""
import argparse
import csv
import json
import platform
import re
import shlex
import subprocess
import sys
import tempfile
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from fisher_kpp import NUM_THREADS
from fisher_kpp.cli import GRID_CASES, PINN_CASES

ALL_CASES = GRID_CASES + PINN_CASES
ALGO_FAMILY = {
    "fd-naive": "differences_finies", "fd-lu": "differences_finies",
    "p1-consistent": "elements_finis_p1", "p1-lumped": "elements_finis_p1",
    "pinn-train": "pinn", "pinn-eval": "pinn",
}
START, END = "__CALCUL__", "__FIN__"  # marqueurs écrits par fisher_kpp.cli
DEFAULT_OUTPUT = Path(__file__).resolve().parent / "results.csv"
J_PER_KWH = 3.6e6
UNIT_TO_J = {"µJ": 1e-6, "uJ": 1e-6, "mJ": 1e-3, "J": 1.0}

# Domaines RAPL regroupés par préfixe : PACKAGE-0 et PACKAGE-1 vont dans package_j, etc.
DOMAINS = ("package", "core", "uncore", "dram", "psys")

COLUMNS = [
    "timestamp", "session_id", "case", "algo", "n", "nt", "config", "epochs", "n_collocation",
    "repeat", "duration_s", "duration_per_run_s",
    "energy_j", "energy_per_run_j", "energy_kwh", "energy_per_run_kwh",
    *(f"{d}_j" for d in DOMAINS), "other_j",
    "setup_duration_s", "setup_energy_j",
    "cpu_model", "num_threads", "os", "python_version", "joule_command", "exit_code",
    "raw_metrics", "status", "error",
]


def case_params(case, args):
    if case in GRID_CASES:
        return {"n": args.n, "nt": args.nt}
    return {"config": args.config, "epochs": args.epochs, "n_collocation": args.n_collocation}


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


def measure(case, params, args, session_id, workdir):
    inner = algo_command(case, params, args.repeat)
    json_file, stdout_file = workdir / f"{case}.json", workdir / f"{case}.stdout.txt"
    cmd = joule_command(args, json_file, stdout_file, inner)

    row = {"joule_command": shlex.join(cmd)}
    if args.dry_run:
        print("  " + row["joule_command"])
        return {**row, "status": "dry-run"}

    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0 or not json_file.exists():
        raise RuntimeError(f"joule-profiler a échoué (code {proc.returncode}) : {proc.stderr.strip()[-500:]}")

    report = json.loads(json_file.read_text(encoding="utf-8"))
    stdout_text = stdout_file.read_text(encoding="utf-8") if stdout_file.exists() else proc.stdout
    row.update(parse_report(report, stdout_text, args.repeat))
    if row["exit_code"] not in (0, None):
        raise RuntimeError(f"le cas {case} s'est terminé avec le code {row['exit_code']}")
    return {**row, "status": "ok"}


def write_rows(rows, output, overwrite):
    output.parent.mkdir(parents=True, exist_ok=True)
    new_file = overwrite or not output.exists() or output.stat().st_size == 0
    with output.open("w" if new_file else "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=COLUMNS, extrasaction="ignore")
        if new_file:
            writer.writeheader()
        writer.writerows(rows)


def parse_args(argv):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--cases", nargs="+", choices=ALL_CASES, default=list(ALL_CASES), help="cas à lancer (défaut : tous)")
    p.add_argument("--repeat", type=int, default=3, help="nombre de run() mesurés par cas")
    p.add_argument("--n", type=int, default=64, help="intervalles par côté (FD et P1)")
    p.add_argument("--nt", type=int, default=200, help="pas de temps (FD et P1)")
    p.add_argument("--config", choices=["petit", "grand"], default="petit", help="taille du réseau (PINN)")
    p.add_argument("--epochs", type=int, default=200, help="époques d'entraînement (PINN)")
    p.add_argument("--n-collocation", type=int, default=2000, help="points de collocation (PINN)")
    p.add_argument("--joule-bin", default="joule-profiler", help="exécutable Joule Profiler")
    p.add_argument("--joule-args", default="", help="options globales en plus, ex. \"-D profiler.rapl_backend=powercap\"")
    p.add_argument("--token-pattern", default="__[A-Z0-9_]+__", help="regex des marqueurs de phase")
    p.add_argument("--sudo", action="store_true", help="lance joule-profiler avec sudo (backend powercap)")
    p.add_argument("--keep-raw", type=Path, help="dossier où garder les JSON bruts de Joule Profiler")
    p.add_argument("--dry-run", action="store_true", help="affiche les commandes sans rien lancer ni écrire")
    p.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="fichier CSV de sortie")
    p.add_argument("--overwrite", action="store_true", help="écrase le CSV au lieu d'ajouter les lignes")
    args = p.parse_args(argv)
    if args.repeat < 1:
        p.error("--repeat doit valoir au moins 1")
    return args


def main(argv=None):
    args = parse_args(argv)
    if not args.dry_run and not sys.platform.startswith("linux"):
        sys.exit("Joule Profiler ne fonctionne que sous Linux (RAPL). Utiliser --dry-run pour voir les commandes.")

    session_id = uuid.uuid4().hex[:8]
    with tempfile.TemporaryDirectory(prefix="joule-") as tmp:
        workdir = args.keep_raw or Path(tmp)
        workdir.mkdir(parents=True, exist_ok=True)

        rows = []
        for case in args.cases:
            params = case_params(case, args)
            print(f"[{case}] {params} x{args.repeat} ...", flush=True)
            base = {
                "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "session_id": session_id, "case": case, "algo": ALGO_FAMILY[case], "repeat": args.repeat,
                "num_threads": NUM_THREADS, "cpu_model": cpu_model(), "os": platform.platform(),
                "python_version": platform.python_version(), **params,
            }
            try:
                row = {**base, **measure(case, params, args, session_id, workdir)}
                if row["status"] == "ok":
                    print(f"[{case}] {row['duration_per_run_s']:.4f} s/run, {row['energy_per_run_j']:.2f} J/run", flush=True)
            except Exception as exc:  # un cas qui plante ne doit pas empêcher les autres
                print(f"[{case}] ERREUR : {exc}", file=sys.stderr, flush=True)
                row = {**base, "status": "error", "error": str(exc)}
            rows.append(row)

    if args.dry_run:
        return
    write_rows(rows, args.output, args.overwrite)
    print(f"{len(rows)} ligne(s) ecrite(s) dans {args.output}")


if __name__ == "__main__":
    main()
