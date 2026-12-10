"""Vérifie la lecture des rapports Joule Profiler et la commande lancée, sans avoir besoin de Joule Profiler."""
import subprocess
import sys
from pathlib import Path

import pytest

from fisher_kpp.benchmark import mesure_jouleprofiler as jp

MAIN = Path(__file__).resolve().parents[1] / "main.py"


def metric(name, value):
    return {"name": name, "value": value, "unit": "µJ", "source": "powercap"}


# Même forme que l'exemple JSON de la documentation de Joule Profiler, avec les marqueurs de fisher_kpp.cli
REPORT = {
    "command": "python -c ...",
    "token_pattern": "__[A-Z0-9_]+__",
    "exit_code": 0,
    "phases": [
        {"index": 0, "start_token": "START", "end_token": "__CALCUL__", "duration_ms": 500,
         "metrics": [metric("PACKAGE-0", 4_000_000), metric("DRAM-0", 500_000)]},
        {"index": 1, "start_token": "__CALCUL__", "end_token": "__FIN__", "duration_ms": 414,
         "metrics": [metric("PACKAGE-0", 6_000_000), metric("CORE-0", 4_000_000), metric("UNCORE-0", 1_000_000),
                     metric("DRAM-0", 1_500_000), metric("PSYS", 9_000_000)]},
        {"index": 2, "start_token": "__FIN__", "end_token": "END", "duration_ms": 2, "metrics": []},
    ],
}
STDOUT = "__CALCUL__\n__FIN__\nfd-lu {'n': 64, 'nt': 200} : 0.1379 s par calcul (x3)\n"


def test_parse_report_garde_la_phase_mesuree():
    row = jp.parse_report(REPORT, STDOUT, repeat=3)

    assert row["energy_j"] == pytest.approx(7.5)  # PACKAGE + DRAM, en joules
    assert row["energy_per_run_j"] == pytest.approx(2.5)
    assert row["energy_kwh"] == pytest.approx(7.5 / 3.6e6)
    assert (row["package_j"], row["core_j"], row["dram_j"], row["psys_j"]) == pytest.approx((6, 4, 1.5, 9))
    assert row["duration_s"] == pytest.approx(0.414)
    assert row["duration_per_run_s"] == pytest.approx(0.1379)  # durée chronométrée par la CLI
    assert row["setup_energy_j"] == pytest.approx(4.5)


def test_parse_report_sans_package_prend_psys():
    report = {"phases": [{"start_token": "__CALCUL__", "end_token": "__FIN__", "duration_ms": 1000,
                          "metrics": [metric("PSYS", 2_000_000)]}]}
    assert jp.parse_report(report, "", repeat=1)["energy_j"] == pytest.approx(2.0)


def test_parse_report_sans_marqueurs():
    report = {"phases": [{"start_token": "START", "end_token": "END", "duration_ms": 1, "metrics": []}]}
    with pytest.raises(RuntimeError, match="__CALCUL__"):
        jp.parse_report(report, "", repeat=1)


def test_dry_run_affiche_la_commande():
    out = subprocess.run(
        [sys.executable, str(MAIN), "--tools", "jouleprofiler", "--dry-run", "--cases", "fd-lu"],
        capture_output=True, text=True, check=True,
    ).stdout
    assert "joule-profiler --output-format json" in out
    assert "run fd-lu --repeat 3 --n 64 --nt 200" in out
