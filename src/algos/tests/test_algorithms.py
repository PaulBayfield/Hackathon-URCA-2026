"""Vérifie qu'on obtient exactement les mêmes résultats que les codes de exploration/."""
import os
import subprocess
import sys

from fisher_kpp import params  # à importer avant numpy pour la limite de threads
from fisher_kpp.cli import GRID_CASES, PINN_CASES, create, main

import numpy as np
import pytest

from exploration.algo1 import fd
from exploration.algo2 import fisher_kpp_p1 as p1
from exploration.algo3 import run as pinn

ORIGINALS = {
    "fd-naive": lambda n, nt: fd.solve(n, nt, "naive"),
    "fd-lu": lambda n, nt: fd.solve(n, nt, "lu"),
    "p1-consistent": lambda n, nt: p1.resoudre(n, nt),
    "p1-lumped": lambda n, nt: p1.resoudre(n, nt, lumpee=True),
}
SMALL_PINN = dict(config="petit", epochs=2, n_collocation=200)


@pytest.mark.parametrize("original", [fd, p1, pinn])
def test_same_problem(original):
    for name in ("D", "RHO", "T", "SIGMA", "AMP"):
        assert getattr(params, name) == getattr(original, name)


@pytest.mark.parametrize("case", GRID_CASES)
def test_grid_matches_original(case):
    u = create(case, n=32, nt=100).run()

    assert u.shape == (33, 33)
    np.testing.assert_array_equal(u, ORIGINALS[case](32, 100))


def test_grid_methods_agree():
    reference = create("fd-lu", n=64, nt=200).run()
    for case in GRID_CASES:
        assert np.abs(create(case, n=64, nt=200).run() - reference).max() < 5e-3, case


def test_pinn_matches_original_and_repeats():
    training = create("pinn-train", **SMALL_PINN)
    training.setup()
    evaluation = create("pinn-eval", **SMALL_PINN)
    evaluation.setup()

    pinn.torch.manual_seed(pinn.SEED)
    original = pinn.build_pinn("petit", pinn.D, pinn.RHO, pinn.T, pinn.SIGMA, pinn.AMP)
    original.solve(epochs=2, n_collocation=200, silent=True)
    expected = pinn.evaluate_grid(original)

    assert (pinn.evaluate_grid(training.run()) == expected).all()
    assert (pinn.evaluate_grid(training.run()) == expected).all()
    assert (evaluation.run() == expected).all()


@pytest.mark.parametrize("case", GRID_CASES + PINN_CASES)
def test_cli(case, capsys):
    options = ["--n", "8", "--nt", "5"] if case in GRID_CASES else ["--epochs", "1", "--n-collocation", "50"]
    main(["run", case, "--repeat", "2", *options])

    begin, end, summary = capsys.readouterr().out.splitlines()  # échoue si une ligne de plus s'affiche
    assert (begin, end) == ("__CALCUL__", "__FIN__")
    assert summary.startswith(case)


def test_importing_numpy_first_is_an_error():
    env = {k: v for k, v in os.environ.items() if k != "OMP_NUM_THREADS"}
    result = subprocess.run(
        [sys.executable, "-c", "import numpy, fisher_kpp"], env=env, capture_output=True, text=True
    )

    assert "RuntimeError" in result.stderr
