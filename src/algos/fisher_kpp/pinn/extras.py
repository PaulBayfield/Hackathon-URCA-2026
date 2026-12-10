"""Données du PINN pour le front : description du réseau, champs u(x, y, t), courbe d'entraînement.

La courbe d'entraînement associe à chaque itération le temps écoulé et l'énergie RAPL (package)
consommée depuis le début. On lit le compteur /sys/class/powercap/intel-rapl:0/energy_uj au début
de chaque itération (ScimBa appelle sample_all_vars une fois par itération) : une lecture de fichier,
négligeable devant une itération.
"""
import time
from pathlib import Path

import numpy as np
import torch
from scimba_torch.utils.scimba_tensors import LabelTensor

from fisher_kpp.params import D, T
from fisher_kpp.pinn.model import CONFIGS

RAPL = Path("/sys/class/powercap/intel-rapl:0")
TIMES = [k * 0.5 for k in range(9)]  # t = 0, 0.5, ..., 4
SIZE = 65


def network_info(config):
    """Couches, nombre de poids entraînables (entrées t, x, y, D ; sortie u), activation, pas par défaut."""
    layers = CONFIGS[config]
    sizes = [4, *layers, 1]
    weights = sum(a * b for a, b in zip(sizes[:-1], sizes[1:]))
    biases = sum(layers)  # dernière couche sans biais (GenericMLP, last_layer_has_bias=False)
    return {"hiddenLayers": layers, "activation": "tanh", "parameters": weights + biases, "learningRate": 1e-2}


def _read_uj():
    try:
        return int((RAPL / "energy_uj").read_text())
    except OSError:
        return None


class Recorder:
    """Temps et énergie RAPL au début de chaque itération d'entraînement."""

    def __init__(self):
        self.t, self.uj = [], []
        try:
            self.wrap = int((RAPL / "max_energy_range_uj").read_text())
        except OSError:
            self.wrap = None

    def mark(self):
        self.t.append(time.perf_counter())
        self.uj.append(_read_uj())

    def series(self):
        t = np.array(self.t) - self.t[0]
        if any(v is None for v in self.uj):
            return t, np.full_like(t, np.nan)
        d = np.diff(np.array(self.uj, dtype=float))
        if self.wrap:
            d[d < 0] += self.wrap  # le compteur repasse par zéro
        return t, np.concatenate([[0.0], np.cumsum(d) * 1e-6])


def instrument(solver):
    """Branche un Recorder sur le solveur ScimBa (avant solve())."""
    rec = Recorder()
    original = solver.sample_all_vars

    def sample_all_vars(*args, **kwargs):
        rec.mark()
        return original(*args, **kwargs)

    solver.sample_all_vars = sample_all_vars
    solver.recorder = rec
    return solver


def fields(solver, times=TIMES, n=SIZE):
    """u(x, y, t) sur une grille n x n pour chaque instant ; case [i, j] = point (i/(n-1), j/(n-1))."""
    s = torch.linspace(0.0, 1.0, n)
    X, Y = torch.meshgrid(s, s, indexing="ij")
    x = LabelTensor(torch.stack([X.ravel(), Y.ravel()], dim=1))
    mu = LabelTensor(torch.full((n * n, 1), D))
    out = []
    with torch.no_grad():
        for tk in times:
            t = LabelTensor(torch.full((n * n, 1), float(tk)))
            out.append(solver.space.evaluate(t, x, mu).w.reshape(n, n).numpy())
    return np.stack(out)


def pinn_extras(solver, max_points=200):
    """Champs à plusieurs instants et courbe (itération, perte, temps, énergie brute cumulée)."""
    result = {"times": np.array(TIMES), "fields": fields(solver)}
    rec = getattr(solver, "recorder", None)
    losses = list(getattr(solver.losses, "loss_history", []))
    if rec is not None and rec.t and losses:
        rec.mark()  # fin de la dernière itération
        t, e = rec.series()  # t[k] = début de l'itération k, t[-1] = fin
        epochs = min(len(losses), len(t) - 1)
        iters = np.arange(epochs + 1)
        loss = np.array([losses[0], *losses[:epochs]])  # perte au point k = perte de l'itération k - 1
        keep = np.unique(np.linspace(0, epochs, min(max_points, epochs + 1)).round().astype(int))
        result.update(curve_iter=iters[keep], curve_loss=loss[keep], curve_time_s=t[keep], curve_energy_j=e[keep])
    else:
        result.update(curve_iter=np.array([]), curve_loss=np.array([]), curve_time_s=np.array([]),
                      curve_energy_j=np.array([]))
    return result


__all__ = ["network_info", "instrument", "pinn_extras", "T"]
