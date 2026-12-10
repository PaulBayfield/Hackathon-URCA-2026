"""Mesure l'énergie des 3 algorithmes Fisher-KPP et écrit un CSV par outil pour l'UI.

Algorithmes (package fisher_kpp), la colonne `algo` du CSV porte le nom du module :
    algo 1, finite_differences : fd-naive, fd-lu
    algo 2, finite_elements    : p1-consistent, p1-lumped
    algo 3, pinn               : pinn-train, pinn-eval

Outils de mesure (package fisher_kpp.benchmark), un CSV par outil dans results/ :
    mesure_codecarbon     estimation logicielle, tourne partout        -> results/codecarbon.csv
    mesure_jouleprofiler  compteurs RAPL, Linux seulement              -> results/jouleprofiler.csv

Les deux CSV ont les mêmes colonnes communes (case, algo, duration_per_run_s, energy_per_run_kwh...)
puis des colonnes propres à l'outil. Un outil indisponible (ex. Joule Profiler sous Windows) est sauté.

Lancement, depuis src/algos :
    uv run python main.py
    uv run python main.py --tools codecarbon --cases fd-lu p1-lumped --repeat 20
    uv run python main.py --tools jouleprofiler --sudo --joule-args="-D profiler.rapl_backend=powercap"
    uv run python main.py --tools jouleprofiler --dry-run   # affiche les commandes sans les lancer
"""
import fisher_kpp  # noqa: F401  en premier : fixe la limite de threads avant numpy et torch

import argparse
import csv
import importlib
import platform
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fisher_kpp import NUM_THREADS
from fisher_kpp.cli import GRID_CASES, PINN_CASES

RESULTS_DIR = Path(__file__).resolve().parent / "results"
TOOLS = ("codecarbon", "jouleprofiler")  # module fisher_kpp.benchmark.mesure_<outil>

ALL_CASES = GRID_CASES + PINN_CASES
ALGO_FAMILY = {
    "fd-naive": "finite_differences", "fd-lu": "finite_differences",
    "p1-consistent": "finite_elements", "p1-lumped": "finite_elements",
    "pinn-train": "pinn", "pinn-eval": "pinn",
}

COMMON_COLUMNS = [
    "timestamp", "session_id", "tool", "case", "algo", "n", "nt", "config", "epochs", "n_collocation",
    "repeat", "duration_s", "duration_per_run_s", "energy_kwh", "energy_per_run_kwh",
]
FOOTER_COLUMNS = ["cpu_model", "num_threads", "os", "python_version", "status", "error"]


def case_params(case, args):
    """Paramètres passés au constructeur de l'algorithme pour ce cas."""
    if case in GRID_CASES:
        return {"n": args.n, "nt": args.nt}
    return {"config": args.config, "epochs": args.epochs, "n_collocation": args.n_collocation}


