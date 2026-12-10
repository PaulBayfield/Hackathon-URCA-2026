from abc import ABC, abstractmethod


class Algorithm(ABC):
    """Modèle commun aux trois algorithmes. On appelle setup() une fois, puis run() une ou plusieurs fois."""

    def setup(self):
        """Prépare le calcul. Cette partie n'est pas mesurée."""

    @abstractmethod
    def run(self):
        """Fait le calcul qu'on mesure. Chaque appel le refait en entier."""
