"""Paramètres du problème, les mêmes pour les trois algorithmes.

    du/dt = D Laplacien(u) + RHO u (1 - u)   sur [0,1]^2, u = 0 au bord
    u0 = AMP exp(-((x - 0.5)^2 + (y - 0.5)^2) / (2 SIGMA^2))
"""
D = 0.002
RHO = 1.0
T = 4.0
SIGMA = 0.08
AMP = 0.5

SEED = 0
