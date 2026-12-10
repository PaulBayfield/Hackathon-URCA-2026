# Fisher-KPP

Ce projet simule la croissance d'une tumeur avec l'équation de Fisher-KPP. On résout le même problème avec trois méthodes, pour pouvoir ensuite comparer leur consommation d'énergie.

| Cas | Méthode |
|---|---|
| `fd-naive` | Différences finies, le système est résolu de zéro à chaque pas |
| `fd-lu` | Différences finies, la matrice est factorisée une seule fois |
| `p1-consistent` | Éléments finis P1, matrice de masse classique |
| `p1-lumped` | Éléments finis P1, matrice de masse diagonale |
| `pinn-train` | Entraînement du réseau de neurones |
| `pinn-eval` | Évaluation du réseau déjà entraîné |

## Lancer un calcul

```bash
cd src/algos
uv run fisher-kpp list
uv run fisher-kpp run fd-lu --n 128 --nt 400
uv run pytest
```

## Mesurer un algorithme

Tous les algorithmes s'utilisent de la même façon. Pour CodeCarbon, il suffit de mesurer `run()`.

```python
from fisher_kpp.finite_differences import FiniteDifferences

algorithm = FiniteDifferences(n=128, nt=400, method="lu")
algorithm.setup()   # hors mesure
algorithm.run()     # à mesurer
```

Il faut importer `fisher_kpp` avant numpy et torch, sinon la limite de 4 threads ne marche pas.

## Conclusion

Les trois algorithmes étaient écrits chacun à leur façon. Ils sont maintenant dans un seul package, avec les mêmes paramètres et la même commande. Les tests vérifient qu'ils donnent exactement les mêmes résultats que les versions d'origine dans `exploration/`.

Le choix de la méthode compte beaucoup. Pour n = 128 et nt = 400, `fd-naive` prend environ 13 s et `fd-lu` environ 0,5 s pour le même résultat.

La prochaine étape est de mesurer l'énergie de chaque cas avec CodeCarbon.
