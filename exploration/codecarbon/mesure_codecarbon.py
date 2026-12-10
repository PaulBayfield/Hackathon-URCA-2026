"""Mesure d'un cas avec CodeCarbon, dans le même processus. Utilisé par exploration/main.py.

setup() est fait hors mesure, puis CodeCarbon mesure `repeat` appels à run().
Le pays est fixé (mode offline) pour que l'intensité carbone ne dépende pas de la localisation.
"""
import logging
import time
from pathlib import Path

from fisher_kpp.cli import create

NAME = "codecarbon"
OUTPUT = Path(__file__).resolve().parent / "results.csv"
COLUMNS = [
    "cpu_energy_kwh", "ram_energy_kwh", "gpu_energy_kwh",
    "emissions_kg", "emissions_per_run_kg", "cpu_power_w", "ram_power_w",
    "country_iso_code", "cpu_count", "codecarbon_version", "tracking_mode",
]


def unavailable(args):
    """Raison pour laquelle l'outil ne peut pas tourner, ou None."""
    try:
        import codecarbon  # noqa: F401
    except ImportError:
        return "codecarbon n'est pas installé (lancer avec `uv run --with codecarbon ...`)"
    return None


def measure(case, params, args):
    from codecarbon import OfflineEmissionsTracker

    logging.getLogger("codecarbon").setLevel(logging.ERROR)
    algorithm = create(case, **params)
    algorithm.setup()  # hors mesure

    tracker = OfflineEmissionsTracker(
        project_name=f"fisher-kpp-{case}",
        country_iso_code=args.country,
        measure_power_secs=args.measure_power_secs,
        tracking_mode="process",
        output_methods=[],  # pas d'emissions.csv de CodeCarbon : main.py écrit son propre CSV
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
    return {
        "duration_s": duration,
        "duration_per_run_s": duration / args.repeat,
        "energy_kwh": data.energy_consumed,
        "energy_per_run_kwh": data.energy_consumed / args.repeat,
        "cpu_energy_kwh": data.cpu_energy,
        "ram_energy_kwh": data.ram_energy,
        "gpu_energy_kwh": data.gpu_energy,
        "emissions_kg": data.emissions,
        "emissions_per_run_kg": data.emissions / args.repeat,
        "cpu_power_w": data.cpu_power,
        "ram_power_w": data.ram_power,
        "country_iso_code": data.country_iso_code,
        "cpu_model": data.cpu_model,
        "cpu_count": data.cpu_count,
        "codecarbon_version": data.codecarbon_version,
        "tracking_mode": data.tracking_mode,
    }


def summary(row):
    return f"{row['emissions_per_run_kg'] * 1e6:.4f} mgCO2eq/run"
