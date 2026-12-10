"""Construction du PINN avec ScimBa.

Le bord et la condition initiale sont mis directement dans la formule de u :

    u(t, x, y) = u0(x, y) + (t / T) * x(1-x) * y(1-y) * NN(t, x, y)

À t = 0 il ne reste que u0. Au bord il ne reste aussi que u0, qui est presque nul (environ 1e-9).
Le réseau NN n'a donc plus que l'équation à apprendre.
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

from fisher_kpp.pinn.pde import FisherKPP2D, initial_condition

# nombre de neurones de chaque couche cachée
CONFIGS = {
    "petit": [20, 20, 20],
    "grand": [40, 40, 40],
}


def build_pinn(config: str, D: float, RHO: float, T: float, SIGMA: float, AMP: float):
    """Crée le réseau et le solveur qui va l'entraîner."""

    def u0(x0, x1):
        return initial_condition(x0, x1, SIGMA, AMP)

    # ScimBa demande d'écrire la formule de u deux fois.
    # Celle-ci prend plusieurs points d'un coup et sert à évaluer u.
    def post_processing(inputs, t, x, mu):
        x0, x1 = x.get_components()
        bubble = x0 * (1 - x0) * x1 * (1 - x1)

        return u0(x0, x1) + (t.x / T) * bubble * inputs

    # Celle-ci prend un seul point et sert au gradient naturel pendant l'entraînement.
    def functional_post_processing(func, t, x, mu, theta):
        bubble = x[0] * (1 - x[0]) * x[1] * (1 - x[1])

        return u0(x[0], x[1]) + (t[0] / T) * bubble * func(t, x, mu, theta)

    domain = Square2D([(0.0, 1.0), (0.0, 1.0)], is_main_domain=True)
    sampler = TensorizedSampler(
        [
            UniformTimeSampler((0.0, T)),
            DomainSampler(domain),
            UniformParametricSampler([(D, D)]),  # ScimBa appelle ce paramètre mu, ici il vaut toujours D
        ]
    )
    space = NNxtSpace(
        1,  # nombre d'inconnues (u)
        1,  # nombre de paramètres (D)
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
