<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/URCA_white.png">
    <img src="assets/URCA_original.png" alt="Université de Reims Champagne-Ardenne" width="220">
  </picture>
</p>

<h1 align="center">Hackathon URCA 2026</h1>

<p align="center"><strong>Estimation de l’empreinte carbone des calculs</strong><br>
Cas d’étude : simulation de l’évolution d’une tumeur cérébrale (imagerie médicale)</p>

<p align="center">
  <img src="assets/project_illustation.png" alt="Campus URCA et IRM cérébrale montrant une tumeur" width="100%">
</p>

---

## Problématique

> **Comment estimer l’empreinte carbone liée à l’exécution d’un programme ?**

Pistes de travail :

- Choisir un calcul numérique reproductible, avec ou sans IA, en s’inspirant des travaux pratiques ou du projet [ScimBa](https://gitlab.com/scimba/scimba).
- Estimer l’empreinte carbone du calcul avec [CodeCarbon](https://codecarbon.io/).
- Comparer la méthode de CodeCarbon à celle de [Joule Profiler](https://joule-profiler.github.io/).

## Cas d’étude : évolution d’une tumeur au cerveau

Nous simulons la croissance d’une tumeur cérébrale en résolvant le même problème avec trois méthodes numériques. Pour chacune, nous mesurons l’énergie consommée et l’empreinte carbone, puis nous comparons une version naïve et une version optimisée.

### Équation (Fisher-KPP)

On résout, sur le carré $[0,1]^2$ avec $u = 0$ au bord (Dirichlet) :

$$
\frac{\partial u}{\partial t} = D\,\Delta u + \rho\,u(1-u),
\qquad
u_0(x,y) = A\,\exp\left(-\frac{(x-0.5)^2+(y-0.5)^2}{2\sigma^2}\right)
$$

$u$ est la densité de cellules tumorales, $D$ leur coefficient de diffusion dans le tissu et $\rho$ leur taux de prolifération.

### Paramètres communs

| Paramètre | Valeur |
|---|---|
| $D$ (diffusion) | 0.002 |
| $\rho$ (prolifération) | 1.0 |
| $T$ (temps final) | 4.0 |
| $\sigma$, $A$ (tumeur initiale) | 0.08, 0.5 |
| Grilles (algos 1 et 2) | $n$ = 32, 64, 128 intervalles par côté, soit $(n+1)^2$ nœuds |
| Pas de temps (algos 1 et 2) | $n_t$ = 100, 200, 400 ; IMEX : Crank-Nicolson en diffusion, Euler explicite en réaction |

### Principe

Chaque algorithme lance son calcul avec ces paramètres et on mesure son énergie. Il n’y a pas d’analyse de convergence ni de comparaison à précision égale.

### Mesure

- **Reproductibilité** : `SEED = 0`, 5 répétitions par mesure (on rapporte la médiane), 4 threads pour tous (`OMP_NUM_THREADS=4`, `torch.set_num_threads(4)`).

### Vérification du problème

Un premier calcul avec le schéma convenu donne une tumeur réaliste :

- à $t = 4$, le maximum de $u$ vaut 0.87 et le rayon de la tumeur ($u > 0.5$) est d’environ 0.26 ;
- au bord, $u \le 0.004$ : la condition de Dirichlet ne fausse pas la croissance, le domaine est bien dimensionné.

## Algorithmes comparés

| | Algorithme | Ce qu’il teste | Variante d’optimisation mesurée | Pourquoi c’est pertinent |
|---|---|---|---|---|
| **1** | Différences finies, Crank-Nicolson (méthode de référence sur grille) | Le coût en énergie quand la taille de grille $n$ et le nombre de pas augmentent | Naïf (résolution du système à chaque pas) contre optimisé (factorisation LU calculée une fois). Premier essai : environ **25 fois** de différence de temps. | C’est la base de comparaison de tout le projet. L’écart naïf/optimisé montre directement qu’un même résultat peut coûter 25 fois moins d’énergie. |
| **2** | Éléments finis P1 (maillage triangulaire du carré $[0,1]^2$ ; le maillage du cerveau devient une démo à part) | Le coût en énergie d’une méthode à maillage non structuré, sur le même problème | Masse consistante contre masse lumpée (matrice diagonale, moins chère) | C’est la méthode « réaliste » en santé : on mesure ce que coûte la souplesse géométrique en carbone. |
| **3** | PINN avec ScimBa (IA : un réseau de neurones apprend la solution) | Coût d’entraînement contre coût d’un solveur classique, mesurés séparément | Taille du réseau (une ou deux tailles), nombre fixe d’itérations d’entraînement ; bord et condition initiale imposés exactement dans l’architecture | C’est la piste « avec IA » de l’énoncé et le contraste le plus marqué : entraînement attendu nettement plus coûteux qu’un calcul par différences finies, évaluation beaucoup moins. |

## Organisation du dépôt

```
.
├── assets/                            # Logos URCA et illustration du projet
├── exploration/                       # Versions d’origine des algorithmes (ne plus modifier)
└── src/
    ├── algos/                         # Projet uv
    │   ├── pyproject.toml
    │   ├── fisher_kpp/
    │   │   ├── params.py              # Paramètres communs du problème
    │   │   ├── base.py                # Interface commune : setup() puis run()
    │   │   ├── finite_differences.py  # Algo 1
    │   │   ├── finite_elements.py     # Algo 2
    │   │   ├── pinn/                  # Algo 3
    │   │   └── cli.py                 # Commande fisher-kpp
    │   └── tests/
    └── front/                         # Présentation des résultats
```

### Lancer un algorithme

```bash
cd src/algos
uv run fisher-kpp list
uv run fisher-kpp run fd-lu --n 128 --nt 400
uv run fisher-kpp run pinn-train --config petit --epochs 200
uv run pytest
```

Chaque algorithme sépare la préparation du calcul à mesurer :

```python
from fisher_kpp.finite_differences import FiniteDifferences  # avant numpy et torch (limite de 4 threads)

algorithm = FiniteDifferences(n=128, nt=400, method="lu")
algorithm.setup()  # hors mesure
algorithm.run()    # à mesurer ; peut être répété
```

## Outils de mesure

- **[CodeCarbon](https://codecarbon.io/)** : estime l’énergie consommée (CPU, GPU, RAM) et la convertit en émissions de CO₂ selon l’intensité carbone du réseau électrique local.
- **[Joule Profiler](https://joule-profiler.github.io/)** : mesure l’énergie consommée par le programme, pour comparer avec l’estimation de CodeCarbon.

### Protocole de mesure (proposé)

- **Mesures courtes** : un calcul $n = 32$ dure quelques millisecondes alors que CodeCarbon mesure toutes les 15 s par défaut. On boucle sur plusieurs exécutions, on règle `measure_power_secs = 1` et on soustrait la consommation au repos.
- **Machine** : sous Windows, CodeCarbon n’a pas accès aux compteurs RAPL et estime l’énergie à partir du TDP (donc proportionnellement au temps). Joule Profiler s’appuie sur RAPL sous Linux (à confirmer). Mesures finales sur une seule machine Linux, en CPU uniquement, PINN compris.
- **Unité** : comparaison en kWh, puis conversion en CO₂ avec un pays fixé (`country_iso_code = "FRA"`, mode offline), pour que l’intensité carbone ne dépende pas de la localisation détectée.

## Points ouverts

- Configurations à lancer : les 9 combinaisons $n \times n_t$, ou seulement les 3 couples (32, 100), (64, 200), (128, 400) ?
- Le dossier `exploration/jouelprofiler` porte une faute de frappe (joule).

## Licence

Voir [LICENSE](LICENSE).
