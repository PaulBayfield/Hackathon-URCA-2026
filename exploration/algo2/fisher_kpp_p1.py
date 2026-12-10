"""Fisher-KPP par éléments finis P1.

    du/dt = D Laplacien(u) + RHO u (1 - u)   sur le carré [0,1]^2,  u = 0 au bord

Espace : triangles P1 sur une grille régulière de (n+1)^2 noeuds.
Temps  : schéma IMEX. Crank-Nicolson pour la diffusion, Euler explicite pour la réaction :
    (M + dt/2 D K) u_nouveau = (M - dt/2 D K) u + dt RHO M [u (1 - u)]
M = matrice de masse, K = matrice de rigidité. La matrice de gauche ne change jamais :
on la factorise une seule fois, puis chaque pas de temps est une simple résolution.

Utilisation :
    from fisher_kpp_p1 import resoudre
    u = resoudre(n=64, nt=200)   # u(T), tableau (n+1) x (n+1)
"""

import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import splu

# Paramètres communs à toute l'équipe
D = 0.002
RHO = 1.0
T = 4.0
SIGMA = 0.08
AMP = 0.5


def condition_initiale(x, y):
    return AMP * np.exp(-((x - 0.5) ** 2 + (y - 0.5) ** 2) / (2 * SIGMA**2))


def maillage(n):
    """Chaque carré de la grille est coupé en deux triangles par sa diagonale."""
    c = np.linspace(0, 1, n + 1)
    X, Y = np.meshgrid(c, c, indexing="ij")
    num = np.arange((n + 1) ** 2).reshape(n + 1, n + 1)
    a, b, c, d = (s.ravel() for s in (num[:-1, :-1], num[1:, :-1], num[1:, 1:], num[:-1, 1:]))
    triangles = np.vstack([np.column_stack([a, b, c]), np.column_stack([a, c, d])])
    return X.ravel(), Y.ravel(), triangles


def assembler(x, y, triangles, lumpee=False):
    """Matrices de rigidité K et de masse M."""
    xt, yt = x[triangles], y[triangles]  # une ligne par triangle

    # Gradient des 3 fonctions de base (constant dans chaque triangle)
    b = np.roll(yt, -1, axis=1) - np.roll(yt, -2, axis=1)
    c = np.roll(xt, -2, axis=1) - np.roll(xt, -1, axis=1)
    aire = (np.abs((xt * b).sum(axis=1)) / 2)[:, None, None]

    # Petites matrices 3x3 de chaque triangle, puis assemblage dans la grande matrice
    K_tri = (b[:, :, None] * b[:, None, :] + c[:, :, None] * c[:, None, :]) / (4 * aire)
    M_tri = aire / 12 * (np.ones((3, 3)) + np.eye(3))
    lignes, colonnes = np.repeat(triangles, 3, axis=1).ravel(), np.tile(triangles, 3).ravel()
    N = len(x)
    K = sp.csr_matrix((K_tri.ravel(), (lignes, colonnes)), shape=(N, N))
    M = sp.csr_matrix((M_tri.ravel(), (lignes, colonnes)), shape=(N, N))
    if lumpee:  # toute la masse d'une ligne est regroupée sur la diagonale
        M = sp.diags(np.asarray(M.sum(axis=1)).ravel()).tocsr()
    return K, M


def resoudre(n, nt, lumpee=False):
    """Calcule u(T) avec n intervalles par côté et nt pas de temps.
    lumpee=False : masse consistante ; lumpee=True : masse diagonale."""
    x, y, triangles = maillage(n)
    K, M = assembler(x, y, triangles, lumpee)

    # u = 0 au bord : seuls les noeuds intérieurs sont des inconnues
    interieur = np.flatnonzero((x > 0) & (x < 1) & (y > 0) & (y < 1))
    K, M = K[interieur][:, interieur], M[interieur][:, interieur]

    dt = T / nt
    gauche = (M + dt / 2 * D * K).tocsc()
    droite = (M - dt / 2 * D * K).tocsr()
    lu = splu(gauche, permc_spec="MMD_AT_PLUS_A", options={"SymmetricMode": True})

    u = condition_initiale(x, y)[interieur]
    for _ in range(nt):
        u = lu.solve(droite @ u + dt * RHO * (M @ (u * (1 - u))))

    solution = np.zeros(len(x))
    solution[interieur] = u
    return solution.reshape(n + 1, n + 1)


def evaluer(u, m=128):
    """Valeurs de la solution P1 sur la grille de contrôle (m+1) x (m+1)."""
    n = len(u) - 1
    g = np.linspace(0, 1, m + 1)
    X, Y = np.meshgrid(g, g, indexing="ij")
    # Carré (i, j) qui contient chaque point, et position (p, q) dans ce carré
    i = np.minimum((X * n).astype(int), n - 1)
    j = np.minimum((Y * n).astype(int), n - 1)
    p, q = X * n - i, Y * n - j
    a, b, c, d = u[i, j], u[i + 1, j], u[i + 1, j + 1], u[i, j + 1]
    # Triangle (a, b, c) sous la diagonale, (a, c, d) au-dessus
    return np.where(p >= q, a + p * (b - a) + q * (c - b), a + q * (d - a) + p * (c - d))


if __name__ == "__main__":
    u = resoudre(n=64, nt=200)
    print(f"u(T) calculé sur {u.size} noeuds, maximum = {u.max():.4f}")
