"""Équation de Fisher-KPP 2D pour ScimBa.

    du/dt = D * Lap(u) + RHO * u * (1 - u)    sur [0, T] x [0,1]^2, u = 0 au bord

ScimBa écrit une EDP temporelle sous la forme  du/dt + L(u) = f.
On part de l'équation de la chaleur 2D (L(u) = -D * Lap(u), D passé comme
paramètre mu) et on ajoute la réaction non linéaire dans L :

    L(u) = -D * Lap(u) - RHO * u * (1 - u),    f = 0

La réaction est ajoutée à la fois dans `space_operator` (résidu utilisé par la
loss) et dans `functional_operator` (version fonctionnelle utilisée par le
gradient naturel pour calculer la jacobienne du résidu).
"""

import torch

from scimba_torch.physical_models.elliptic_pde.laplacians import (
    Laplacian2DDirichletStrongForm,
)
from scimba_torch.physical_models.temporal_pde.abstract_temporal_pde import (
    GenericFirstOrderTemporalPDE,
)


class FisherKPP2D(GenericFirstOrderTemporalPDE):
    """Fisher-KPP 2D, conditions de bord et initiale imposées dans le réseau."""

    def __init__(self, space, init, rho: float, **kwargs):
        super().__init__(space, Laplacian2DDirichletStrongForm(space), init, **kwargs)
        self.linear = False  # la réaction rend l'équation non linéaire
        self.rho = rho

    def space_operator(self, w, t, x, mu):
        u = w.get_components()
        return super().space_operator(w, t, x, mu) - self.rho * u * (1.0 - u)

    def functional_operator(self, func, t, x, mu, theta):
        u = func(t, x, mu, theta)
        return super().functional_operator(func, t, x, mu, theta) - self.rho * u * (
            1.0 - u
        )


def initial_condition(x0: torch.Tensor, x1: torch.Tensor, sigma: float, amp: float):
    """u0 = AMP * exp(-((x-0.5)^2 + (y-0.5)^2) / (2 SIGMA^2))."""
    return amp * torch.exp(-((x0 - 0.5) ** 2 + (x1 - 0.5) ** 2) / (2 * sigma**2))
