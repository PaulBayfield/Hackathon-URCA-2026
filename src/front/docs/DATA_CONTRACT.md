# Contrat de données : algorithmes → front

Le front ne lance aucun calcul. Il lit au chargement des fichiers JSON servis sous `/data/`. En production, nginx sert un dossier monté en volume : pour publier des résultats, il suffit de **déposer les fichiers dans ce dossier**, sans rebuild.

- Types TypeScript : `src/front/src/data/types.ts`
- JSON Schema : `src/front/public/data/schema.json` (racine = `results.json`, autres fichiers dans `$defs`)
- Aide Python (stdlib seule) : `src/front/integration/export_results.py`
- Données fictives : `node src/front/scripts/gen-mock.mjs` → `src/front/public/data/`

## 1. Fichiers

| Fichier | Obligatoire | Contenu | Type TS |
|---|---|---|---|
| `results.json` | oui | Problème, protocole, machine, catalogue des algos, **runs** | `ResultsFile` |
| `fields.json` | non | Instantanés de u(x, y, t) pour les cartes de chaleur | `FieldsFile` |
| `training.json` | non | Courbes d'entraînement PINN (perte, énergie cumulée) | `TrainingFile` |
| `equivalents.json` | non | Équivalences du quotidien et intensités carbone sourcées | `EquivalentsFile` |
| `results-pairs.json` | mock | Variante du mock avec les 3 couples seulement (test de l'UI) | `ResultsFile` |
| `schema.json` | — | Schéma de validation | — |

Si un fichier optionnel manque, le front masque simplement la section correspondante.

## 2. Conventions (à respecter)

- **Énergie en joules, nette, par exécution.** On soustrait la consommation au repos, puis on divise par `loopCount` (le nombre d'exécutions bouclées dans une mesure). 1 kWh = 3,6·10⁶ J. Le front affiche en kWh / Wh / mWh.
- **Durées en secondes** (une exécution), puissances en W, CO₂ en **grammes** CO₂eq.
- **5 répétitions → `Stat`** `{median, min, max, values}`. Le front affiche la médiane et la plage min–max.
- **CO₂ = énergie (kWh) × intensité carbone** (`protocol.codecarbon.carbonIntensity`, gCO₂eq/kWh, FRA en mode offline). On applique la même intensité aux deux outils.
- **Erreur = contrôle de justesse uniquement.** `validation.errorL2Rel` = ‖u − u_ref‖₂ / ‖u_ref‖₂ à t = T sur les 129×129 points de contrôle (x = i/128, y = j/128). `valid = errorL2Rel < 0.05`. Le front affiche un badge valide / invalide et **exclut les runs invalides des comparaisons d'énergie**. Ce n'est jamais un axe à optimiser.
- La référence est `algo1-lu-n128-nt400` (`validation.isReference = true`, erreur 0).

## 3. Un run (`results.json` → `runs[]`)

```jsonc
{
  "id": "algo1-lu-n64-nt200",          // stable : algoX-variante-nN-ntNT ou algo3-variante-phase-itK
  "algo": "algo1",                      // algo1 | algo2 | algo3
  "variant": "lu",                      // algo1: naive|lu  algo2: consistent|lumped  algo3: small|large
  "phase": "solve",                     // solve (algos 1-2) | train | infer (algo 3)
  "params": { "n": 64, "nt": 200, "dofs": 3969, "pinn": null },
  "repetitions": 5,
  "loopCount": 99,                      // exécutions par mesure (calculs courts)
  "durationS": { "median": 0.101, "min": 0.097, "max": 0.104 },
  "validation": { "errorL2Rel": 0.0053, "threshold": 0.05, "valid": true },
  "energy": {
    "codecarbon":    { "totalJ": {…}, "rawTotalJ": {…}, "idlePowerW": {"cpu": 2.3, "ram": 10},
                       "components": { "cpu": {"netJ": {…}, "rawJ": {…}}, "ram": {"netJ": {…}, "modeled": true} },
                       "meanPowerW": 13.9, "co2G": {…} },
    "jouleProfiler": { "totalJ": {…}, "components": { "package": {…}, "core": {…}, "uncore": {…}, "dram": {…}, "psys": {…} },
                       "meanPowerW": 11.4, "co2G": {…} }
  },
  "trainingRunId": "…",                 // pour une inférence PINN : le run d'entraînement
  "notes": "…"
}
```

**Totaux.** CodeCarbon : `cpu + ram + gpu`. Joule Profiler : `package + dram`. Les domaines RAPL `core` (cœurs) et `uncore` (GPU intégré, cache) sont **inclus** dans `package`, et `psys` (plateforme entière, portables récents) englobe tout. Il ne faut donc jamais les additionner. Le front les montre comme une décomposition.

**PINN (algo 3).** `n` et `nt` valent `null`. L'entraînement (`phase: "train"`) et l'inférence sur les 129×129 points (`phase: "infer"`) sont deux runs distincts, liés par `trainingRunId`. Les deux portent la même erreur (même modèle). `params.pinn` décrit le réseau (`hiddenLayers`, `parameters`, `iterations`, …).

**Configurations.** `protocol.configMode` vaut `"pairs"` (3 couples (32,100), (64,200), (128,400)) ou `"full"` (9 combinaisons). Le front s'adapte aux runs réellement présents : on peut publier un sous-ensemble.

## 4. Mesurer et exporter (Python)

```python
import sys; sys.path.insert(0, "src/front/integration")
import export_results as er

OUT = "/chemin/vers/volume/data/results.json"
er.init_results(OUT, config_mode="pairs",
                rapl_domains=["PACKAGE-0", "CORE-0", "UNCORE-0", "DRAM-0", "PSYS"])
```

### CodeCarbon

```python
from codecarbon import OfflineEmissionsTracker
LOOP = 100                                   # viser >= 10 s de mesure par répétition
for rep in range(5):
    tr = OfflineEmissionsTracker(country_iso_code="FRA", measure_power_secs=1,
                                 project_name="algo1-lu-n64-nt200", output_dir="cc", log_level="error")
    tr.start()
    for _ in range(LOOP):
        solve(n=64, nt=200)
    tr.stop()                                # ajoute une ligne à cc/emissions.csv
```

Mesurer le repos une fois (même tracker autour d'un `time.sleep(30)`, `project_name="idle"`), puis :

```python
idle = er.codecarbon_idle_power("cc/emissions.csv", project_name="idle")
cc, durs = er.codecarbon_from_csv("cc/emissions.csv", project_name="algo1-lu-n64-nt200",
                                  last=5, loop_count=LOOP, idle_power_w=idle)
```

Colonnes `emissions.csv` utilisées (CodeCarbon 3.x) : `duration` (s), `cpu_energy`, `gpu_energy`, `ram_energy`, `energy_consumed` (kWh), `emissions` (kg CO₂eq), `cpu_power`, `ram_power` (W), `country_iso_code`. Autres colonnes du fichier : `timestamp, project_name, run_id, experiment_id, emissions_rate, gpu_power, water_consumed, country_name, region, cloud_provider, cloud_region, os, python_version, codecarbon_version, cpu_count, cpu_model, gpu_count, gpu_model, longitude, latitude, ram_total_size, tracking_mode, cpu_utilization_percent, gpu_utilization_percent, ram_utilization_percent, ram_used_gb, on_cloud, pue, wue`.

À savoir : sous Linux, `cpu_energy` vient de RAPL (mesuré). En revanche `ram_energy` est **modélisée** (≈ 5 W par barrette sur x86, d'après la taille de RAM). Cette puissance est constante, donc la soustraction du repos l'annule à peu près. Le front l'affiche comme « modélisée ».

### Joule Profiler

```bash
# une exécution = un fichier ; boucle LOOP fois dans le script, imprime des jetons pour isoler le calcul
for r in 1 2 3 4 5; do
  joule-profiler --output-format json -o jp/algo1-lu-n64-nt200-r$r.json \
    profile --token-pattern '__[A-Z0-9_]+__' -- python run.py --n 64 --nt 200 --loop 100
done
joule-profiler --output-format json -o jp/idle.json profile -- sleep 30
```

Dans `run.py`, `print("__SOLVE_START__", flush=True)` puis `print("__SOLVE_END__", flush=True)` autour de la boucle permettent d'exclure les imports et le chargement.

```python
jp_idle = er.joule_idle_power("jp/idle.json")
jp, _ = er.joule_from_json([f"jp/algo1-lu-n64-nt200-r{r}.json" for r in range(1, 6)],
                           loop_count=100, idle_power_w=jp_idle,
                           phase=("__SOLVE_START__", "__SOLVE_END__"))
```

Format JSON de Joule Profiler : `{command, token_pattern, exit_code, phases: [{index, start_token, end_token, timestamp, duration_ms, metrics: [{name: "PACKAGE-0", value: 15104492, unit: "µJ", source: "RAPL (perf_event)"}]}]}`. Les domaines s'appellent `PACKAGE-n`, `CORE-n`, `UNCORE-n`, `DRAM-n` (par socket) et `PSYS`. Le CSV (séparateur `;`, colonnes `phase_id;phase_name;phase_duration_ms;metric_name;metric_value;metric_unit;…`) est aussi accepté.

### Enregistrer le run

```python
er.add_run(OUT, algo="algo1", variant="lu", n=64, nt=200, loop_count=100,
           durations_s=durs, error_l2_rel=err, codecarbon=cc, joule=jp)

# PINN : entraînement puis inférence
pinn = dict(hiddenLayers=[32, 32, 32], activation="tanh", parameters=2273, iterations=5000,
            optimizer="Adam", learningRate=1e-3, collocationPoints=4096, inferencePoints=129 * 129)
er.add_run(OUT, algo="algo3", variant="small", phase="train", pinn=pinn, durations_s=..., error_l2_rel=err, codecarbon=..., joule=...)
er.add_run(OUT, algo="algo3", variant="small", phase="infer", pinn=pinn, loop_count=2000,
           training_run_id="algo3-small-train-it5000", durations_s=..., error_l2_rel=err, joule=...)
```

`add_run` remplace un run de même `id`, calcule `valid` et le CO₂, et écrit de façon atomique (nginx ne sert jamais un fichier à moitié écrit). Chacun peut écrire son propre fichier, puis on les fusionne :

```bash
python src/front/integration/export_results.py merge data/results.json algo1.json algo2.json algo3.json
python src/front/integration/export_results.py check data/results.json
```

### Champs et courbes (optionnels)

```python
# grilles (n+1)x(n+1) bords inclus ; u[i, j] = u(x_i, y_j) -> indexing="ij"
er.write_fields("data/fields.json", "reference", [(t, u_t) for t, u_t in snapshots],
                algo="algo1", variant="lu", label="Référence n = 128, nt = 400",
                run_id="algo1-lu-n128-nt400", role="reference", size=65)

er.write_training_curve("data/training.json", "algo3-small-train-it5000",
                        [{"iter": k, "loss": L, "timeS": t, "energyJ": E, "errorL2Rel": e}, ...],
                        variant="small", label="PINN 3×32")
```

Dans le fichier, `data[j*size + i] = u(i/(size-1), j/(size-1))`, avec j = 0 en bas. Instants conseillés : t = 0, 0.5, …, 4. Pour l'énergie cumulée pendant l'entraînement, appeler `tracker.flush()` de CodeCarbon toutes les N itérations, ou faire imprimer un jeton à Joule Profiler toutes les N itérations : chaque phase donne alors un incrément.

## 5. Intensité carbone et équivalences

| Référence | gCO₂eq/kWh | Source |
|---|---|---|
| France, valeur utilisée par CodeCarbon 3.3 (offline, `FRA`) | **41,44** | `global_energy_mix.json` (Our World in Data, 2025) |
| France, production 2024 | 21,7 | RTE, Bilan électrique 2024 |
| UE + CH, NO, UK, 2025 | 178 | RTE |
| Moyenne mondiale (repli CodeCarbon) | 475 | AIE 2019 |

Les équivalences (`equivalents.json`) sont surtout exprimées **en énergie**, ce qui les rend indépendantes du mix. Elles sont mieux adaptées aux très petites énergies mesurées ici :

- cerveau humain ≈ 20 W (Raichle & Gusnard, PNAS 2002) : clin d'œil au cas d'étude ;
- ampoule LED 10 W ;
- recherche web ≈ 0,3 Wh (Google 2009) ;
- streaming vidéo ≈ 0,077 kWh/h (AIE 2020) ;
- recharge de smartphone ≈ 15 Wh ;
- 1 L d'eau porté à ébullition ≈ 335 kJ (calcul physique) ;
- en CO₂ : voiture thermique ≈ 218 g CO₂eq/km (ADEME Base Empreinte / impactco2.fr).

## 6. Ordres de grandeur du mock

Machine fictive : portable Intel i7-8650U (4 cœurs), 4 threads, Linux. Valeurs par exécution, médianes.

| Run | Durée | Énergie nette (Joule) | CO₂ |
|---|---|---|---|
| DF LU n=32, nt=100 | ≈ 11 ms | ≈ 0,12 J | ≈ 1,4·10⁻⁶ g |
| DF LU n=128, nt=400 | ≈ 0,95 s | ≈ 11 J | ≈ 1,3·10⁻⁴ g |
| DF naïf n=128, nt=400 | ≈ 34 s (×17 à ×36 selon n) | ≈ 460 J | ≈ 5·10⁻³ g |
| EF consistante / lumpée n=128 | ≈ 3,0 s / 2,0 s | ≈ 38 J / 25 J | — |
| PINN 3×32 / 4×64, entraînement 5000 it. | ≈ 170 s / 420 s | ≈ 3,1 kJ / 7,9 kJ | ≈ 0,04 / 0,09 g |
| PINN, inférence 129×129 | ≈ 6 à 15 ms | ≈ 0,1 à 0,25 J | — |
| PINN sous-entraîné (500 it.) | 17 s | 313 J | **invalide (≈ 15 %)** |

CodeCarbon / Joule Profiler ≈ 1,08 à 1,31. L'écart est plus grand pour les calculs courts, à cause de l'échantillonnage à 1 s et du surcoût du tracker.

Les champs de l'algo 1 du mock sont **réellement calculés** : schéma IMEX Crank-Nicolson, gradient conjugué. On retrouve max u = 0,871 et un rayon de 0,259 à t = 4, ainsi que les erreurs des 9 configurations (de 0,08 % à 1,67 %). Tout le reste est modélisé. `meta.isMock = true` déclenche un bandeau « données fictives » dans le front : les vrais fichiers doivent avoir `isMock: false`, ce que fait `init_results`.
