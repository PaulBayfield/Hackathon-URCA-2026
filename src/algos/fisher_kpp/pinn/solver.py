"""Algo 3, PINN avec ScimBa. Repris de exploration/algo3/run.py."""
import torch
from scimba_torch.utils.scimba_tensors import LabelTensor

from fisher_kpp import NUM_THREADS
from fisher_kpp.base import Algorithm
from fisher_kpp.params import AMP, D, RHO, SEED, SIGMA, T
from fisher_kpp.pinn.model import build_pinn

N_GRID = 129  # points par côté pour évaluer le réseau


def evaluate_grid(solver, n: int = N_GRID) -> torch.Tensor:
    """Calcule u à t = T sur une grille n x n. La case [i, j] est le point (i/(n-1), j/(n-1))."""
    s = torch.linspace(0.0, 1.0, n)
    X, Y = torch.meshgrid(s, s, indexing="ij")
    x = LabelTensor(torch.stack([X.ravel(), Y.ravel()], dim=1))
    t = LabelTensor(torch.full((n * n, 1), T))
    mu = LabelTensor(torch.full((n * n, 1), D))

    with torch.no_grad():
        u = solver.space.evaluate(t, x, mu).w

    return u.reshape(n, n)


class PinnTraining(Algorithm):
    """Mesure l'entraînement. Chaque run() repart d'un réseau neuf."""

    def __init__(self, config="petit", epochs=200, n_collocation=2000):
        self.config, self.epochs, self.n_collocation = config, epochs, n_collocation

    def train(self, epochs):
        torch.manual_seed(SEED)  # pour refaire le même entraînement à chaque fois
        solver = build_pinn(self.config, D, RHO, T, SIGMA, AMP)
        solver.solve(epochs=epochs, n_collocation=self.n_collocation, silent=True)

        return solver

    def setup(self):
        torch.set_num_threads(NUM_THREADS)

        # Le premier entraînement charge beaucoup de modules de torch.
        # On en fait un petit ici pour que ce chargement ne soit pas mesuré.
        self.train(epochs=1)

    def run(self):
        return self.train(self.epochs)


class PinnEvaluation(PinnTraining):
    """Mesure seulement l'évaluation. Le réseau est entraîné avant, dans setup()."""

    def setup(self):
        super().setup()
        self.solver = self.train(self.epochs)

    def run(self):
        return evaluate_grid(self.solver)
