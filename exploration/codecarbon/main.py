"""Mesure l'énergie des 3 algorithmes Fisher-KPP avec CodeCarbon et écrit un CSV pour l'UI.

Algorithmes (package src/algos/fisher_kpp) :
    algo 1, différences finies : fd-naive, fd-lu
    algo 2, éléments finis P1  : p1-consistent, p1-lumped
    algo 3, PINN (ScimBa)      : pinn-train, pinn-eval

Pour chaque cas : setup() hors mesure, puis CodeCarbon mesure `repeat` appels à run().
Une ligne par cas est ajoutée au CSV (valeurs totales et ramenées à un seul run).

Lancement, depuis src/algos (pour avoir l'environnement du package) :
    uv run --with codecarbon python ../../exploration/codecarbon/main.py
    uv run --with codecarbon python ../../exploration/codecarbon/main.py --cases fd-lu p1-lumped --n 128 --nt 400 --repeat 5
"""
import fisher_kpp  # noqa: F401  en premier : fixe la limite de threads avant numpy et torch

import argparse
import csv
import logging
import platform
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from codecarbon import OfflineEmissionsTracker

from fisher_kpp import NUM_THREADS
from fisher_kpp.cli import GRID_CASES, PINN_CASES, create

ALL_CASES = GRID_CASES + PINN_CASES
ALGO_FAMILY = {
    "fd-naive": "differences_finies", "fd-lu": "differences_finies",
    "p1-consistent": "elements_finis_p1", "p1-lumped": "elements_finis_p1",
    "pinn-train": "pinn", "pinn-eval": "pinn",
}
DEFAULT_OUTPUT = Path(__file__).resolve().parent / "results.csv"

COLUMNS = [
    "timestamp", "session_id", "case", "algo", "n", "nt", "config", "epochs", "n_collocation",
    "repeat", "duration_s", "duration_per_run_s",
    "energy_kwh", "energy_per_run_kwh", "cpu_energy_kwh", "ram_energy_kwh", "gpu_energy_kwh",
    "emissions_kg", "emissions_per_run_kg", "cpu_power_w", "ram_power_w",
    "country_iso_code", "cpu_model", "cpu_count", "num_threads", "os", "python_version",
    "codecarbon_version", "tracking_mode", "status", "error",
]


def case_params(case, args):
    """Paramètres passés au constructeur de l'algorithme pour ce cas."""
    if case in GRID_CASES:
        return {"n": args.n, "nt": args.nt}
    return {"config": args.config, "epochs": args.epochs, "n_collocation": args.n_collocation}


def measure(case, params, args, session_id):
    """Prépare l'algorithme, mesure `repeat` run() avec CodeCarbon, renvoie une ligne du CSV."""
    row = {
        "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "session_id": session_id, "case": case, "algo": ALGO_FAMILY[case],
        "repeat": args.repeat, "num_threads": NUM_THREADS,
        "os": platform.platform(), "python_version": platform.python_version(),
        **params,
    }

    algorithm = create(case, **params)
    algorithm.setup()  # hors mesure

    tracker = OfflineEmissionsTracker(
        project_name=f"fisher-kpp-{case}",
        country_iso_code=args.country,
        measure_power_secs=args.measure_power_secs,
        tracking_mode="process",
        output_methods=[],  # pas d'emissions.csv de CodeCarbon : on écrit notre propre CSV
        log_level="error",
    )
    tracker.start()
    t0 = time.perf_counter()
    try:
        for _ in range(args.repeat):
            algorithm.run()
    finally:
        duration = time.perf_counter() - t0
        tracker.stop()

    data = tracker.final_emissions_data
    energy = data.energy_consumed
    emissions = data.emissions
    row.update({
        "duration_s": duration,
        "duration_per_run_s": duration / args.repeat,
        "energy_kwh": energy,
        "energy_per_run_kwh": energy / args.repeat,
        "cpu_energy_kwh": data.cpu_energy,
        "ram_energy_kwh": data.ram_energy,
        "gpu_energy_kwh": data.gpu_energy,
        "emissions_kg": emissions,
        "emissions_per_run_kg": emissions / args.repeat,
        "cpu_power_w": data.cpu_power,
        "ram_power_w": data.ram_power,
        "country_iso_code": data.country_iso_code,
        "cpu_model": data.cpu_model,
        "cpu_count": data.cpu_count,
        "codecarbon_version": data.codecarbon_version,
        "tracking_mode": data.tracking_mode,
        "status": "ok",
    })
    return row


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
    p.add_argument("--country", default="FRA", help="code ISO du pays pour l'intensité carbone")
    p.add_argument("--measure-power-secs", type=float, default=1.0, help="période d'échantillonnage CodeCarbon")
    p.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="fichier CSV de sortie")
    p.add_argument("--overwrite", action="store_true", help="écrase le CSV au lieu d'ajouter les lignes")
    args = p.parse_args(argv)
    if args.repeat < 1:
        p.error("--repeat doit valoir au moins 1")
    return args


def main(argv=None):
    args = parse_args(argv)
    logging.getLogger("codecarbon").setLevel(logging.ERROR)
    session_id = uuid.uuid4().hex[:8]

    rows = []
    for case in args.cases:
        params = case_params(case, args)
        print(f"[{case}] {params} x{args.repeat} ...", flush=True)
        try:
            row = measure(case, params, args, session_id)
            print(f"[{case}] {row['duration_per_run_s']:.4f} s/run, "
                  f"{row['energy_per_run_kwh'] * 3.6e6:.2f} J/run, "
                  f"{row['emissions_per_run_kg'] * 1e6:.4f} mgCO2eq/run", flush=True)
        except Exception as exc:  # un cas qui plante ne doit pas empêcher les autres
            print(f"[{case}] ERREUR : {exc!r}", file=sys.stderr, flush=True)
            row = {"timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                   "session_id": session_id, "case": case, "algo": ALGO_FAMILY[case],
                   "repeat": args.repeat, **params, "status": "error", "error": repr(exc)}
        rows.append(row)

    write_rows(rows, args.output, args.overwrite)
    print(f"{len(rows)} ligne(s) ecrite(s) dans {args.output}")  # sans accent : console Windows cp1252


if __name__ == "__main__":
    main()
