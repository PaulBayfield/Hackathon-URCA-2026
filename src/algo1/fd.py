# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy"]
# ///
"""Fisher-KPP 2D par différences finies, IMEX : Crank-Nicolson (diffusion) + Euler explicite (réaction).

    uv run src/algo1/fd.py check            # vérifications
    uv run src/algo1/fd.py bench            # balayage complet -> results.csv
    uv run src/algo1/fd.py run 128 400 lu   # un seul calcul, à envelopper par un profileur d'énergie

Ajouter « gpu » en dernier argument pour calculer sur GPU (« cpu » par défaut), avec le CuPy de la machine :

    uv run --with "cupy-cuda13x[ctk]" src/algo1/fd.py bench gpu   # NVIDIA
    uv run --with cupy-rocm-7-0 src/algo1/fd.py bench gpu         # AMD, ROCm 7 installé

Convention : u[i, j] = u(i/n, j/n), tableau (n+1, n+1), bord compris.
"""
import os

NUM_THREADS = 4
os.environ["OMP_NUM_THREADS"] = str(NUM_THREADS)  # lu par OpenBLAS au chargement : avant numpy

import csv
import sys
import time
from pathlib import Path
from statistics import median

import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import splu, spsolve

D, RHO, T, SIGMA, AMP = 0.002, 1.0, 4.0, 0.08, 0.5
N_LIST = [32, 64, 128]
NT_LIST = [100, 200, 400]
N_REPEATS = 5

HERE = Path(__file__).parent
METHODS = ("naive", "lu")
DEVICES = ("cpu", "gpu")


def solve(n, nt, method, device="cpu"):
    """Solution à t = T (tableau numpy, quel que soit device).

    method : "naive" (système résolu de zéro à chaque pas) ou "lu" (factorisé une fois).
    device : "cpu" ou "gpu". Sur "gpu", la boucle en temps et les résolutions triangulaires sont sur
    GPU, mais la factorisation reste sur CPU : CuPy n'a pas de LU creuse sur GPU. Sans GPU
    utilisable, erreur plutôt que repli silencieux sur CPU, qui fausserait les mesures.
    """
    if method not in METHODS:
        raise ValueError(f"method doit être dans {METHODS}, reçu {method!r}")
    if device not in DEVICES:
        raise ValueError(f"device doit être dans {DEVICES}, reçu {device!r}")

    dt = T / nt
    m = n - 1  # nœuds intérieurs par côté ; le bord vaut 0 et n'est pas une inconnue
    lap1d = sp.diags_array([1.0, -2.0, 1.0], offsets=[-1, 0, 1], shape=(m, m)) * n**2
    eye = sp.eye_array(m)
    half = 0.5 * dt * D * (sp.kron(lap1d, eye) + sp.kron(eye, lap1d))

    A = (sp.eye_array(m * m) + half).tocsr()  # partie explicite
    B = (sp.eye_array(m * m) - half).tocsc()  # partie implicite, constante dans le temps

    x = np.linspace(0, 1, n + 1)[1:-1]
    g = np.exp(-((x - 0.5) ** 2) / (2 * SIGMA**2))
    u = AMP * np.outer(g, g).ravel()

    if device == "gpu":
        import cupy
        from cupyx.scipy.sparse import csr_matrix
        from cupyx.scipy.sparse.linalg import SuperLU

        A, u = csr_matrix(A), cupy.asarray(u)

    # Seule différence entre les variantes. Même solveur (SuperLU) et même ordonnancement (COLAMD).
    if device == "gpu" and method == "lu":
        step = SuperLU(splu(B)).solve
    elif device == "gpu":
        step = lambda rhs: SuperLU(splu(B)).solve(rhs)
    elif method == "lu":
        step = splu(B).solve
    else:
        step = lambda rhs: spsolve(B, rhs, use_umfpack=False)

    for _ in range(nt):
        u = step(A @ u + dt * RHO * u * (1 - u))

    if device == "gpu":
        u = cupy.asnumpy(u)  # attend aussi la fin des calculs GPU : le temps mesuré est complet

    return np.pad(u.reshape(m, m), 1)


def timed(n, nt, method, device="cpu"):
    """Temps mur de tout le calcul : assemblage et factorisation compris."""
    t0 = time.perf_counter()
    solve(n, nt, method, device)

    return time.perf_counter() - t0


def bench(device):
    solve(N_LIST[0], 1, "lu", device)  # hors mesure : échoue avant d'écraser le CSV, et compile les noyaux GPU
    with open(HERE / ("results.csv" if device == "cpu" else "results_gpu.csv"), "w", newline="") as f:
        out = csv.writer(f)
        out.writerow(["n", "nt", "method", "median_s", "min_s", "max_s"])
        for n in N_LIST:
            for nt in NT_LIST:
                times = {m: [] for m in METHODS}
                for _ in range(N_REPEATS):
                    for m in METHODS:  # alternés, pour que la dérive thermique touche les deux
                        times[m].append(timed(n, nt, m, device))

                for m in METHODS:
                    ts = times[m]
                    out.writerow([n, nt, m, median(ts), min(ts), max(ts)])
                f.flush()
                naive, lu = median(times["naive"]), median(times["lu"])
                print(f"n={n:4d} nt={nt:4d}  naïf {naive:8.3f} s  LU {lu:7.4f} s  "
                      f"x{naive / lu:5.1f}", flush=True)


def check(device):
    naive, lu = solve(32, 100, "naive", device), solve(32, 100, "lu", device)
    assert np.abs(naive - lu).max() < 1e-12, "naïf et LU doivent donner le même résultat"
    assert np.abs(lu - solve(32, 100, "lu", "cpu")).max() < 1e-12, "CPU et GPU doivent donner le même résultat"
    assert lu.shape == (33, 33)
    assert not (lu[0].any() or lu[-1].any() or lu[:, 0].any() or lu[:, -1].any()), "bord non nul"
    assert lu.min() >= 0 and lu.max() <= 1
    assert np.allclose(lu, lu.T) and np.allclose(lu, lu[::-1]), "symétrie du problème perdue"

    # Ordres attendus, par différences successives : 1 en temps, 2 en espace.
    a, b, c = (solve(32, nt, "lu", device) for nt in (100, 200, 400))
    p_t = np.log2(np.linalg.norm(a - b) / np.linalg.norm(b - c))
    a, b, c = (solve(n, 100, "lu", device)[:: n // 32, :: n // 32] for n in (32, 64, 128))
    p_x = np.log2(np.linalg.norm(a - b) / np.linalg.norm(b - c))
    print(f"ordre en temps {p_t:.2f} (attendu 1), ordre en espace {p_x:.2f} (attendu 2)")
    assert abs(p_t - 1) < 0.2 and abs(p_x - 2) < 0.2
    print("ok")


if __name__ == "__main__":
    args = sys.argv[1:]
    device = args.pop() if args and args[-1] in DEVICES else "cpu"
    match args:
        case ["check"]:
            check(device)
        case ["bench"]:
            bench(device)
        case ["run", n, nt, method]:
            print(f"{timed(int(n), int(nt), method, device):.4f} s")
        case _:
            sys.exit(__doc__)
