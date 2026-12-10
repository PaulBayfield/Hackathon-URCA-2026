# Architecture du front « Ça chauffe, docteur »

Ce document s'adresse aux personnes qui construisent les pages, et à celles qui branchent les vraies mesures.
Il complète trois autres documents :

- `docs/DESIGN.md` : le produit et le visuel (DESIGN v2, clair et illustré) ;
- `docs/DATA_CONTRACT.md` : le format des données ;
- `src/data/types.ts` : les types, qui font foi.

> **Priorité des sources.** Quand `DESIGN.md §2` (`manifest.json`, champs `.f32`, kWh) contredit `DATA_CONTRACT.md` ou `types.ts`, ce sont ces deux derniers qui s'appliquent. Les données réelles sont les suivantes :
> - `results.json`, avec des énergies **en joules par exécution** ;
> - `fields.json`, avec des grilles 33×33 ou 65×65 et 9 instants de t = 0 à 4.
>
> Les presets de mouvement sont dans `src/lib/motion.ts` (et non dans `src/styles/motion.ts`).

## Commandes

```bash
cd src/front
npm install          # versions exactes (package-lock.json)
npm run dev          # http://localhost:5173 ; /data/ = public/data (mock)
npm run build        # tsc (0 erreur exigée) + vite build -> dist/
npm test             # vitest (couche données)
npm run mock         # régénère public/data/*.json (node scripts/gen-mock.mjs)
```

Paramètres d'URL de test :

- `?data=pairs` charge `results-pairs.json` (3 couples seulement) ;
- `?data=mock` force le mock embarqué.

L'interface doit fonctionner dans les deux modes (9 combinaisons ou 3 couples) sans branche de code dédiée.

## Arborescence

```
src/front/
  index.html  package.json  vite.config.ts  tsconfig.json
  Dockerfile  nginx.conf  .dockerignore              # image : build Vite -> nginx
  docs/  DESIGN.md  DATA_CONTRACT.md  ARCHITECTURE.md
  integration/export_results.py                      # aide Python des équipes algo
  scripts/gen-mock.mjs                               # générateur du mock
  public/
    favicon.png  apple-touch-icon.png
    assets/  urca-logo.webp (barre, chargement)  URCA_white.png  URCA_original.png (source)  urca-emblem.png  project_illustation.webp
    data/    results.json  results-pairs.json  fields.json  training.json  equivalents.json  schema.json
  src/
    main.tsx            # polices (Bricolage, Atkinson, Shantell), global.css, providers
    router.tsx          # routes, pages en lazy        [PARTAGÉ]
    routes.ts           # table des routes (onglets, volet, titres, SITE_NAME)  [PARTAGÉ]
    styles/ tokens.css  global.css  legacy.css         [PARTAGÉ]  (legacy.css = pont v1, à supprimer)
    lib/                                               [PARTAGÉ]
      motion.ts           # easeOut/easeIO/springCurve, springPop/springSoft, d, stagger, variants
      motionPreference.tsx# reduced-motion (système + bascule du footer)
      heat.ts             # colU, errorColor, machineColor, heatFromJoules, LUT 'u'/'error'
      fkppMini.ts         # petit solveur Fisher-KPP + fieldSampler (illustrations partagées)
      algos.ts            # couleur, variante -deep, libellés FR, réplique par méthode
      ticker.ts           # une seule boucle rAF
      storage.ts          # local/sessionStorage tolérants
    data/                                              [PARTAGÉ]
      types.ts  schema.ts (zod, chunk chargé à la demande)  errors.ts  load.ts  DataProvider.tsx  selectors.ts  format.ts  index.ts
    components/                                        [PARTAGÉ]
      AppShell/ TopBar/ PageTransition/ Loader/ Footer/ ProvisionalNote/ SessionMeter/
      Controls/ (Button, TextLink, Switch, Key, StickerTabs, Sticker, Bubble)
      Machine/ Method/ (MethodBadge, MethodCharacter) Flame/ Puffs/ CellPatch/ WaveEdge/
      Stamp/ HandNote/ Picto/ Legend/ Tooltip/ Heatmap/ ConfigPicker/ DataState/
      AnimatedNumber/ Reveal/   index.ts (barrel)
    content/team.ts                                    # noms de l'équipe, liens du footer
    pages/
      Recit/index.tsx   -> /        (constructeur·rice du Récit)
      Arene/index.tsx   -> /arene   (constructeur·rice de l'Arène)
      Labo/index.tsx    -> /labo    (constructeur·rice du Labo)
```

