"""PINN ScimBa pour Fisher-KPP : espace d'approximation, contraintes exactes, solveur.

Le bord (u = 0) et la condition initiale (u = u0 à t = 0) sont imposés par
construction :

    u(t, x, y) = u0(x, y) + (t / T) * x(1-x) * y(1-y) * NN(t, x, y)

u0 vaut environ 1e-9 au bord du carré, donc la condition de bord est respectée
à cette précision. Le réseau n'apprend que l'équation elle-même.

ScimBa a besoin de cette transformation sous deux formes :
- `post_processing` : sur des lots de points (LabelTensor), pour évaluer u ;
- `functional_post_processing` : point par point, pour la jacobienne du
  gradient naturel.
"""

from scimba_torch.approximation_space.nn_space import NNxtSpace
from scimba_torch.domain.meshless_domain.domain_2d import Square2D
from scimba_torch.integration.monte_carlo import DomainSampler, TensorizedSampler
from scimba_torch.integration.monte_carlo_parameters import UniformParametricSampler
from scimba_torch.integration.monte_carlo_time import UniformTimeSampler
from scimba_torch.neural_nets.coordinates_based_nets.mlp import GenericMLP
from scimba_torch.numerical_solvers.temporal_pde.pinns import (
    NaturalGradientTemporalPinns,
)

from exploration.algo3.pde import FisherKPP2D, initial_condition

# Tailles de réseau mesurées (couches cachées).
CONFIGS = {
    "petit": [20, 20, 20],
    "grand": [40, 40, 40],
}


def build_pinn(config: str, D: float, RHO: float, T: float, SIGMA: float, AMP: float):
    """Construit le PINN (espace + EDP + solveur gradient naturel)."""

    def u0(x0, x1):
        return initial_condition(x0, x1, SIGMA, AMP)

    # --- contraintes exactes, version lots de points ---
    def post_processing(inputs, t, x, mu):
        x0, x1 = x.get_components()
        bubble = x0 * (1 - x0) * x1 * (1 - x1)
        return u0(x0, x1) + (t.x / T) * bubble * inputs

    # --- contraintes exactes, version fonctionnelle (un point à la fois) ---
    def functional_post_processing(func, t, x, mu, theta):
        bubble = x[0] * (1 - x[0]) * x[1] * (1 - x[1])
        return u0(x[0], x[1]) + (t[0] / T) * bubble * func(t, x, mu, theta)

    domain = Square2D([(0.0, 1.0), (0.0, 1.0)], is_main_domain=True)
    sampler = TensorizedSampler(
        [
            UniformTimeSampler((0.0, T)),
            DomainSampler(domain),
            UniformParametricSampler([(D, D)]),  # D est le paramètre mu, fixé
        ]
    )
    space = NNxtSpace(
        1,  # une inconnue : u
        1,  # un paramètre : D
        GenericMLP,
        domain,
        sampler,
        layer_sizes=CONFIGS[config],
        post_processing=post_processing,
    )

    def init(x, mu):
        x0, x1 = x.get_components()
        return u0(x0, x1)

    pde = FisherKPP2D(space, init=init, rho=RHO)
    solver = NaturalGradientTemporalPinns(
        pde,
        bc_type="strong",
        ic_type="strong",
        functional_post_processing=functional_post_processing,
    )
    return solver
