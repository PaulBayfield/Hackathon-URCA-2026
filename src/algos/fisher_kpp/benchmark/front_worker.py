"""Processus de mesure d'un cas, lancé par export_front.py (sous Joule Profiler si disponible).

Le même processus est mesuré par les deux outils en même temps :
    - CodeCarbon, dans le processus, autour de chaque répétition ;
    - Joule Profiler, de l'extérieur, grâce aux marqueurs __Sk__ (début) et __Ek__ (fin) écrits sur stdout.

Déroulé :
    setup() hors mesure, puis un run() d'échauffement qui sert aussi à choisir la boucle (loop) ;
    pour chaque répétition k : tracker.start(), __Sk__, `loop` appels à run(), __Ek__, tracker.stop().

Le cas spécial `idle` dort pendant --idle-seconds : il sert à mesurer la puissance au repos.
Le résultat (durées, énergies CodeCarbon, sorties utiles à l'UI) est écrit en JSON dans --out.
"""
import fisher_kpp  # noqa: F401  en premier : limite de threads avant numpy et torch

import argparse
import json
import logging
import math
import time

import numpy as np

from fisher_kpp.cli import create


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("case")
    p.add_argument("--params", default="{}", help="paramètres du constructeur, en JSON")
    p.add_argument("--reps", type=int, default=5)
    p.add_argument("--loop", type=int, default=0, help="exécutions par répétition (0 : calibrée)")
    p.add_argument("--target-s", type=float, default=2.0, help="durée visée par répétition si --loop 0")
    p.add_argument("--idle-seconds", type=float, default=10.0)
    p.add_argument("--no-warmup", action="store_true", help="pas de run() d'échauffement (PINN entraînement)")
    p.add_argument("--codecarbon", action="store_true")
    p.add_argument("--country", default="FRA")
    p.add_argument("--out", required=True)
    p.add_argument("--save-output", help="fichier .npy : sortie du dernier run() (u à t = T)")
    p.add_argument("--pinn-extras", help="fichier .npz : champs du PINN à plusieurs instants + historique de perte")
    return p.parse_args(argv)


def make_tracker(args, name):
    from codecarbon import OfflineEmissionsTracker

    logging.getLogger("codecarbon").setLevel(logging.ERROR)
    return OfflineEmissionsTracker(
        project_name=name, country_iso_code=args.country, measure_power_secs=1,
        tracking_mode="machine", output_methods=[], log_level="error",
    )


def as_array(output):
    """Sortie de run() -> tableau numpy (le PINN d'entraînement renvoie le solveur)."""
    if hasattr(output, "space"):
        from fisher_kpp.pinn.solver import evaluate_grid

        output = evaluate_grid(output)
    if hasattr(output, "detach"):
        output = output.detach().cpu().numpy()
    return np.asarray(output, dtype=float)


def main(argv=None):
    args = parse_args(argv)
    params = json.loads(args.params)

    if args.case == "idle":
        work = lambda: time.sleep(args.idle_seconds)  # noqa: E731
        loop = 1
        warm = None
    else:
        if args.pinn_extras and args.case == "pinn-train":
            # chaque entraînement enregistre temps et énergie RAPL par itération (courbe du front)
            import fisher_kpp.pinn.solver as pinn_solver
            from fisher_kpp.pinn.extras import instrument

            build = pinn_solver.build_pinn
            pinn_solver.build_pinn = lambda *a, **kw: instrument(build(*a, **kw))
        algorithm = create(args.case, **params)
        algorithm.setup()
        work = algorithm.run
        warm = None
        if not args.no_warmup:
            t0 = time.perf_counter()
            work()
            warm = time.perf_counter() - t0
        loop = args.loop or max(1, math.ceil(args.target_s / max(warm or args.target_s, 1e-6)))

    durations, cc_rows, output = [], [], None
    for k in range(args.reps):
        tracker = make_tracker(args, f"{args.case}-r{k}") if args.codecarbon else None
        if tracker:
            tracker.start()
        print(f"__S{k}__", flush=True)
        t0 = time.perf_counter()
        for _ in range(loop):
            output = work()
        dt = time.perf_counter() - t0
        print(f"__E{k}__", flush=True)
        durations.append(dt)
        if tracker:
            tracker.stop()
            d = tracker.final_emissions_data
            cc_rows.append({
                "duration": d.duration, "cpu_energy": d.cpu_energy, "ram_energy": d.ram_energy,
                "gpu_energy": d.gpu_energy, "energy_consumed": d.energy_consumed, "emissions": d.emissions,
                "cpu_power": d.cpu_power, "ram_power": d.ram_power, "cpu_model": d.cpu_model,
                "codecarbon_version": d.codecarbon_version, "country_iso_code": d.country_iso_code,
            })

    result = {"case": args.case, "params": params, "loop": loop, "warmupS": warm,
              "durationsS": durations, "codecarbon": cc_rows}

    if args.save_output and output is not None:
        np.save(args.save_output, as_array(output))

    if args.pinn_extras and output is not None:
        from fisher_kpp.pinn.extras import pinn_extras

        solver = output if hasattr(output, "space") else algorithm.solver
        np.savez(args.pinn_extras, **pinn_extras(solver))

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f)


if __name__ == "__main__":
    main()
