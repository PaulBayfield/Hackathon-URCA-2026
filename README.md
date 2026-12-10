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

### Évaluation et mesure

- **Erreur** : $\lVert u_{num} - u_{ref} \rVert_2 / \lVert u_{ref} \rVert_2$ sur les nœuds, à $t = T$.
- **Référence $u_{ref}$** : fichier partagé, calculé par différences finies sur une grille fine ($n = 512$).
- **Reproductibilité** : `SEED = 0`, 5 répétitions par mesure (on rapporte la médiane), 4 threads pour tous (`OMP_NUM_THREADS=4`, `torch.set_num_threads(4)`).

## Algorithmes comparés

| | Algorithme | Ce qu’il teste | Variante d’optimisation mesurée | Pourquoi c’est pertinent |
|---|---|---|---|---|
| **1** | Différences finies, Crank-Nicolson (méthode de référence sur grille) | Le coût en énergie quand la taille de grille $n$ et le nombre de pas augmentent | Naïf (résolution du système à chaque pas) contre optimisé (factorisation LU calculée une fois). Premier essai : environ **25 fois** de différence de temps. | C’est la base de comparaison de tout le projet. L’écart naïf/optimisé montre directement qu’un même résultat peut coûter 25 fois moins d’énergie. |
| **2** | Éléments finis P1 (maillage triangulaire qui épouse la forme du cerveau) | Le coût pour une même précision, par rapport aux différences finies | Masse consistante contre masse lumpée (matrice diagonale, moins chère) | C’est la méthode « réaliste » en santé. Elle coûte plus cher à erreur égale : on mesure ce que coûte la souplesse géométrique en carbone. |
| **3** | PINN avec ScimBa (IA : un réseau de neurones apprend la solution) | Coût d’entraînement contre coût d’un solveur classique | Taille du réseau et nombre d’itérations d’entraînement | C’est la piste « avec IA » de l’énoncé et le contraste le plus marqué : entraînement coûteux, mais évaluation ensuite très rapide. |

## Organisation du dépôt

```
.
├── assets/            # Logos URCA et illustration du projet
└── src/
    ├── algo1/         # Différences finies, Crank-Nicolson
    ├── algo2/         # Éléments finis P1
    ├── algo3/         # PINN avec ScimBa
    ├── codecarbon/    # Mesures avec CodeCarbon
    ├── jouelprofiler/ # Mesures avec Joule Profiler
    └── front/         # Présentation des résultats
```

## Outils de mesure

- **[CodeCarbon](https://codecarbon.io/)** : estime l’énergie consommée (CPU, GPU, RAM) et la convertit en émissions de CO₂ selon l’intensité carbone du réseau électrique local.
- **[Joule Profiler](https://joule-profiler.github.io/)** : mesure l’énergie consommée par le programme, pour comparer avec l’estimation de CodeCarbon.

## Licence

Voir [LICENSE](LICENSE).
