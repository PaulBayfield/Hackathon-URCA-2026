"""Algo 2, éléments finis P1. Repris de exploration/algo2/fisher_kpp_p1.py.

La grille a (n+1)^2 noeuds et chaque carré est coupé en deux triangles.
En temps, on utilise Crank-Nicolson pour la diffusion et Euler explicite pour la réaction.
À chaque pas on résout

    (M + dt/2 D K) u_nouveau = (M - dt/2 D K) u + dt RHO M [u (1 - u)]

où M est la matrice de masse et K la matrice de rigidité.
"""
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import splu

from fisher_kpp.base import Algorithm
from fisher_kpp.params import AMP, D, RHO, SIGMA, T


def condition_initiale(x, y):
    return AMP * np.exp(-((x - 0.5) ** 2 + (y - 0.5) ** 2) / (2 * SIGMA**2))


def maillage(n):
    """Renvoie les coordonnées des noeuds et les numéros des 3 sommets de chaque triangle."""
    c = np.linspace(0, 1, n + 1)
    X, Y = np.meshgrid(c, c, indexing="ij")
    num = np.arange((n + 1) ** 2).reshape(n + 1, n + 1)
    a, b, c, d = (s.ravel() for s in (num[:-1, :-1], num[1:, :-1], num[1:, 1:], num[:-1, 1:]))
    triangles = np.vstack([np.column_stack([a, b, c]), np.column_stack([a, c, d])])

    return X.ravel(), Y.ravel(), triangles


def assembler(x, y, triangles, lumpee=False):
    """Construit la matrice de rigidité K et la matrice de masse M."""
    xt, yt = x[triangles], y[triangles]  # une ligne par triangle

    # b / (2 aire) et c / (2 aire) sont les dérivées en x et en y des 3 fonctions de base
    b = np.roll(yt, -1, axis=1) - np.roll(yt, -2, axis=1)
    c = np.roll(xt, -2, axis=1) - np.roll(xt, -1, axis=1)
    aire = (np.abs((xt * b).sum(axis=1)) / 2)[:, None, None]

    # On calcule une matrice 3x3 par triangle, puis on les additionne dans la grande matrice
    K_tri = (b[:, :, None] * b[:, None, :] + c[:, :, None] * c[:, None, :]) / (4 * aire)
    M_tri = aire / 12 * (np.ones((3, 3)) + np.eye(3))
    lignes, colonnes = np.repeat(triangles, 3, axis=1).ravel(), np.tile(triangles, 3).ravel()

    N = len(x)
    K = sp.csr_matrix((K_tri.ravel(), (lignes, colonnes)), shape=(N, N))
    M = sp.csr_matrix((M_tri.ravel(), (lignes, colonnes)), shape=(N, N))

    if lumpee:  # on met la somme de chaque ligne sur la diagonale
        M = sp.diags(np.asarray(M.sum(axis=1)).ravel()).tocsr()

    return K, M


def resoudre(n, nt, lumpee=False):
    """Calcule la solution à t = T avec n intervalles par côté et nt pas de temps."""
    x, y, triangles = maillage(n)
    K, M = assembler(x, y, triangles, lumpee)

    # on ne garde que les noeuds intérieurs car u vaut 0 au bord
    interieur = np.flatnonzero((x > 0) & (x < 1) & (y > 0) & (y < 1))
    K, M = K[interieur][:, interieur], M[interieur][:, interieur]

    dt = T / nt
    gauche = (M + dt / 2 * D * K).tocsc()
    droite = (M - dt / 2 * D * K).tocsr()
    # la matrice de gauche ne change pas, donc on la factorise une seule fois
    lu = splu(gauche, permc_spec="MMD_AT_PLUS_A", options={"SymmetricMode": True})

    u = condition_initiale(x, y)[interieur]
    for _ in range(nt):
        u = lu.solve(droite @ u + dt * RHO * (M @ (u * (1 - u))))

    solution = np.zeros(len(x))
    solution[interieur] = u

    return solution.reshape(n + 1, n + 1)


class FiniteElements(Algorithm):
    """Avec lumped=True, la matrice de masse est rendue diagonale."""

    def __init__(self, n=64, nt=200, lumped=False):
        self.n, self.nt, self.lumped = n, nt, lumped

    def run(self):
        return resoudre(self.n, self.nt, lumpee=self.lumped)
