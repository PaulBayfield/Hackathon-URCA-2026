"""Algo 1, différences finies. Repris de exploration/algo1/fd.py sans la partie GPU.

En temps, on utilise Crank-Nicolson pour la diffusion et Euler explicite pour la réaction.
Le résultat u est un tableau (n+1, n+1) avec le bord, et u[i, j] est la valeur au point (i/n, j/n).
"""
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import splu, spsolve

from fisher_kpp.base import Algorithm
from fisher_kpp.params import AMP, D, RHO, SIGMA, T

METHODS = ("naive", "lu")


def solve(n, nt, method):
    """Calcule la solution à t = T avec n intervalles par côté et nt pas de temps."""
    if method not in METHODS:
        raise ValueError(f"method doit être dans {METHODS}, reçu {method!r}")

    dt = T / nt
    m = n - 1  # on ne calcule que les points intérieurs car u vaut 0 au bord
    lap1d = sp.diags_array([1.0, -2.0, 1.0], offsets=[-1, 0, 1], shape=(m, m)) * n**2
    eye = sp.eye_array(m)
    # moitié du terme de diffusion sur un pas de temps
    half = 0.5 * dt * D * (sp.kron(lap1d, eye) + sp.kron(eye, lap1d))

    A = (sp.eye_array(m * m) + half).tocsr()  # appliquée à l'ancien u
    B = (sp.eye_array(m * m) - half).tocsc()  # système à résoudre à chaque pas, toujours le même

    x = np.linspace(0, 1, n + 1)[1:-1]
    g = np.exp(-((x - 0.5) ** 2) / (2 * SIGMA**2))
    u = AMP * np.outer(g, g).ravel()

    # "lu" factorise la matrice une seule fois, "naive" recommence à chaque pas.
    # Tout le reste est identique, y compris le solveur (SuperLU).
    if method == "lu":
        step = splu(B).solve
    else:
        step = lambda rhs: spsolve(B, rhs, use_umfpack=False)

    for _ in range(nt):
        u = step(A @ u + dt * RHO * u * (1 - u))

    return np.pad(u.reshape(m, m), 1)


class FiniteDifferences(Algorithm):
    def __init__(self, n=64, nt=200, method="lu"):
        self.n, self.nt, self.method = n, nt, method

    def run(self):
        return solve(self.n, self.nt, self.method)