def write_rows(rows, output, columns, overwrite):
    """Ajoute les lignes au CSV, ou le recrée avec --overwrite. Refuse d'ajouter sous un autre en-tête."""
    output.parent.mkdir(parents=True, exist_ok=True)
    new_file = overwrite or not output.exists() or output.stat().st_size == 0
    if not new_file:
        with output.open(newline="", encoding="utf-8") as f:
            header = next(csv.reader(f), [])
        if header != columns:
            raise SystemExit(f"{output} a d'autres colonnes que ce script : relancer avec --overwrite")
    with output.open("w" if new_file else "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
        if new_file:
            writer.writeheader()
        writer.writerows(rows)


def run_tool(module, args, session_id):
    """Mesure tous les cas demandés avec un outil, renvoie les lignes du CSV."""
    rows = []
    for case in args.cases:
        params = case_params(case, args)
        print(f"[{module.NAME}] [{case}] {params} x{args.repeat} ...", flush=True)
        row = {
            "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "session_id": session_id, "tool": module.NAME, "case": case, "algo": ALGO_FAMILY[case],
            "repeat": args.repeat, "num_threads": NUM_THREADS, "os": platform.platform(),
            "python_version": platform.python_version(), **params,
        }
        try:
            result = module.measure(case, params, args)
            if result is None:  # --dry-run
                continue
            row.update(result, status="ok")
            print(f"[{module.NAME}] [{case}] {row['duration_per_run_s']:.4f} s/run, "
                  f"{row['energy_per_run_kwh'] * 3.6e6:.2f} J/run, {module.summary(row)}", flush=True)
        except Exception as exc:  # un cas qui plante ne doit pas empêcher les autres
            print(f"[{module.NAME}] [{case}] ERREUR : {exc!r}", file=sys.stderr, flush=True)
            row.update(status="error", error=repr(exc))
        rows.append(row)
    return rows


def parse_args(argv):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--tools", nargs="+", choices=TOOLS, default=list(TOOLS), help="outils de mesure (défaut : tous)")
    p.add_argument("--cases", nargs="+", choices=ALL_CASES, default=list(ALL_CASES), help="cas à lancer (défaut : tous)")
    p.add_argument("--repeat", type=int, default=3, help="nombre de run() mesurés par cas")
    p.add_argument("--overwrite", action="store_true", help="écrase les CSV au lieu d'ajouter les lignes")
    p.add_argument("--results-dir", type=Path, default=RESULTS_DIR, help="dossier des CSV (<outil>.csv)")

    g = p.add_argument_group("FD et P1")
    g.add_argument("--n", type=int, default=64, help="intervalles par côté")
    g.add_argument("--nt", type=int, default=200, help="pas de temps")

    g = p.add_argument_group("PINN")
    g.add_argument("--config", choices=["petit", "grand"], default="petit", help="taille du réseau")
    g.add_argument("--epochs", type=int, default=200, help="époques d'entraînement")
    g.add_argument("--n-collocation", type=int, default=2000, help="points de collocation")

    g = p.add_argument_group("CodeCarbon")
    g.add_argument("--country", default="FRA", help="code ISO du pays pour l'intensité carbone")
    g.add_argument("--measure-power-secs", type=float, default=1.0, help="période d'échantillonnage")

    g = p.add_argument_group("Joule Profiler")
    g.add_argument("--joule-bin", default="joule-profiler", help="exécutable Joule Profiler")
    g.add_argument("--joule-args", default="", help="options globales en plus, ex. \"-D profiler.rapl_backend=powercap\"")
    g.add_argument("--token-pattern", default="__[A-Z0-9_]+__", help="regex des marqueurs de phase")
    g.add_argument("--sudo", action="store_true", help="lance joule-profiler avec sudo (backend powercap)")
    g.add_argument("--keep-raw", type=Path, help="dossier où garder les JSON bruts")
    g.add_argument("--dry-run", action="store_true", help="affiche les commandes sans rien lancer ni écrire")

    args = p.parse_args(argv)
    if args.repeat < 1:
        p.error("--repeat doit valoir au moins 1")
    return args


def main(argv=None):
    args = parse_args(argv)
    session_id = uuid.uuid4().hex[:8]  # le même pour tous les outils d'un lancement, pour les comparer

    for tool in args.tools:
        if args.dry_run and tool != "jouleprofiler":
            continue  # --dry-run ne concerne que Joule Profiler
        module = importlib.import_module(f"fisher_kpp.benchmark.mesure_{tool}")
        reason = module.unavailable(args)
        if reason:
            print(f"[{tool}] ignoré : {reason}", file=sys.stderr)
            continue

        rows = run_tool(module, args, session_id)
        if rows:
            columns = COMMON_COLUMNS + module.COLUMNS + FOOTER_COLUMNS
            output = args.results_dir / f"{tool}.csv"
            write_rows(rows, output, columns, args.overwrite)
            print(f"[{tool}] {len(rows)} ligne(s) ecrite(s) dans {output}")


if __name__ == "__main__":
    main()
