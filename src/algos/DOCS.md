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

## Mesurer l'énergie

`main.py` lance les 6 cas avec CodeCarbon et Joule Profiler, et écrit un CSV par outil dans `results/` pour l'UI.

```bash
uv run python main.py                                         # tous les cas, tous les outils
uv run python main.py --tools codecarbon --cases fd-lu --repeat 20
uv run python main.py --tools jouleprofiler --dry-run         # affiche les commandes sans les lancer
```

| Outil | Méthode | CSV |
|---|---|---|
| CodeCarbon | mesure `run()` dans le même processus ; sans RAPL (Windows), estime à partir du TDP | `results/codecarbon.csv` |
| Joule Profiler | lance la CLI et garde la phase `__CALCUL__` → `__FIN__` ; Linux et RAPL seulement | `results/jouleprofiler.csv` |

Les deux CSV partagent les colonnes `case`, `algo`, `duration_per_run_s`, `energy_per_run_kwh`, `status`, etc. Un outil indisponible est sauté. Pour les cas de moins de 0,2 s, augmenter `--repeat`, sinon la mesure est dominée par le bruit.

## Brancher les résultats sur le front

`export_front.py` lance tous les cas (9 combinaisons n × nt pour les algos 1 et 2, trois entraînements PINN) et écrit les fichiers lus par le front dans `results/` à la racine du dépôt, monté sous `/data/` par `docker compose` :

```bash
uv run python export_front.py                        # tout, environ 30 min
uv run python export_front.py --mode pairs --reps 3  # 3 couples seulement, plus court
cd ../.. && docker compose up -d --build             # http://localhost:8080
```

| Fichier | Contenu |
|---|---|
| `results.json` | un run par cas : durées, énergie nette CodeCarbon et Joule Profiler, CO₂, erreur L2 relative à la référence `fd-lu` n = 128, nt = 400 |
| `fields.json` | cartes u(x, y, t) : référence de t = 0 à 4, quelques runs, PINN |
| `training.json` | courbes d'entraînement du PINN : perte et énergie RAPL cumulée, itération par itération |
| `equivalents.json` | équivalences sourcées, reprises du front |

Chaque cas tourne dans son propre processus (`fisher_kpp/benchmark/front_worker.py`), lancé sous Joule Profiler et mesuré en même temps par CodeCarbon : les deux outils voient les mêmes exécutions. Les calculs courts sont répétés en boucle pour durer environ 2 s par mesure, 5 mesures par cas (3 pour l'entraînement PINN). La puissance au repos est mesurée au début et à la fin, puis soustraite.

Les mesures brutes sont gardées dans `results/front-raw/` (ignoré par git) : relancer le script reprend là où il s'était arrêté, `--force` refait tout. Le format est décrit dans `src/front/docs/DATA_CONTRACT.md`.

## Conclusion

Les trois algorithmes étaient écrits chacun à leur façon. Ils sont maintenant dans un seul package, avec les mêmes paramètres et la même commande. Les tests vérifient qu'ils donnent exactement les mêmes résultats que les versions d'origine dans `exploration/`.

Le choix de la méthode compte beaucoup. Pour n = 128 et nt = 400, `fd-naive` prend environ 13 s et `fd-lu` environ 0,5 s pour le même résultat.

La prochaine étape est de mesurer l'énergie de chaque cas avec CodeCarbon.
