"""Algo 3 : PINN ScimBa pour Fisher-KPP — entraînement puis évaluation.

Usage :
    uv run python src/algo3/run.py --config petit --epochs 200 --n-collocation 2000
"""

import argparse
import math
import os
import sys
import time

# --- Problème Fisher-KPP : du/dt = D*Lap(u) + RHO*u*(1-u) sur [0,1]^2 ---
D = 0.002
RHO = 1.0
T = 4.0
SIGMA = 0.08  # u0 = 0.5*exp(-((x-.5)^2+(y-.5)^2)/(2*SIGMA^2))
AMP = 0.5
# bord : u = 0 (Dirichlet)

# --- Mesure ---
SEED = 0
N_REPEATS = 5  # on rapporte la médiane
NUM_THREADS = 4  # même valeur pour tous (OMP_NUM_THREADS, torch.set_num_threads)

os.environ.setdefault("OMP_NUM_THREADS", str(NUM_THREADS))

import torch  # noqa: E402  (après OMP_NUM_THREADS)

from scimba_torch.utils.scimba_tensors import LabelTensor  # noqa: E402

sys.path.insert(0, os.path.dirname(__file__))
from exploration.algo3.model import CONFIGS, build_pinn  # noqa: E402

N_GRID = 129  # grille d'évaluation 129 x 129 à t = T


def evaluate_grid(solver, n: int = N_GRID) -> torch.Tensor:
    """Évalue u(T, x, y) sur une grille n x n de [0,1]^2 (x = i/(n-1))."""
    s = torch.linspace(0.0, 1.0, n)
    X, Y = torch.meshgrid(s, s, indexing="ij")
    x = LabelTensor(torch.stack([X.ravel(), Y.ravel()], dim=1))
    t = LabelTensor(torch.full((n * n, 1), T))
    mu = LabelTensor(torch.full((n * n, 1), D))
    with torch.no_grad():
        u = solver.space.evaluate(t, x, mu).w
    return u.reshape(n, n)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", choices=list(CONFIGS), default="petit")
    parser.add_argument("--epochs", type=int, default=200)
    parser.add_argument("--n-collocation", type=int, default=2000)
    args = parser.parse_args()

    torch.manual_seed(SEED)
    torch.set_num_threads(NUM_THREADS)

    solver = build_pinn(args.config, D, RHO, T, SIGMA, AMP)
    print(f"config={args.config} couches={CONFIGS[args.config]} ddl={solver.space.ndof}")

    t0 = time.perf_counter()
    solver.solve(epochs=args.epochs, n_collocation=args.n_collocation, verbose=True)
    t_train = time.perf_counter() - t0

    t0 = time.perf_counter()
    u = evaluate_grid(solver)
    t_eval = time.perf_counter() - t0

    # Indicateurs physiques (valeurs attendues : max ≈ 0.87, rayon ≈ 0.26)
    h = 1.0 / (N_GRID - 1)
    radius = math.sqrt((u > 0.5).sum().item() * h * h / math.pi)
    print(f"entrainement : {t_train:.1f} s, evaluation : {t_eval * 1e3:.1f} ms")
    print(f"loss finale : {solver.best_loss:.3e}")
    print(f"max u(T) = {u.max().item():.3f}, rayon (u > 0.5) = {radius:.3f}")


if __name__ == "__main__":
    main()
