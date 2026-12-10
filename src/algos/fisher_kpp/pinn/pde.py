"""L'équation de Fisher-KPP écrite pour ScimBa.

On écrit l'équation sous la forme du/dt + L(u) = 0, avec

    L(u) = -D * Lap(u) - RHO * u * (1 - u)

ScimBa fournit déjà la diffusion -D * Lap(u), où D est le paramètre mu. On ajoute la réaction.
"""

import torch

from scimba_torch.physical_models.elliptic_pde.laplacians import (
    Laplacian2DDirichletStrongForm,
)
from scimba_torch.physical_models.temporal_pde.abstract_temporal_pde import (
    GenericFirstOrderTemporalPDE,
)


class FisherKPP2D(GenericFirstOrderTemporalPDE):
    """La réaction est ajoutée deux fois, pour la loss et pour le gradient naturel."""

    def __init__(self, space, init, rho: float, **kwargs):
        super().__init__(space, Laplacian2DDirichletStrongForm(space), init, **kwargs)
        self.linear = False  # à cause du terme u * (1 - u)
        self.rho = rho

    # utilisé pour la loss
    def space_operator(self, w, t, x, mu):
        u = w.get_components()
        return super().space_operator(w, t, x, mu) - self.rho * u * (1.0 - u)

    # utilisé pour le gradient naturel, contient aussi du/dt
    def functional_operator(self, func, t, x, mu, theta):
        u = func(t, x, mu, theta)
        return super().functional_operator(func, t, x, mu, theta) - self.rho * u * (
            1.0 - u
        )


def initial_condition(x0: torch.Tensor, x1: torch.Tensor, sigma: float, amp: float):
    """u0 = AMP * exp(-((x-0.5)^2 + (y-0.5)^2) / (2 SIGMA^2))."""
    return amp * torch.exp(-((x0 - 0.5) ** 2 + (x1 - 0.5) ** 2) / (2 * sigma**2))