## Règles pour les constructeur·rices de pages

1. **On ne modifie que son propre dossier `src/pages/<Page>/`.** On y met ses composants, ses CSS Modules, ses hooks, ses workers et ses shaders. Le point d'entrée est `index.tsx`, avec un `export default` d'un composant React.
2. **Les fichiers marqués [PARTAGÉ] sont en lecture seule.** Pour une correction ou un ajout dont plusieurs pages ont besoin, on le demande à la personne responsable de la fondation, ou on le propose dans un commit séparé et annoncé. On ne fait jamais de « petit fix » silencieux dans `components/` depuis une branche de page.
3. **Composant commun à deux pages.** La page propriétaire l'exporte depuis `src/pages/<Owner>/export/`, et l'autre page l'importe sans le modifier. Répartition proposée :

   | Composant | Page propriétaire | Utilisé aussi par |
   |---|---|---|
   | `Race` (couloirs naïf vs optimisé) | Arène | Récit §5.4 |
   | `StackedBars` (composants d'énergie) | Arène | Labo §7.4 |
   | `Oscilloscope` (trace de puissance) | Récit | Arène, Labo (voir les limites plus bas) |
   | Solveur Fisher-KPP en worker, `TumourCanvas` | Récit | — |
   | `FieldViewer` WebGL2, `TimeScrubber` | Labo | Récit §5.6 (aperçu) |

4. **Styles.** On utilise des CSS Modules et les variables de `tokens.css` (v2). Aucune couleur en dur : pour un canvas, on passe par `lib/heat.ts` ou `ALGO_META[algo].color`. Pas de Tailwind, pas de CSS-in-JS. La TopBar est **dans le flux** (pas fixe) : plus de `--nav-offset` à réserver. Une section = un aplat (`u-field-*`, `u-grain` sur les aplats colorés) qui se termine par `<WaveEdge to="<aplat suivant>" />` ; la dernière section d'une page ne pose PAS de vague vers l'encre (le pied de page pose la sienne) mais garde `padding-bottom ≥ var(--edge-h)`.
5. **Mouvement.** On importe les presets de `lib/motion.ts` et on n'invente aucune courbe. On respecte `useReducedMotionPref()`. Une boucle continue passe par `subscribeTicker()` et s'arrête hors du viewport. Les boucles CSS sont coupées en mouvement réduit par `global.css` (`animation: none`).
6. **Règles anti-slop (DESIGN §10).** L'erreur L2 n'est jamais un axe (tampon `<Stamp>`). Chaque nombre vient des données, passe par `data/format.ts` et a un tooltip qui donne sa source. Pas d'icônes de librairie, pas de lorem. La commande grep du DESIGN §10 doit revenir vide sur `src/` (les composants partagés le sont déjà).
7. **Nouvelle route.** On n'en ajoute pas, car le site est limité à 3 pages. Les sous-états passent par la query string (`/labo?run=…`) ou par des ancres (`/arene#course`).
8. **Migration v1 → v2.** `styles/legacy.css` aliase les anciens tokens (`--ink-0`, `--bone-*`, `--font-mono`, `--heat-4`…) et utilitaires (`u-mono-label`, `u-big-num`, `u-container`) vers des valeurs claires pour que les pages non restylées restent lisibles. Chaque page les remplace pendant son restyle ; le dernier à finir supprime `legacy.css` et son import. Les exports marqués `@deprecated` (liste plus bas) suivent la même règle.

## Comment une page consomme les données

L'AppShell ne rend les pages qu'une fois `results.json` chargé et validé par zod. Dans une page, `useResults()` est donc toujours sûr.

```tsx
import { useMemo } from 'react';
import { useResults, useFields, configSpace, runsForConfig, isComparable, excludedRuns,
         energyJ, formatEnergy, formatKWhSci } from '../../data';
import { AsyncGate, EmptyState, CellField, AnimatedNumber, Stamp, ConfigPicker } from '../../components';

export default function AreneSketch() {
  const results = useResults();                                  // ResultsFile
  const space = useMemo(() => configSpace(results), [results]);  // 'full' | 'pairs' | 'partial'
  const runs = runsForConfig(results, space.largest!).filter((r) => isComparable(r));
  const excluded = excludedRuns(results);                        // à afficher dans « Exclus »
  const fields = useFields();                                    // AsyncState<FieldsFile>
  …
  <AsyncGate state={fields} missing={<EmptyState>Les champs de u arrivent.</EmptyState>}>
    {(f) => <CellField data={f.series[0].frames.at(-1)!.data} size={f.series[0].size} ariaLabel="u à t = T" />}
  </AsyncGate>
}
```

### API de `src/data` (import `../../data`)

**Hooks**

| Hook | Retour |
|---|---|
| `useResults()` | `ResultsFile` |
| `useResultsState()` | `{ state, source, retry }` |
| `useDataSource()` | `DataSource \| null`, soit `{ base, file, origin: 'volume' \| 'mock-fallback' \| 'mock-forced' }` |
| `useFields()` | `AsyncState<FieldsFile>` |
| `useTraining()` | `AsyncState<TrainingFile>` |
| `useEquivalents()` | `AsyncState<EquivalentsFile>` |

`AsyncState<T>` vaut `loading`, `ready` (avec `data`), `missing` (fichier optionnel absent : on masque la section) ou `error`.

**Mesures**

- `energyJ(run, tool)`, `anyEnergyJ`, `energyKWh`, `co2G(results, run, tool)`, `meanPowerW`.
- `components(run, tool)` et `energyRange`, `energyRepetitions`, `energyExtent(runs)`.
- `tool` vaut `'codecarbon'` ou `'jouleProfiler'`. Les libellés sont dans `TOOL_LABEL`.

**Validité**

- `isValid`, `isInconsistent`, `isComparable(run, tool?)`, `comparableRuns`, `excludedRuns`, `checkConsistency`.

**Configurations**

- `configSpace(results)` renvoie `{ grids, timeSteps, available, has(n, nt), mode, largest }`.
- Aussi : `configKey`, `problemSize(run)` (`(n+1)² × nt`).

**Recherche**

- `findRun(results, { algo, variant, phase, n, nt, iterations })`, `findRunById`, `referenceRun`, `pinnCounterpart`, `runsForConfig`, `variantsOf`, `algosPresent`.
- `sortRuns`, `seriesKey(run)`. Pour le PINN, la clé inclut `-it<iterations>` : le run sous-entraîné `it500` a la même variante `small` que le run valide.
- `byAlgo`, `byVariant`, `bySeries`, `byN`.

**Dérivées**

- `speedup(slow, fast, tool)` et `timeRatio`.
- `breakEven(trainJ, inferJ, solveJ)` : le plus petit k entier tel que `E_train + k·E_infer < k·E_solve`, ou `Infinity`.
- `instrumentRatio(run)` : rapport CodeCarbon / Joule Profiler.
- `median(values)`.

**CO₂ et équivalents**

- `carbonIntensity(results, run?)`, `jToKWh`, `jToCo2G`.
- `toEquivalents(J, equivalentsFile, gPerKWh)` et `bestEquivalent`.

**Champs**

- `fieldForRun`, `fieldForRunOrTwin(results, fields, run)`, `referenceField`, `trainingForRun`.
- `sanityFacts(results)` : afficher `problem.sanity`, jamais les valeurs du README. Le mock donne 0,0073 au bord.
- `initialCondition(results, size)`, `radiusAbove(data, size, 0.5)`.

**Formatage fr-FR** (`format.ts`)

| Fonction | Exemple |
|---|---|
| `formatEnergy(J)` | « 33,3 µWh » |
| `energyParts(J)` | `{ value, unit, text }` |
| `formatKWhSci(J)` | « 3,3 × 10⁻⁶ kWh » |
| `formatJoules` | — |
| `formatCO2(g)` | « 190 µg CO₂e » |
| `formatDuration(s)` | — |
| `formatPower` | — |
| `formatPercent(ratio)` | — |
| `formatRatio(x)` | « ×25,3 » |
| `formatCount` | « 1/4 000 » |
| `formatSci` | — |
| `formatNumber` | — |
| `formatInt` | — |
| `formatIntensity` | — |
| `formatDate` | — |
| `formatConfig(n, nt)` | — |

### Composants partagés v2 (import `../../components`)

**Coquille (montée par l'AppShell, à ne pas réutiliser dans une page)** : `TopBar` (onglets-autocollants, dans le flux, sur tissue), `ProvisionalNote` (note « Chiffres provisoires » si `isMock`), `BootLoader` (chargement sur tissue, foule en ondulation), `AnimatedOutlet` + `FieldWipe` (volet ondulé de la couleur d'arrivée), `PuffsLayer` (vapeur), `Footer` (encre, avec `SessionLine` : phrase + mini-machine), `DataErrorScreen`, `RouteError`.

`useShell().revealed` : vrai une fois le chargement retiré (démarrer la chorégraphie après). `useNavMode` / `navMode` : conservés **sans effet**.

**Contrôles** (`Controls/`)

| Composant | Props |
|---|---|
| `Button` | `{ to? \| href? \| onClick, variant?: 'primary' \| 'sticker', flame?, picto?: PictoName, pressed?, download? }`. Primary = `--sun` + flamme : **un par vue**. |
| `TextLink` | `{ to? \| href? \| onClick }` action secondaire soulignée rouge (ou classe `u-link`). |
| `Switch` | `{ checked, onChange(bool), offLabel, onLabel, label, disabled? }` interrupteur à bouton-visage (instrument, unité, masse, phase, échelle). `false` = option de gauche. |
| `Key` | `{ pressed?, sub?, size?: 'lg' \| 'md' \| 'mini', unavailable?, ...button }` touche à profondeur (32/64/128, préréglages ×1 000…). |
| `StickerTabs<T>` | `{ items: {id,label,picto?}[], value, onChange, label, size?: 'md' \| 'sm' }` onglets-autocollants (vues du Labo, courses de l'Arène). |
| `Sticker` | `{ as?, tilt?, radius?, shadow?: 1-4, tone? }` objet encadré (fiche, porte, équation). |
| `Bubble` | `{ tail?: 'bottom-left' \| 'bottom-right' \| 'left' \| 'top-left' \| 'none', tilt? }` bulle de dialogue Shantell. |
| `ConfigPicker` | inchangé (`space, value, onChange, onAll?, all?, disabled?, disabledReason?`), rendu en mini-touches ; « Les 3 couples » en mode couples. |

**Illustration**

| Composant | Props |
|---|---|
| `Machine` | `{ heat: 0-1, screen?, progress?, size?=200, shake?: any (secousse quand ça change), off?, tone?: 'heat' \| 'codecarbon' \| 'joule', bob? }`. Chaleur depuis l'énergie : `heatFromJoules(J)` (`lib/heat`). |
| `MethodBadge` | `{ algo, size?=58, mood?, still?, layoutId?, seed? }` badge mini (barres, nuages, légendes ; `layoutId` Arène → Labo). |
| `MethodCharacter` | `{ algo, mood?: 'smile' \| 'smug' \| 'o' \| 'flat' \| 'wavy', pose?: 'idle' \| 'run' \| 'sit' \| 'think', height?=240, working? }`. `GroundShadow` à poser dessous. Répliques : `ALGO_META[a].line`. |
| `Flame` | `{ size?=44, scale?, fast? }` ; `flameScale(t)` = 0,32 + 0,9·t (position log de la barre). |
| `usePuffs(ref, { rate, active?, speed? })` | bouffées ∝ puissance ; `emberRateFromPower(W)` inchangé. |
| `CellPatch` | `{ hero?, radius?, shadow?, tilt? }` cadre du tissu (`--cell-bg`, 4 px). |
| `CellCrowd` | `{ sample(x,y)→u, onFrame?(dt), pitch?, still?, ripple?, frameKey?, ariaLabel? }` foule de cellules à visages (héros : y passer le solveur du Récit). |
| `CellField` | `{ data, size, n?, vmax?, colormap?: 'u' \| 'error', iso?, ripple?, breathe?, eyes?, ariaLabel, children? }` champ réel en cellules carrées + bord u = 0,5 en marches ; `ripple` rejoue l'ondulation (touches du Labo). |
| `WaveEdge` | `{ to: 'paper' \| 'tissue' \| 'sun' \| 'sky' \| 'mint' \| 'ink', variant?: 0-3, position?: 'bottom' \| 'top' }` seul séparateur de sections. |
| `Picto` | `{ name: 'book' \| 'cup' \| 'flask' \| 'chevron' \| 'play' \| 'pause' \| 'dice' \| 'phone' \| 'bulb' \| 'car' \| 'arrow' \| 'gear', size?, rotate? }`. |
| `HandNote` | `{ arrow?: ArrowDir, tone?: 'ink' \| 'red', tilt?, size?, delay?, play?, decorative? }` note Shantell + flèche ; `HandArrow`, `DrawnUnderline` (gribouillis orange), `DrawnCircle` (cercle rouge), `Highlight` (surligneur `--sun`, prop `on`). Tracés au viewport ou quand `play` passe à true. |

**Mesures, validité, graphiques**

| Composant | Props |
|---|---|
| `Stamp` | `{ run? \| state: 'ok' \| 'ref' \| 'fail', children?, drop?: any (retombe), size?, noTip? }` ; `stampOf(run)` → `{ state, text, tip }`. |
| `ValidityGauge` | `{ run }` règle papier 0 → 5 %. |
| `InstrumentMark` | `{ tool, color? (couleur de méthode), shape?: 'dot' \| 'bar', size? }` CodeCarbon plein, Joule creux. |
| `InstrumentLegend`, `AlgoLegend`, `VariantLegend`, `FieldLegend` | légendes dessinées (`FieldLegend` = ex-`HeatLegend`, rampe `'u'` ou `'error'`). |
| `Tooltip`, `ChartTooltip` | API inchangée, bulle papier ; mettre la ligne « d'où vient ce chiffre » dans un `<small>`. |
| `Heatmap` | API inchangée (`colormap` : `'u'` \| `'error'`) ; `overlays` est rendu en **puces sous le champ** (plus de coins). |
| `AnimatedNumber` | `{ value, format, log?=true, from?, duration?=1,1 s, startOnView? }` roule dans l'espace log, sans halo. |
| `Reveal` | `{ as?, delay? (s), tilt?, once?, amount?=0,18 }` « Rise » sans flou. **Rationné**. |
| `AsyncGate`, `ThinkingSkeleton({ height?, label?, algo? })`, `EmptyState({ algo? })`, `InlineError` | états de données ; plus de spinner ni de balayage. |
| `useSessionMeter().add(key, label, joules, { once })` | inchangé ; préférer `useMeterAdd()` (même fonction, stable : pas de re-rendu à chaque mise à jour du total). |

**Utilitaires CSS** (`global.css`) : `u-wrap`, `u-field-{paper,tissue,sun,sky,mint,ink}`, `u-grain`, `u-section`, `u-hero-title`, `u-lede`, `u-num` (Atkinson tabulaire), `u-num-big`, `u-num-xl`, `u-hand`, `u-small`, `u-chip`, `u-tag` (`data-good` = mint), `u-link`, `u-stripes` (hachures de `--c`), `u-hatched`, `u-sr-only`, boucles `u-blink`, `u-bob`, `u-shake`.

**Exports `@deprecated` (alias v1, à remplacer pendant le restyle)** : `AlgoGlyph`, `AlgoChip`(gardé, restylé) → `MethodBadge` ; `ValidityBadge` → `Stamp` ; `LoadingSweep` → `ThinkingSkeleton` ; `HeatLegend` → `FieldLegend` ; `useEmbers` → `usePuffs` ; `SessionMeter` → `SessionLine` (pied de page seulement) ; `AcquisitionLoader`, `ScanCurtain` ; dans `lib/motion` : `ease`, `dur`, `ms`, `spring`, `revealVariants` ; dans `lib/heat` : `HEAT_STOPS` (7 crans), `COLD_STOPS`, colormaps `'heat'`/`'cold'`. Supprimés : `Nav`, `MockBanner`, `EmbersLayer`.

## Données à l'exécution et Docker

Le front **ne met jamais les données dans le bundle** : il les lit avec `fetch`, sans cache HTTP.

Ordre de résolution, défini dans `src/data/load.ts` :

1. `/data/results.json` : le volume `./results` monté par `docker-compose.yml` en lecture seule.
2. `/data-mock/results.json` : le mock embarqué dans l'image, copié depuis `public/data` au build.

Ce repli ne se déclenche que si le fichier est **absent** : 404, réseau, ou page HTML renvoyée à la place. Un fichier **présent mais invalide** (JSON cassé ou contrat non respecté) affiche un écran d'erreur qui liste les chemins zod fautifs. Les équipes voient ainsi leur erreur au lieu d'un mock silencieux. Un bouton permet d'afficher le mock.

Les annexes (`fields`, `training`, `equivalents`) sont lues **dans la même base** que `results.json`, via `results.files`. On ne mélange donc jamais de vraies mesures avec des champs fictifs. Une annexe absente masque simplement sa section.

Pourquoi ce choix plutôt qu'un entrypoint qui copierait le mock dans le volume :

- on n'écrit jamais dans `./results`, monté en `:ro` ;
- on évite tout mélange entre fichiers réels et fictifs ;
- le bandeau peut dire « aucune mesure dans /data ».

Côté nginx (`nginx.conf`) :

- `/data/` et `/data-mock/` sont servis avec `Cache-Control: no-cache` et un vrai 404 quand le fichier manque ;
- `/assets/*` (fichiers fingerprintés) a un cache d'un an, `immutable` ;
- le fallback SPA sert `index.html` sans cache ;
- gzip est activé pour JS, CSS, JSON et SVG ;
- `/healthz` répond pour le `HEALTHCHECK`.

```bash
docker compose up --build -d front      # http://localhost:8080
cp results.json fields.json ./results/  # rafraîchir la page : les vraies mesures s'affichent
```

`meta.isMock = true` affiche la note « Chiffres provisoires », qui ne peut pas être masquée. Les vrais fichiers produits par `integration/export_results.py` ont `isMock: false`.

## Limites connues

- **Pas de trace de puissance dans le contrat.** `types.ts` ne contient ni `trace.power` ni série temporelle des instruments. L'oscilloscope (DESIGN §5.3, §6.4) doit utiliser son état vide, le schéma du protocole, tant que le contrat n'a pas été étendu (`traces.json`, à ajouter à `types.ts`, `schema.ts` et `export_results.py`).
- **Champs limités.** `fields.json` ne contient qu'un petit nombre de séries : la référence, `algo1-lu-n32-nt100`, `algo2-consistent-n64-nt200` à T seulement, et les PINN à t = 2 et 4. Les séries des runs PINN sont rattachées au run **train**. On les retrouve avec `fieldForRunOrTwin`. La visionneuse doit gérer « pas de champ pour ce run ».
- **Pas de solveur côté front.** Le solveur Fisher-KPP du Récit (le worker) reste à écrire par la page Récit.
- **Carte d'erreur à t = T.** Elle n'est possible que pour des séries de même taille que la référence (65×65), ou après `resampleGrid`.
- **Poids des polices.** Bricolage Grotesque est chargée en `standard` (wght + wdth + opsz) : environ 130 kB pour le sous-ensemble latin.

## Performances

- **Bundle** : React/React Router et motion sont dans leurs propres chunks (`react-*.js`, `motion-*.js`, cache long entre déploiements). zod (`schema-*.js`) se charge à la demande, en parallèle de `results.json`, que `index.html` précharge dès le premier octet.
- **KaTeX** n'est pas exécuté dans le navigateur : les formules sont des fichiers `.tex` importés avec `?katex` (`import html from './f.tex?katex'`), rendus au build par le plugin `katex-prerender` de `vite.config.ts`. Une valeur calculée s'écrit `\text{@@1}` dans le `.tex` et se remplace dans la chaîne HTML.
- **Canvas** : `colU`/`errorColor`/`machineColor` lisent une table de 1024 couleurs précalculées ; `CellCrowd`/`CellField` gardent la taille du canvas en cache (ResizeObserver) au lieu de lire le layout à chaque image ; `CellField` échantillonne le champ et trace le bord iso une fois par champ.
- **Compteur de session** : pour seulement alimenter le compteur, utiliser `useMeterAdd()` ; `useSessionMeter()` re-rend le composant à chaque publication du total (toutes les 250 ms pendant une simulation).
- **Docker** : les fichiers statiques sont pré-compressés au build (`gzip -9`) et servis par `gzip_static`.
