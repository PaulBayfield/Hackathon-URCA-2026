"""Lance un algorithme à la fois et affiche sa durée.

Le calcul mesuré se fait entre les lignes __CALCUL__ et __FIN__.
La préparation est faite avant et ne compte pas dans la durée.
"""
import argparse
import time

from fisher_kpp.finite_differences import FiniteDifferences
from fisher_kpp.finite_elements import FiniteElements

GRID_CASES = ("fd-naive", "fd-lu", "p1-consistent", "p1-lumped")
PINN_CASES = ("pinn-train", "pinn-eval")


def create(case, **params):
    """Crée l'algorithme à partir du nom du cas."""
    match case:
        case "fd-naive" | "fd-lu":
            return FiniteDifferences(method=case.removeprefix("fd-"), **params)
        case "p1-consistent" | "p1-lumped":
            return FiniteElements(lumped=case == "p1-lumped", **params)
        case "pinn-train" | "pinn-eval":
            # importé ici pour ne charger torch que pour le PINN
            from fisher_kpp.pinn.solver import PinnEvaluation, PinnTraining

            return (PinnTraining if case == "pinn-train" else PinnEvaluation)(**params)
        case _:
            raise ValueError(f"cas inconnu : {case!r}")


def parse_args(argv):
    parser = argparse.ArgumentParser(
        prog="fisher-kpp", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list", help="affiche les cas disponibles")
    cases = commands.add_parser("run", help="lance un cas").add_subparsers(dest="case", required=True)
    for case in GRID_CASES + PINN_CASES:
        p = cases.add_parser(case)
        p.add_argument("--repeat", type=int, default=1, help="nombre d'exécutions dans la zone mesurée")
        if case in GRID_CASES:
            p.add_argument("--n", type=int, default=64, help="intervalles par côté")
            p.add_argument("--nt", type=int, default=200, help="pas de temps")
        else:
            p.add_argument("--config", choices=["petit", "grand"], default="petit")
            p.add_argument("--epochs", type=int, default=200)
            p.add_argument("--n-collocation", type=int, default=2000)

    args = parser.parse_args(argv)
    if args.command == "run" and args.repeat < 1:
        parser.error("--repeat doit valoir au moins 1")

    return vars(args)


def main(argv=None):
    params = parse_args(argv)
    if params.pop("command") == "list":
        print(*GRID_CASES, *PINN_CASES, sep="\n")
        return

    case, repeat = params.pop("case"), params.pop("repeat")
    algorithm = create(case, **params)
    algorithm.setup()

    print("__CALCUL__", flush=True)  # sans flush, la ligne peut sortir après le calcul
    t0 = time.perf_counter()
    for _ in range(repeat):
        algorithm.run()
    duration = time.perf_counter() - t0
    print("__FIN__", flush=True)

    print(f"{case} {params} : {duration / repeat:.4f} s par calcul (x{repeat})")
