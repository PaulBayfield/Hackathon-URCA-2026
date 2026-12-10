# DESIGN v2 — Front « Ça chauffe, docteur »

Spec produit et visuelle du front du Hackathon URCA 2026 (*Estimation de l'empreinte carbone des calculs*).
Elle remplace entièrement la v1 « Deux chaleurs » (fond IRM sombre, serif éditoriale, overlays mono), que l'utilisateur a **rejetée**.
Elle traduit fidèlement le **concept A, « claire et illustrée »**, choisi par l'utilisateur. Langue de l'UI : **français**.

- Référence visuelle (source de vérité en cas de doute) : `docs/concept/index.html` (maquette vivante, à ouvrir dans un navigateur), `docs/concept/SPEC.md`, `docs/concept/shots/` (`1440-hero.png`, `1440-compare.png`, `1440-play-128.png`).
- Données : `docs/DATA_CONTRACT.md` fait autorité sur les fichiers et les types. Ce document ne redéfinit pas le contrat.
- Code : `docs/ARCHITECTURE.md` décrit l'arborescence et les API partagées. Le câblage des données et les fonctionnalités restent ; **seule la couche visuelle change**.

> Rappel des règles du README, qui priment sur tout le reste :
> - **Pas** d'étude de convergence, **pas** de comparaison « à précision égale ». Chaque algo tourne avec les paramètres communs, et on mesure l'énergie.
> - L'erreur L2 relative à t = T sert **uniquement de contrôle de validité** (seuil 5 %). Elle s'affiche comme un **tampon** (validé / recalé). Elle n'est jamais un axe à optimiser, ni l'abscisse ou l'ordonnée d'un graphique de « compromis ».
> - Un run invalide (par exemple un PINN sous-entraîné) est **signalé et exclu** des comparaisons d'énergie.
> - Référence : algo1, n = 128, nt = 400, sur les 129 × 129 points `x = i/128, y = j/128`.
> - PINN : les coûts d'**entraînement** et d'**inférence** sont mesurés **séparément**.
> - Mesure : boucle de runs courts, CodeCarbon `measure_power_secs = 1`, consommation au repos soustraite, une machine Linux, CPU seul, kWh puis CO₂ (FRA, hors ligne). 5 répétitions, médiane.
> - Configurations : les 9 combinaisons n × nt ou les 3 couples (32,100), (64,200), (128,400). **L'UI gère les deux** (détection automatique).

---

## 0. Ce qui a changé et pourquoi

Le retour de l'utilisateur sur la v1 : « horrible, trop moche, ultra slop ». Il demandait au départ un site **ultra vivant et sympathique**, animé partout, y compris en ambiance, et sans slop IA.

Diagnostic de la v1, dont chaque point est désormais **interdit** (liste complète au §10) :
- fond bleu nuit ou quasi noir partout, texte terne à faible contraste ;
- titre en serif éditoriale (Fraunces) avec **un mot en italique colorée** (« à calculer ? ») ;
- micro-étiquettes mono en CAPITALES espacées partout (« HACKATHON URCA 2026 · … », « 02 · #COURSE », overlays DICOM dans chaque coin) ;
- nav en pilule flottante avec pastille de statut, toggles segmentés en pilule, cartes à filet 1 px sur fond sombre, ruban vertical ;
- halo et orbe lumineux comme visuel, esthétique « tableau de bord de vaisseau » ;
- numéros de section en surtitre, compteur gadget « Pendant que vous lisez… », grilles de filets fins.

**La v2 est l'inverse** : des aplats de couleur vive et claire, un contour d'encre épais, des ombres dures décalées, des personnages et une tumeur faite de cellules avec des yeux. Le calcul tourne pour de vrai dans le navigateur et les annotations sont écrites à la main.
Règle d'or héritée du concept : **tout ce qui bouge veut dire quelque chose**, que ce soit le solveur, la chaleur ou l'énergie.

### 0.1 Recherches (décembre 2026) et ce qu'on en retient
- Listes « anti-slop » ([ban list ux-skill](https://github.com/Laith0003/ux-skill/wiki/Anti-AI-slop-ban-list), [catalogue pixelslop](https://cdn.jsdelivr.net/npm/pixelslop@0.3.8/dist/skill/resources/ai-slop-patterns.md), [impeccable anti-patterns](https://www.mintlify.com/pbakaus/impeccable/concepts/anti-patterns), [« AI purple problem »](https://www.indiehackers.com/post/the-ai-purple-problem-why-every-ai-brand-looks-the-same-6cb0aa2a02)). Les marqueurs récurrents sont le dégradé violet, Inter partout, la serif lourde pour tous les titres, le glassmorphism, les halos, le héros centré suivi de 3 cartes, les fondus au scroll sur chaque élément, les boucles sans état, le style par défaut des bibliothèques de graphiques et les émojis comme icônes. La police est le levier le plus fort : on la choisit pour le ton du projet.
- Néo-brutalisme ([NN/g](https://www.nngroup.com/articles/neobrutalism/), [guide daisyUI](https://trends.daisyui.com/trend/neubrutalism/)). Ombre nette sans flou, bouton qui « rentre » dans son ombre au clic. Pièges : couleurs vives illisibles, encombrement, états non signalés. D'où les règles suivantes : texte toujours en encre sur les aplats, 2 à 3 aplats par page, padding généreux autour des gros contours, focus très visible.
- Explorables ([Nicky Case](https://blog.ncase.me/explorable-explanations/), [Distill](https://distill.pub/2020/communicating-with-interactive-articles/)) : apprendre en manipulant, et finir par un bac à sable. C'est le rôle du Labo.
- Mouvement ([Emil Kowalski](https://emilkowal.ski/ui/great-animations), [Smashing, reduced motion](https://www.smashingmagazine.com/2020/09/design-reduced-motion-sensitivities/)). Ressorts réservés aux gestes physiques, pas d'animation sur les actions répétées, une variante réduite pour chaque effet « déclencheur » (rebond, boucle).

---

## 1. Architecture de l'information (inchangée)

3 routes, pas plus :

| Route | Onglet | Rôle | Public |
|---|---|---|---|
| `/` | « Le récit » | Récit scrollé : tumeur vivante → équation → 3 méthodes → mesurer → ×25 → contrôle → portes | Jury (pitch de 5 min, 1re impression) |
| `/arene` | « L'arène » | Comparaisons d'énergie : qui chauffe le plus, courses, entraîner ou résoudre, CodeCarbon contre Joule Profiler, composants, taille | Jury et équipe |
| `/labo` | « Le labo » | Bac à sable d'un run : champ u(t), erreur à T, énergie, répétitions, entraînement PINN, équivalents, puis « Protocole » | Équipe, questions du jury |

Les deep-links et les ancres ne changent pas : `/labo?run=…`, `/labo?a=…&b=…`, `/arene#tableau|#course|#ia|#instruments|#composants|#taille`.

Nom affiché : **« Ça chauffe, docteur »**, sous-titre « Hackathon URCA 2026 ». Le nom de paquet `deux-chaleurs` ne change pas.

## 2. Données (renvoi)

Les fichiers, les types, les dérivées (`speedup`, `breakEven`, `instrumentRatio`, `isComparable`) et le mock sont décrits dans `DATA_CONTRACT.md` et `ARCHITECTURE.md`, et ne changent pas.
Une seule règle visuelle dépend des données : **chaque nombre affiché vient des données** (ou d'une dérivée), et chaque annotation manuscrite qui cite un nombre le calcule. Exemple : « ÷ 24 avec la LU ! » est calculé, jamais écrit en dur.

---

## 3. Tokens

### 3.1 Décision clair / sombre
**Clair uniquement.** `color-scheme: light` sur `:root`, et aucune media query `prefers-color-scheme: dark`. Le thème sombre est précisément le style rejeté, et toute l'identité repose sur des aplats lumineux et l'encre. Le seul aplat sombre est le pied de page, en encre.

### 3.2 Palette (`src/styles/tokens.css`)

```css
:root {
  color-scheme: light;

  /* Encre et papier */
  --paper:        #FFF9F2;  /* fond Arène et sections comparaison, faces des boutons, visages */
  --ink:          #241A33;  /* TOUT le texte, tous les contours, toutes les ombres */
  --ink-soft:     #4A3F5C;  /* texte secondaire seulement (9,3:1 sur papier, ≥ 6,7:1 sur tous les aplats) */
  --white:        #FFFFFF;  /* reflet des yeux, plaque du logo, bouffées de vapeur */

  /* Aplats (un aplat = une section) */
  --tissue:       #FFD3DB;  /* rose tissu : barre du haut, héros du Récit */
  --tissue-deep:  #FFB8C5;  /* petits remplissages de pictos */
  --sun:          #FFD23F;  /* jaune soleil : aplat « casting », bouton principal, onglet, touche, interrupteur actifs */
  --sky:          #BFE2FF;  /* bleu ciel : aplat Labo, machine froide */
  --sky-deep:     #7CC2FF;
  --mint:         #D4F5E4;  /* étiquettes « optimisé », carte d'équivalence, aplat du contrôle */
  --mint-deep:    #8FE3BF;

  /* Champ u (cellules) : SEULE rampe autorisée avec celle de la machine */
  --cell-bg:      #FFF1D6;  /* fond du patch de tissu */
  --cell-0:       #FFE7A0;  /* u = 0   cellule saine */
  --cell-half:    #FF9C5B;  /* u = 0,5 bord de la tumeur */
  --tumour:       #F03E4C;  /* u = 1   cellule tumorale */
  --tumour-deep:  #B81D3A;  /* contour des cellules malades, annotations manuscrites, tampon « recalé » */

  /* Énergie : orange réservé à l'énergie */
  --heat:         #FF7A1A;  /* flammes, gribouillis « chauffe. », barres de progression des écrans de machine */
  --heat-soft:    #FFC089;  /* aires d'énergie (au-dessus du repos, énergie cumulée) */
  --heat-hot:     #FF6B3D;  /* fin de la rampe de la machine */

  /* Identité des méthodes (aplats des personnages, barres, lignes) */
  --df:      #2D5BFF;  /* différences finies : tuile-grille bleue */
  --ef:      #12A36A;  /* éléments finis : triangle-maillage vert */
  --pinn:    #C042E8;  /* PINN : blob-neurone violet */
  /* Variantes « texte » (contraste ≥ 5:1 sur papier) : libellés colorés, tampon validé */
  --df-deep:   #1F44D6;
  --ef-deep:   #0B7A4E;
  --pinn-deep: #8E1FB3;

  /* Ombres dures (jamais de flou) */
  --shadow-1: 3px 3px 0 var(--ink);   /* puces, onglets, bulles, petits boutons */
  --shadow-2: 4px 4px 0 var(--ink);   /* boutons, barres, interrupteur */
  --shadow-3: 6px 6px 0 var(--ink);   /* carte d'équivalence, patch du Labo, portes */
  --shadow-4: 8px 8px 0 var(--ink);   /* patch du héros */
  --depth-key: 0 8px 0 var(--ink);    /* touches : profondeur verticale */
}
```

Contrastes mesurés (WCAG) :
- `--ink` donne de 11,4:1 à 15,8:1 sur tous les aplats.
- Le blanc sur `--df` donne 5,2:1, ce qui autorise les libellés blancs dans les barres DF.
- Sur `--ef`, il faut **l'encre** (5,1:1) : le blanc donne 3,2:1 et échoue.
- Sur `--pinn`, ni le blanc ni l'encre ne passent en petit texte (4,1:1). Les libellés dans les barres PINN font donc ≥ 19 px en gras, ou sont placés hors de la barre, en encre.
- `--ef` sur papier donne 3,1:1, d'où `--ef-deep` (5,1:1) pour tout texte vert.

Règles d'usage :
1. **Un aplat par section.** Les sections changent de couleur au niveau d'un **bord ondulé SVG**, le seul séparateur du site. Pas de filet, pas de `<hr>`. Au maximum 3 aplats différents par page, sans compter la barre du haut et le pied de page.
2. **Pas de dégradé**, sauf la rampe des cellules (u) et la rampe thermique de la machine (h) : `--sky-deep → --mint-deep → --sun → --heat-hot`. Les variantes optimisées utilisent des **hachures diagonales** dans la couleur de la méthode (`repeating-linear-gradient(-45deg, c 0 9px, mix(c 55%, #fff) 9px 18px)`), ce qui est un motif et non un dégradé.
3. **Orange `--heat` = énergie, et seulement l'énergie.** Rouge `--tumour` = tumeur, plus les annotations manuscrites. Les couleurs de méthode ne servent qu'à identifier une méthode. Les aplats ne portent aucune donnée.
4. **Grain papier** : `feTurbulence` à ~5 % (`mix-blend-mode: multiply`, statique) sur les aplats colorés seulement, jamais sur `--paper` ni sur les graphiques.
5. Carte d'erreur |u − u_ref| (Labo) : rampe froide `--paper → --sky → --ink-soft`. L'erreur n'est ni de la chaleur ni de la tumeur.
6. CodeCarbon et Joule Profiler se distinguent **par la forme**, pas par la couleur. Quand les deux apparaissent ensemble : CodeCarbon = **marque pleine** (disque ou barre remplis de la couleur de méthode, contour encre) ; Joule = **marque creuse** (remplissage papier, contour de 3 px dans la couleur de méthode, puis 1,5 px d'encre extérieur).

### 3.3 Polices (self-hosted, @fontsource, versions figées)

| Rôle | Police | Paquet | Import |
|---|---|---|---|
| Titres et grands nombres | **Bricolage Grotesque Variable** (wght 200–800, wdth 75–100, opsz 12–96) | `@fontsource-variable/bricolage-grotesque@5.3.0` | `@fontsource-variable/bricolage-grotesque/standard.css` (wght + wdth + opsz) |
| Texte et UI | **Atkinson Hyperlegible Next Variable** (wght 200–800) | `@fontsource-variable/atkinson-hyperlegible-next@5.3.0` | `@fontsource-variable/atkinson-hyperlegible-next/wght.css` |
| Annotations manuscrites | **Shantell Sans Variable** | `@fontsource-variable/shantell-sans@5.3.0` | `@fontsource-variable/shantell-sans/wght.css` |
| Maths | KaTeX | `katex@0.19.1` (inchangé) | Équation de Fisher-KPP seulement |

Les versions 5.3.0 datent du 2026-07-19. La 5.3.1 est sortie le 2026-12-06, il y a moins de deux semaines : on ne la prend pas.
**À retirer de `package.json`** : `@fontsource-variable/fraunces`, `@fontsource-variable/instrument-sans`, `@fontsource-variable/jetbrains-mono`.

```css
--f-display: "Bricolage Grotesque Variable", "Arial Black", sans-serif;
--f-text:    "Atkinson Hyperlegible Next Variable", Verdana, sans-serif;
--f-hand:    "Shantell Sans Variable", "Comic Sans MS", cursive;
```

Rôles stricts :
- **Bricolage** : titres h1 et h2, noms de méthodes, grands nombres, texte des touches, wordmark, tampons. Toujours en 800. `font-variation-settings: "wdth" 80–92, "opsz" 72–96`. Les nombres utilisent `"wdth" 80` avec `font-variant-numeric: tabular-nums`.
- **Atkinson** : tout le reste (corps, boutons, libellés, axes, infobulles, tableaux), en 400 et 700. Les nombres d'axes et de tableaux sont en Atkinson `tabular-nums`, **pas en mono**.
- **Shantell** (500/700) : **seulement** pour les bulles de dialogue, les notes posées sur les figures, les annotations de graphique et le commentaire réactif du Labo. Jamais pour le corps, les contrôles ou les nombres d'un axe.
- **Pas de capitales décoratives** (`text-transform: uppercase` interdit), **pas d'interlettrage positif**, **pas de monospace**, **pas d'italique d'accent**. Casse de phrase française partout. L'emphase vient d'un **élément dessiné** : le gribouillis orange sous « chauffe. », le cercle rouge tracé à la main autour de « 25 fois », ou le surligneur `--sun` derrière un terme de l'équation.

### 3.4 Échelle typographique

| Token | Valeur | Police | Réglages |
|---|---|---|---|
| `--fs-hero` | `clamp(3.375rem, 1.6rem + 5.6vw, 6.625rem)` (54 → 106 px) | Bricolage 800 | lh 0.92, tracking −0.018em, wdth 92, opsz 96 |
| `--fs-h2` | `clamp(2.5rem, 1.6rem + 3vw, 4.5rem)` (40 → 72 px) | Bricolage 800 | lh 0.95, tracking −0.02em, wdth 85, opsz 72 |
| `--fs-h3` | `clamp(1.375rem, 1.1rem + 0.9vw, 1.875rem)` (22 → 30 px) | Bricolage 800 | lh 1.05, wdth 90 |
| `--fs-num-xl` | `clamp(2.5rem, 1.8rem + 2.4vw, 4rem)` | Bricolage 800 | wdth 80, tabular : chiffre-héros d'une fiche, ×25 |
| `--fs-num` | `1.875rem` (30 px) | Bricolage 800 | wdth 80, tabular : valeurs en bout de barre ; unité en Atkinson 700, 15 px |
| `--fs-lede` | `clamp(1.125rem, 1rem + 0.4vw, 1.3125rem)` (18 → 21 px) | Atkinson 400 | lh 1.5, ≤ 30em |
| `--fs-body` | `1.125rem` (18 px) | Atkinson 400 | lh 1.5, ≤ 62ch |
| `--fs-small` | `0.9375rem` (15 px) | Atkinson 400/700 | axes, légendes, étiquettes |
| `--fs-hand` | `clamp(1rem, 0.9rem + 0.35vw, 1.375rem)` (16 → 22 px) | Shantell 500/700 | lh 1.15–1.25 |

Aucun texte sous 14 px. Format des nombres inchangé (`Intl.NumberFormat('fr-FR')`, préfixes SI en Wh, kWh scientifique dans les infobulles et tableaux). `src/data/format.ts` reste.

### 3.5 Espacement, mise en page, formes

- Base 4 px, de `--s-1` (4) à `--s-10` (144), inchangé. Les sections varient leur padding vertical (70–150 px) : **jamais le même padding partout**. Un bord ondulé prend 60 px en bas de section.
- Conteneur `.wrap` : max 1320 px, padding latéral 40 px (desktop), **16 px** (≤ 900 px). Les grilles sont asymétriques (5/6, 7/5, 1.25/1/1, 300 px/1fr). **Jamais 3 colonnes égales de cartes identiques.**
- **Contours** : 2,6 px pour les pictos, **3 px** sur tout élément interactif, les autocollants et les barres, **4 px** sur les grands objets (patch de tissu, personnages, machine).
- **Rayons selon le rôle** : boutons et onglets 14–16 px · touches 20 px · barres 12 px · bulles 16–18 px · puces 10 px · étiquettes 999 px · patch du héros irrégulier `56px 64px 52px 70px` · patch du Labo 28 px · carte d'équivalence 26 px. Aucun rayon unique partout.
- **Élévation** = ombre dure décalée (`--shadow-1…4`). **Jamais de `blur`, de `box-shadow` flou, de halo ou de `backdrop-filter`.**
- **Inclinaisons choisies à la main**, sur peu d'éléments : onglet actif −3°, plaque du logo −2°, patch du héros +1,5°, notes ±3–4°, carte d'équivalence −0,6°, tampon −5°. Les contrôles et les données restent droits.
- **Presque pas de cartes.** Le contenu pose directement sur l'aplat. Seuls objets encadrés : la carte d'équivalence (une vraie comparaison), le patch de tissu, les portes du Récit et la fiche du run du Labo.
- **Bord ondulé** `<WaveEdge to="sun" variant={0..3} />` : SVG 1440 × 60, `preserveAspectRatio="none"`, chemin en vague douce rempli de l'aplat suivant. Quatre chemins variés, copiés de la maquette (`docs/concept/index.html`, classe `.edge`), pour que deux bords voisins ne se ressemblent pas.

### 3.6 Correspondance avec les tokens v1 (migration)

| v1 | v2 |
|---|---|
| `--ink-0/1/2/3`, `--line` (fonds sombres) | supprimés. Fonds : `--paper`, `--tissue`, `--sun`, `--sky`, `--mint` |
| `--bone-0/1/2` (texte clair) | `--ink`, `--ink-soft` |
| `--urca`, `--urca-hi` (interaction) | `--sun` (actif), `--ink` (focus) |
| `--heat-0…6` (rampe u et énergie) | u : `--cell-0 → --cell-half → --tumour` · énergie : `--heat`, `--heat-soft` |
| `--algo-fd/fem/pinn` | `--df`, `--ef`, `--pinn` (+ `-deep` pour le texte). Mettre à jour `ALGO_META.color` dans `src/lib/algos.ts` |
| `--ok`, `--void` | tampon `--ef-deep` (validé), tampon `--tumour-deep` + hachures encre à 15 % (recalé) |
| `--bronze-*` | supprimés (le logo URCA original suffit) |
| `--fs-mono`, `--fs-micro` | supprimés |

---

## 4. Langage d'illustration

Vectoriel plat, contours d'encre, **un trait de reflet blanc** sur les objets ronds, des **yeux à deux points** avec un reflet blanc. On s'inspire de l'aplat Kurzgesagt, mais posé sur des aplats clairs. Tout est en SVG maison (composants React) ou en Canvas 2D pour les champs. **Aucune bibliothèque d'icônes**, aucun émoji, aucune image IA.

### 4.1 Grammaire commune des personnages
- **Œil** : disque d'encre r = 7 (à l'échelle 200 px), reflet blanc r = 2,2 décalé de (+2, −3). Clignement : `scaleY(1 → 0.1 → 1)` sur 4 % d'un cycle de 4,6 s, avec une **phase propre à chaque personnage** (délai négatif aléatoire seedé).
- **Bouches**, selon l'humeur : `smile` (arc, 4 px), `smug` (arc asymétrique), `o` (ellipse pleine, surprise ou apprentissage), `flat` (trait), `wavy` (vague : surchauffe).
- **Joues** : ellipses `--tumour`, opacité 0 → 0,6 selon la chaleur.
- **Pieds** : rectangles d'encre arrondis (r = 4–5). **Ombre au sol** : pilule d'encre à 12 %.
- **Visage** : un « écran » papier arrondi (4 px d'encre) posé sur le corps coloré.

### 4.2 La tumeur
- **Héros (Récit)** : une **foule de cellules** en empilement hexagonal (pas de 31 px en desktop, 24 px en mobile, léger jitter déterministe de ±2,2 px) posée sur `--cell-bg`, dans le **patch** (4 px d'encre, rayons irréguliers, `--shadow-4`, +1,5°). Chaque cellule :
  - couleur = `colU(u)` (u < 0,5 : `--cell-0 → --cell-half` ; u ≥ 0,5 : `--cell-half → --tumour`) ; rayon = `r·(0.86 + 0.08·wob + 0.16·u)` ;
  - contour 1,4 px brun à 40 % si saine, 2 px `#9E1B33` si u > 0,5 ; arc de reflet blanc (75 %, épaisseur 0,14 r) ;
  - **yeux qui suivent le pointeur** (décalage max 1,4 px), clignement 140 ms toutes les ~5 s, chacune à sa phase ;
  - au-dessus de u > 0,55 : **sourcils froncés** (deux traits d'encre) et oscillation plus rapide (`1,6 + 2,2·u` rad/s, rotation ±0,08 rad).
  u vient du **vrai solveur Fisher-KPP** du Récit (`src/pages/Recit/sim`, paramètres README D = 0,002, ρ = 1, σ = 0,08, A = 0,5), échantillonné en bilinéaire.
- **Labo et vignettes** : le champ 129 × 129 réel, dessiné en **cellules carrées arrondies** sur la grille du run : n = 32 donne des carrés espacés (padding 10 %, rayon 32 %) **avec des yeux** sur les cellules u > 0,5 ; n = 64 des carrés serrés ; n = 128 un aplat continu. Le **bord u = 0,5** est tracé à l'encre (3 px, bouts ronds). Il montre des marches visibles en 32 et une courbe lisse en 128. C'est le propos : plus fin, c'est plus net et plus cher.
- Mention obligatoire près du patch (note manuscrite) : « ceci est un vrai calcul. Fisher-KPP, tourne dans ton navigateur ». Le domaine est le carré [0,1]², on ne dessine pas de cerveau.

### 4.3 La machine (l'ordinateur qui mesure)
SVG 200 × 210 (`<Machine heat={h} screen="t = 2,3 / 4" progress={p} />`) : corps arrondi (r = 26, 4 px d'encre), écran papier (texte Atkinson 700 + barre de progression `--heat`), deux yeux, bouche, joues, **ventilateur latéral** (4 pales), **thermomètre** à gauche (colonne `--tumour`), pieds, et **vapeur** au-dessus (3 bouffées blanches à contour d'encre).
L'état est entièrement dicté par **h ∈ [0,1]** :

| h | Corps | Bouche | Joues | Ventilateur | Effets |
|---|---|---|---|---|---|
| 0 → 0,4 | `--sky-deep → --mint-deep` | sourire | 0 | 2,2 s/tour | — |
| 0,4 → 0,68 | `--mint-deep → --sun` | plate | (h − 0,4)·1,4 | accélère | — |
| 0,68 → 1 | `--sun → --heat-hot` | vague | jusqu'à 0,6 | `2,2 − 1,9·h` s/tour | **vapeur** dès h > 0,55, **sueur** (goutte `--sky-deep`) dès h > 0,8 |

- Le thermomètre monte à `4 + 60·h`. Le corps oscille doucement (`bob`, 3,2 s, 4 px). Un changement d'état d'énergie déclenche une **secousse** (`shake`, 450 ms).
- Mapping énergie vers chaleur (Labo, Récit ×25) : `h = clamp((log10(E_mWh) + 0,3) / 3,5)`. Il est monotone et logarithmique, comme les barres.
- **Câble d'alimentation** (héros) : trait d'encre de 6 px, avec des tirets `--sun` qui défilent. La vitesse du défilement est proportionnelle à la chaleur : c'est l'énergie qui circule.

### 4.4 Les trois méthodes (personnages)

| Méthode | Personnage | Animation propre (sens) | Badge mini (58 px) |
|---|---|---|---|
| DF (`--df`) | **Tuile-grille** carrée (r = 30), lignes de grille blanches, visage papier, un bras levé qui tient un nœud `--sun` | les lignes de grille s'allument **l'une après l'autre** en `--sun` (balayage de calcul, 180 ms par ligne) | carré bleu, 2 yeux blancs, sourire |
| EF (`--ef`) | **Triangle maillé** (sous-triangles blancs à 55 %), visage papier ovale | les arêtes du maillage pulsent par groupes (re-maillage) | triangle vert, 2 yeux |
| PINN (`--pinn`) | **Blob-neurone** avec arêtes blanches et 6 nœuds `--sun`, visage rond, bouche « o », **toque de diplômé** | les nœuds **pulsent en vague** (`scale 1 → 1.35`, 250 ms de décalage) : il apprend | rond violet, bouche « o » |

Répliques des bulles (Shantell) : DF « Je recalcule tout à chaque pas. Oui, tout. » · EF « Moi, je tiens dans un cerveau. » · PINN « Laisse-moi d'abord apprendre… ».
Remplace `AlgoGlyph` par `MethodBadge({ algo, size, mood? })` (mini) et `MethodCharacter({ algo, mood, pose })` (grand). Le `layoutId` partagé entre routes passe au badge.

### 4.5 L'énergie
- **Flamme** (symbole `#flame` de la maquette, 44 × 56) : extérieur `--heat` + intérieur `--sun`, contour de 3 px. Elle est posée **au bout de chaque barre d'énergie**, et sa taille vaut `0,32 + 0,9 · position log de la barre`. Elle vacille en permanence (`scale(.9, 1.12) rotate(±3°)`, 0,6 s alterné, cœur en contre-phase à 0,45 s).
- **Bouffées de vapeur** (remplacent les « braises » v1) : petits cercles blancs à contour d'encre de 2,5 px qui montent et grossissent (`translateY −34 px, scale .6 → 1.25`, 2,2 s). Le **débit est proportionnel à la puissance mesurée** (`emberRateFromPower(W)`, inchangé), avec 40 bouffées au maximum à l'écran. On garde le hook `useEmbers` (renommé `usePuffs`) et la couche unique, avec un dessin neuf.
- **Équivalents** : pictos dessinés dans le même trait de 2,6 px. **Téléphone** (batterie qui se remplit en boucle au pourcentage réel), **ampoule**, **voiture**, selon `equivalents.json`. Jamais d'émoji.
- **Gribouillis de chaleur** : la vague orange de 8 px sous « chauffe. ».

### 4.6 Pictos d'interface
Onglets : **livre** (récit, rempli `--tissue-deep`), **coupe** (arène, `--sun`), **fiole** (labo, `--sky`), à 26 px, trait de 2,6 px, bouts ronds. Autres pictos du même style si besoin (flèche manuscrite, chevron, lecture ou pause, dé « relancer »). Les **flèches d'annotation** sont des chemins courbes tracés à la main avec une pointe en V ouvert, en `--tumour-deep` (graphiques) ou `--ink` (notes).

### 4.7 Logo URCA
Dans la barre du haut : `URCA_original.png` (couleur) sur une **plaque blanche** (3 px d'encre, r = 12, `--shadow-1`, −2°), suivie du wordmark « Ça chauffe, docteur » (Bricolage 800, 22 px, wdth 85) et de « Hackathon URCA 2026 » (Atkinson 14 px, `--ink-soft`). Dans le pied de page : `URCA_white.png` sur l'encre.
L'asset `project_illustation` (IRM sombre) **n'est plus utilisé dans les pages**. Au plus, il apparaît en petite vignette encadrée (3 px d'encre, −2°) dans « Protocole → Le problème », légendée « l'illustration du sujet ».

---

## 5. Système de mouvement

### 5.1 Principes
1. **Tout ce qui bouge en continu encode quelque chose** : le solveur (tumeur), la chaleur ou l'énergie (machine, flammes, vapeur, câble), ou le calcul de la méthode (grille, maillage, nœuds). Le clignement et la respiration des personnages sont la seule « vie » non-donnée tolérée. Ils sont **désynchronisés** (phase par élément) et ils ne déplacent jamais la mise en page.
2. On anime uniquement `transform`, `opacity` et les attributs SVG des données (`width`, `d`, `cx`), pas `width` ni `height` en CSS (sauf la hauteur de l'accordéon, §8.6).
3. **Rien ne part de l'échelle 0** : on part de ≥ 0,94, ou de 0,5 pour la vapeur.
4. Les ressorts ne servent qu'à **la physique** : bouton d'interrupteur, mots qui atterrissent, tampon, podium, réordonnancement. Les actions répétées (survol de ligne, changement d'instrument rapide) restent **courtes**.
5. Les **fondus au scroll sont rationnés** : un titre et un bloc par section au maximum. Les graphiques entrent par **leur propre animation de données**, pas par un fondu.

### 5.2 Tokens (`src/lib/motion.ts` + variables CSS)

```css
--ease-out:  cubic-bezier(.23, 1, .32, 1);     /* entrées */
--ease-io:   cubic-bezier(.65, 0, .35, 1);     /* déplacements à l'écran, données */
--spring:    cubic-bezier(.34, 1.45, .64, 1);  /* rebond CSS (bouton, mots, tampon) */
--d-press: 140ms;  --d-small: 320ms;  --d-ui: 400ms;  --d-data: 1100ms;  --d-draw: 900ms;
```

```ts
// motion (v14)
export const springPop  = { type: 'spring', stiffness: 520, damping: 24, mass: 0.9 }; // bouton, tampon, podium
export const springSoft = { type: 'spring', stiffness: 260, damping: 30 };            // réordonnancement, layoutId
export const easeOut = [0.23, 1, 0.32, 1] as const;
export const easeIO  = [0.65, 0, 0.35, 1] as const;
export const stagger = { words: 0.11, bars: 0.14, items: 0.08 };  // max 8 éléments décalés, puis le reste d'un bloc
```

### 5.3 Entrées
- **Rise** (`<Reveal>` restylé) : `opacity 0 → 1` (500 ms `--ease-out`) + `translateY(26px) rotate(var(--r)) → 0` (700 ms `--spring`), seuil d'intersection 0,18, une seule fois. **Pas de flou.**
- **Draw** : les traits manuscrits (gribouillis, cercle, flèches, bord u = 0,5) se tracent par `stroke-dashoffset` en 900 ms `--ease-out`, avec un délai par élément.
- **Mots qui atterrissent** (titre du héros uniquement) : chaque mot part de `translateY(.4em) rotate(6deg) scale(.94)` avec opacité 0, décalage de 110 ms, ressort de 700 ms.

### 5.4 Animations-signatures par page
- **Récit : « tumeur vivante »**. Le solveur tourne de t = 0 à 4 (≈ 9,5 s de temps réel, `dt_sim = 0,42·dt`), **pause de 2,4 s à t = 4**, puis relance. L'écran de la machine affiche `t = 2,3 / 4`, sa barre et sa chaleur suivent t. Le moment orchestré de la page est la **chorégraphie du héros** : patch (200 ms) → mots (120 + 110·i ms) → machine (650 ms) → chapeau (900 ms) → boutons (1 100 ms) → gribouillis (1 300 ms) → note 1 (1 500 ms) → cercle « 25 fois » (1 700 ms) → note 2 (1 700 ms).
- **Arène : « la course »**. Les personnages courent dans leurs couloirs, avec une vitesse ∝ 1/durée mesurée. Chacun porte une **flamme qui grossit avec l'énergie** dépensée. Avant le départ : « Place ton pari ». À l'arrivée : **podium** qui tombe sur ressort, **gerbe de cellules** (12 cellules-visages qui jaillissent et retombent, 900 ms) et le gagnant qui sourit. Ambiance de page : flammes des barres, bouffées ∝ puissance.
- **Labo : « appui de touche »**. Une pression sur 32, 64 ou 128 fait **réapparaître la grille cellule par cellule en ondulation depuis le centre** (délai = distance × 1,1 s, chaque cellule fait un petit dépassement `1 + sin((1−k)·3,2)·(1−k)·0,6`). Le **bord u = 0,5** se trace ensuite (550 → 950 ms). Les **deux machines secouent** et chauffent à leur niveau, les nombres roulent, le **tampon « validé » tombe** (`scale 1.5 → 1`, opacité 0 → 1, 380 ms `--spring`) et le commentaire manuscrit change (fondu + 8 px, 320 ms). Ambiance : cellules qui respirent (`0,95 + 0,05·sin`), ventilateurs à vitesse ∝ chaleur, lecture auto du scrubber après 8 s d'inactivité.
- **Partout** : clignements, personnages qui oscillent (2,9 à 3,9 s, phases décalées), tirets du câble, batterie du téléphone qui se remplit au % réel.

### 5.5 Transitions de page (remplacent le « rideau de balayage »)
**Volet d'aplat ondulé** (`FieldWipe`, remplace `ScanCurtain`) :
1. La page sortante descend de 12 px et s'efface (220 ms).
2. Un aplat de la **couleur d'arrivée** (Récit `--tissue`, Arène `--sun`, Labo `--sky`), **bordé d'une vague en haut**, monte du bas jusqu'en haut (480 ms `--ease-io`). Au centre, le **badge-personnage** de la page (livre, coupe, fiole, en grand, 96 px) fait un petit saut.
3. Le volet sort par le haut, et les entrées de la nouvelle page démarrent à 60 % de sa course.

L'onglet d'arrivée passe en `--sun` et s'incline (−3°) par ressort. `layoutId` reste sur les badges de méthode et sur l'en-tête du run (Arène → Labo).
En mouvement réduit : fondu enchaîné de 150 ms, sans volet.

### 5.6 Chorégraphie de scroll (Récit)
- Scène collante : patch à gauche (7/12), étapes à droite (5/12), étapes de 100 à 120 vh (motion `useScroll`, lenis inchangé).
- Changer d'étape **ne fait pas de fondu sur le patch**. Le solveur reçoit les nouveaux paramètres et la foule de cellules réagit (diffusion, prolifération). Les personnages **entrent dans le cadre** depuis le bord (translateX + ressort). Les notes manuscrites se tracent.
- Un seul **parallaxe** léger au maximum par page (les nuages de vapeur), jamais plusieurs.

### 5.7 Transitions de graphiques
- **Barres** : largeur SVG animée sur **échelle log**, 1 100 ms `--ease-out`, décalage de 140 ms à la première entrée, 0 ms ensuite. La **flamme** se redimensionne en même temps.
- **Nombres** : `AnimatedNumber` **roule dans l'espace log** (`exp(lerp(log a, log b, e))`, easing quartique) en 1 100 ms. Pas de halo à l'arrivée.
- **Interrupteur d'instrument** : tout se transforme ensemble (barres, nombres, flammes, annotations recalculées et repositionnées au bout de leur barre, `left` animé en 1,1 s). Le bouton à visage traverse par ressort (380 ms).
- **Réordonnancement** : `layout` de motion avec `springSoft`.
- **Points (nuage)** : ils partent de la diagonale y = x et glissent vers leur vraie valeur (ressort). L'écart *apparaît* littéralement.
- **Lignes** (break-even, entraînement, oscilloscope) : tracé par `stroke-dashoffset` en 1 600 ms, puis le marqueur ou la note apparaît.

### 5.8 Micro-interactions
- **Bouton ou autocollant** : au survol (pointeur fin seulement), `translate(-2px,-2px)` avec une ombre qui passe à 6 px. **Au clic, il rentre dans son ombre** : `translate(4px,4px) scale(.98)`, ombre 0, 140 ms. La flamme du bouton principal accélère au survol (0,35 s).
- **Onglet** : au survol, `translate(-2,-2) rotate(1.5deg)`. Actif : `--sun`, −3°, `translateY(-2px)`.
- **Touche** : au survol, `translateY(-3px) rotate(-2deg)`, profondeur 11 px. Sélectionnée : `--sun`, enfoncée de 5 px (profondeur 3 px). Au clic : enfoncée de 8 px (profondeur 0).
- **Interrupteur** : piste `--sky` (off) ou `--sun` (on), transition de 300 ms. Bouton papier à deux yeux, qui traverse par ressort. Les deux libellés sont écrits à côté, celui qui est choisi en `--ink`, l'autre en `--ink-soft`.
- **Survol d'une ligne de graphique** : la barre monte de 2 px, les autres passent à 55 % d'opacité, une infobulle bulle papier apparaît (120 ms). Pas de ressort.
- **Focus clavier** : `outline: 3px dashed var(--ink); outline-offset: 4px` sur tous les éléments focusables, visible sur tous les aplats. Jamais `outline: none` sans remplacement.

### 5.9 Mouvement réduit
`prefers-reduced-motion: reduce`, ou le bouton « Animations : réduites » du pied de page (localStorage, avec try/catch) :
- `MotionConfig reducedMotion="always"`, et `animation: none` sur toutes les boucles. Lenis est désactivé.
- Le héros dessine **une image fixe à t = 3**, avec boutons « t − » et « t + ». Les cellules ne clignent ni n'oscillent, les yeux fixent le centre.
- Pas de vapeur, flammes fixes à leur taille. Les nombres s'affichent directement. Le tampon apparaît sans chute. La grille du Labo s'affiche sans ondulation, avec un bord déjà tracé.
- Les entrées deviennent des apparitions immédiates, et les transitions de page un fondu de 150 ms.

### 5.10 Performance
Une seule boucle rAF (`src/lib/ticker.ts`, inchangé). Chaque abonné est en pause hors écran (IntersectionObserver) et quand `document.hidden`. DPR plafonné à 2. Cellules du héros : ≤ 400 ellipses par image en Canvas 2D (pas de WebGL nécessaire). Budget : < 4 ms de JS par image sur le Récit.

---

## 6. Composants (règles de style)

| Composant | Style |
|---|---|
| **TopBar** (remplace `Nav`) | Pleine largeur sur `--tissue`, hauteur 84 px, **pas flottante, pas de pilule, pas de pastille de statut**. Plaque logo + wordmark à gauche, 3 **onglets-autocollants** à droite (papier, 3 px, r = 14, `--shadow-1`, picto 26 px + libellé Atkinson 700 17 px). Elle défile avec la page. En ≤ 900 px : logo sur une ligne, onglets en 3 colonnes égales dessous. Sur l'Arène et le Labo, la **barre de contrôle** devient collante (§7.2, §7.3), pas la nav. |
| **Bouton principal** | Fond `--sun`, 3 px d'encre, r = 16, `--shadow-2`, padding 15 × 22, Atkinson 700 19 px, flamme animée à gauche. **Un seul par vue.** |
| **Action secondaire** | Lien texte Atkinson 700 souligné de 3 px `--tumour`, décalé de 5 px. |
| **Interrupteur** (`Switch`, remplace les segmentés) | Piste 86 × 44, 3 px, `--shadow-1`, bouton à yeux. Sert pour l'instrument (CodeCarbon / Joule Profiler), l'unité (Énergie / CO₂), la masse (consistante / lumpée), la phase PINN (entraînement / évaluation), et l'échelle (absolu / proportion). |
| **Touches** (`Key`) | 118 × 112 (96 en mobile), r = 20, 3 px, `--depth-key`. Grand chiffre en Bricolage 42 px, avec en dessous le **vrai nombre de points** (« 1 089 points »). |
| **ConfigPicker** | Grille 3 × 3 de **mini-touches** (48 × 44, r = 12, profondeur 4 px). Lignes n = 32/64/128, colonnes nt = 100/200/400 (titres en Atkinson 700). Disponible : papier. Choisie : `--sun`, enfoncée. **Indisponible** : contour en tirets `--ink-soft`, pas d'ombre, « — », infobulle « pas mesuré ». En mode couples, raccourci « Les 3 couples ». |
| **Onglets de vue** (Labo : Solution / Erreur à T / Profil) | Mêmes autocollants que la TopBar, en plus petits (r = 12). |
| **Bulle de dialogue / note** | Papier, 3 px, r = 16–18, `--shadow-1`, Shantell, queue en losange à 45°. Les **notes libres** sur un aplat n'ont pas de bulle : texte Shantell 700 + flèche manuscrite. Chaque note **dit quelque chose de vrai et de calculé**. |
| **Puce** (`.chip`) | Papier, 3 px, r = 10, `--shadow-1`, Atkinson ou Shantell. |
| **Étiquette** (`.tag`) | Pilule 2,5 px, Atkinson 700 15 px. Variante optimisée sur fond `--mint`. |
| **Tampon de validité** (remplace `ValidityBadge`) | Bricolage 800 20 px, contour de 3 px de la couleur du texte, r = 12, −5°, fond blanc à 55 %. **Validé** : `--ef-deep`, « erreur 0,8 % · validé ». **Référence** : « c'est la référence ». **Recalé** : `--tumour-deep`, « erreur 7,8 % · recalé », et l'élément concerné reçoit des hachures d'encre à 15 % et est retiré des axes. Toujours accompagné de texte : jamais la couleur seule. |
| **Jauge d'erreur** (`ValidityGauge`) | Une **règle** papier de 0 à 5 % (3 px, r = 8), graduations dessinées, cran « 5 % » marqué en `--tumour-deep`, curseur triangle d'encre. Ce n'est pas un thermomètre : la chaleur est réservée à l'énergie. |
| **Carte d'équivalence** | `--mint`, 3 px, r = 26, `--shadow-3`, −0,6°. Picto à gauche, phrase avec chiffres en Bricolage 26 px. La seule « carte » du Récit. |
| **Infobulle** | Bulle papier, 3 px, `--shadow-1`, Atkinson 15 px. Une ligne « d'où vient ce chiffre » en `--ink-soft`. |
| **Bandeau « données provisoires »** (remplace `MockBanner`) | Tant que `mock === true`, une **note autocollante** `--sun` (3 px, `--shadow-1`, +2°, scotch dessiné) fixée en haut à droite sous la barre, en Shantell 700 : « Chiffres provisoires : en attente des vraies mesures ». On ne peut pas la fermer, mais elle est compacte en mobile (« provisoire »). |
| **Pied de page** | Aplat `--ink`, texte `--paper`, liens `--sun`. Il contient `URCA_white.png`, « Fait à Reims pendant le hackathon URCA 2026, avec CodeCarbon, Joule Profiler et ScimBa. », l'équipe (`content/team.ts`), les liens, la date des données (Atkinson, pas de mono), le bouton « Animations : réduites / complètes », et une **mini-machine** de 48 px dont la chaleur suit le compteur de session (voir ci-dessous). Le lien de retour s'intitule « Revenir à la tumeur ». |
| **Compteur de session** | **Il quitte la nav** : la pastille de statut et le compteur-gadget du héros sont interdits. Le store `meterStore` reste. Il s'affiche dans le pied de page, sur une ligne en phrase : « Tout ce que tu as vu tourner ici aurait coûté 0,41 mWh à notre machine. » La mini-machine s'y réchauffe, et un clic ouvre l'explication (bulle). |
| **Chargement initial** (remplace « Acquisition ») | Aplat `--tissue`. La plaque URCA tombe (ressort), puis une petite foule de cellules **apparaît en ondulation depuis le centre** (même geste que les touches du Labo). Durée réelle du chargement, avec un plancher de 600 ms et un plafond de 1,4 s. En mouvement réduit : affichage statique. |
| **Squelettes** | Axes dessinés en tirets `--ink-soft` à 30 %. Le **personnage de la méthode** en pose « réfléchit » (yeux en haut, bouche o), avec la bulle « je calcule… ». Pas de spinner, pas de ligne de balayage. |

---

## 7. Direction par page

Les numéros § des sections fonctionnelles v1 sont conservés pour la traçabilité. Le contenu fonctionnel de chaque section reste le même que dans la v1, sauf mention contraire.

### 7.1 Le récit (`/`)
Aplats, dans l'ordre : **tissue** (héros + équation) → **sun** (trois méthodes) → **paper** (mesurer, ×25) → **mint** (le contrôle) → **sky** (deux portes) → pied de page **ink**.

**§5.0 Héros : « Une tumeur grandit. L'ordinateur chauffe. »** (voir `docs/concept/shots/1440-hero.png`)
- Grille 5/6. À gauche, le titre `--fs-hero` sur 4 lignes ; « chauffe. » est souligné du **gribouillis orange** avec **trois bouffées** qui en sortent.
- Le chapeau dit : « On fait pousser la même tumeur cérébrale avec trois méthodes de calcul, et on branche un wattmètre sur chacune. Même résultat à l'écran, facture très différente : jusqu'à **25 fois** moins d'énergie. » « 25 fois » est entouré à la main en rouge, et la valeur est calculée (`speedup` naïf/LU à la plus grande config).
- Bouton principal « Voir qui chauffe le plus » (→ `/arene#course`), action secondaire « Comment on mesure ? » (→ §5.3).
- À droite, la **scène** de 620 px de haut : le patch de cellules vivantes (560 px, +1,5°), la **machine** en bas à gauche (230 px) reliée au patch par le **câble**, la note n1 (bulle, +4°) « les cellules rouges se divisent et envahissent leurs voisines » avec une flèche, et la note n2 « ceci est un vrai calcul » (puce) + « Fisher-KPP, tourne dans ton navigateur ».
- **Pas** de surtitre, **pas** d'overlays aux coins, **pas** de compteur « pendant que vous lisez ».
- En 390 px : titre (54 px), puis scène (330 px, patch de 300 px, machine de 118 px, sans câble ni note n2), puis chapeau et boutons.

**§5.1 « Une équation »** (sur tissue, scène collante)
- L'équation KaTeX est posée sur un **autocollant papier** (3 px, r = 18, `--shadow-2`, −1°). Le terme actif est **surligné au marqueur `--sun`** : un rectangle irrégulier derrière le terme, qui se dessine en 400 ms. Les autres termes restent à 100 % d'opacité (pas de mise en sourdine grise).
- Étape a, « Diffusion » (ρ = 0) : les cellules **s'étalent et pâlissent**, les visages se détendent. Note : « elles migrent dans le tissu : D = 0,002 ».
- Étape b, « Prolifération » (D ≈ 0) : la tache rougit sur place, les sourcils se froncent. Note : « elles se multiplient jusqu'à saturer : ρ = 1 ».
- Étape c, « Ensemble » : vrais paramètres. Un **profil 1D** (coupe y = 0,5, trait d'encre de 3 px sur papier, aire sous la courbe en `--cell-half` à 40 %) montre le front qui voyage. Les faits de contrôle arrivent en **puces** quand t = 4 : « max u = 0,87 », « rayon ≈ 0,26 », « bord ≤ 0,004 ».
- Les paramètres communs s'affichent en une phrase Atkinson, pas en ligne mono.

**§5.2 « Trois façons de faire pousser la même tumeur »** (sun, voir la section `.cast` de `docs/concept/index.html`)
- Intro en grille 7/5. Ensuite, en scène collante, le patch à gauche reçoit la **couche de discrétisation** (grille n × n tracée à l'encre, puis triangles, puis ~300 points de collocation `--pinn`). À droite, le **personnage** de l'étape entre avec sa bulle, son nom en h3, une phrase, et ses 2 étiquettes de variantes (base papier, optimisée `--mint`).
- En fin de section, les trois personnages **en rang** (grille 1.25/1/1, hauteurs inégales, ombre au sol). Ce n'est pas 3 cartes : des personnages posés sur l'aplat.

**§5.3 « Mesurer l'invisible »** (paper)
- La **machine en grand** (280 px) est branchée à un **wattmètre dessiné** : l'oscilloscope.
- Courbe Joule en trait d'encre de 3 px. Échantillons CodeCarbon en **disques `--sun` à contour d'encre**, reliés en escalier. Ligne de repos en tirets `--ink-soft` avec la note manuscrite « repos (soustrait) ». L'aire au-dessus du repos est en `--heat-soft` : c'est l'énergie du calcul.
- La courbe se trace au scroll, et l'écran de la machine compte. Les 5 répétitions sont 5 traits fins à 20 %, la médiane en plein.
- Les trois étapes de texte sont inchangées. La légende des marques pleine et creuse est dessinée.

**§5.4 « Le même résultat, 25 fois moins cher »** (paper)
- **Deux machines côte à côte** : « Naïf » et « LU », config (128, 400). Elles calculent au rythme ∝ `duration_s.median` (le naïf dure 8 s). L'écran de chacune montre sa progression, et la chaleur monte avec l'énergie cumulée.
- La LU finit en ~0,3 s et **sourit**. Le naïf continue, chauffe, fume et transpire.
- À la fin : « Le naïf consomme **×25** », où ×25 est dans une étiquette `--tumour` à texte blanc, 3 px, r = 12. Sous chaque machine, le **tampon** « erreur 0,1 % · validé » : le « même résultat » est prouvé par le tampon.
- Bouton « Relancer » (un dé dessiné). Lien « Voir toutes les courses ».

**§5.5 « Un calcul faux ne compte pas »** (mint)
- Une rangée de **vignettes-patchs** (t = T, cellules carrées, 3 px, r = 16) défile vers un **portillon** : un poteau d'encre avec la pancarte « 5 % ».
- Au passage, chacune reçoit son **tampon** qui tombe : « validé » en vert, ou « recalé · 7,8 % » en rouge. Une recalée se hachure et **tombe** (rotation + chute, ressort) dans une rangée « Recalés » en dessous.
- La copie ne change pas. S'il n'y a aucun recalé : « Toutes les configurations passent le contrôle (max : 2,1 %). »

**§5.6 « Deux portes »** (sky)
- Deux **grandes portes-autocollants** (r = 26, 3 px, `--shadow-3`, inclinées de −1° et +1°).
- Porte Arène : aplat `--sun`, mini-graphique de barres à flammes qui vacillent.
- Porte Labo : aplat papier, mini-patch qui boucle sur t.
- Au survol, la porte se soulève de 2 px, son aperçu accélère ×2, et le personnage qui dépasse du bord fait coucou (rotation de 8°).

### 7.2 L'arène (`/arene`)
Aplat de base **paper**. **#course** est sur **sun** (le moment orchestré), **#instruments** sur **sky**. Bords ondulés aux changements.

**En-tête** : h1 Bricolage « Qui a le plus chauffé ? » + chapeau (config courante, médiane de 5 essais, « plus la flamme est grosse, plus la facture l'est »).

**Barre de contrôle** (collante en haut au scroll) : bande papier pleine largeur, bordure basse d'encre de 3 px, ombre `0 4px 0` en encre.
- Contenu : **ConfigPicker** en mini-touches · **interrupteur d'instrument** (CodeCarbon / Joule Profiler) · **interrupteur d'unité** (Énergie / CO₂) · option « Toutes » (une touche).
- Changement fonctionnel : la v1 proposait « Les deux » comme troisième état. Il est retiré de l'interrupteur, et les deux instruments sont comparés dans **#instruments**.
- En 390 px, la barre devient un bouton « Réglages » (autocollant) qui ouvre une feuille du bas (papier, bord supérieur ondulé, 3 px).

**§6.1 `#tableau` : « Qui consomme quoi »** (voir `docs/concept/shots/1440-compare.png`)
- Remplace les haltères v1 par des **barres horizontales sur échelle log**, groupées par méthode.
- Colonne gauche (270 px) : `MethodBadge` 58 px + nom (Bricolage 22 px) + sous-titre. Une barre par variante ou phase. Barre de base pleine, barre optimisée en **hachures**. 3 px d'encre, r = 12, `--shadow-1`. Le libellé est **dans** la barre (blanc pour DF, encre pour EF, et hors barre pour PINN ou pour une barre courte). Une **flamme** au bout de chaque barre, une **valeur** à droite (Bricolage 30 px + unité).
- Décades en **pointillés** `--ink` à 16 %, étiquetées une seule fois en haut. Légende : « chaque graduation multiplie par 10 ». Séparateurs de groupes en tirets de 3 px à 18 %.
- **Une annotation manuscrite par enseignement**, en `--tumour-deep` avec flèche, placée au bout de sa barre et calculée : « ÷ 24 avec la LU ! », « 11 300 fois moins une fois entraîné ».
- L'étendue min–max des 5 répétitions est un **petit trait d'encre en I** dessiné sur la barre (pas une bande floue).
- **Recalés** : rangée « Recalés du comparatif » sous le graphique, avec des tampons rouges. Ils ne sont jamais sur l'axe.
- **Mode « Toutes »** : petits multiples (3 × 3 ou 1 × 3) des mêmes barres, sans flamme pour ne pas surcharger, avec l'axe partagé.
- Survol : infobulle-bulle. Clic : vers le Labo. Le bouton « Voir le tableau » ouvre une table HTML (Atkinson, lignes séparées en tirets, en-têtes en 700, sans capitales).

**§6.2 `#course` : « Les courses »** (sun)
- Trois courses en onglets-autocollants : DF naïf contre LU · EF consistante contre lumpée · PINN petit contre grand (entraînement).
- **Couloirs** : pistes papier (3 px, r = 16) dont la ligne médiane est en tirets d'encre et la ligne d'arrivée en damier encre et papier. Dans chaque couloir, le **personnage de la méthode** (version base, puis version optimisée avec étiquette mint) **court** : les pieds alternent (rotation ±10°, 180 ms) et le corps rebondit. Il porte une **flamme dans le dos** dont la taille suit l'énergie cumulée. Les bouffées sont ∝ puissance.
- La vitesse est ∝ 1/`duration_s.median`, compressée pour que le plus lent prenne 8 s. La note manuscrite donne l'échelle : « 1 s ici = 0,53 s en vrai ».
- **« Place ton pari »** avant le départ : deux autocollants à choisir (« le plus sobre ? »), puis le bouton principal « Lancer ». À l'arrivée, le pari est commenté à la main (« bien vu ! » ou « raté, le naïf a tout brûlé »).
- **Arrivée** : podium (2 marches, encre et papier) qui tombe par ressort, gerbe de cellules, ratio « ×25,3 moins d'énergie » (Bricolage `--fs-num-xl`). Les tampons sous chaque couloir. En mode « Toutes », trois ratios en puces avec une sparkline d'encre.
- **Course annulée** : les personnages restent assis, l'un a le tampon « recalé », avec la note « Course annulée : <variante> ne passe pas le contrôle (7,8 %) ».

**§6.3 `#ia` : « Entraîner ou résoudre ? »** (paper)
- Graphique log-log de l'énergie cumulée en fonction de k (nombre de tumeurs simulées). Lignes de 4 px dans les couleurs de méthode, bouts ronds. La ligne PINN a un **plateau** (l'entraînement) puis une pente.
- Le **point de bascule** est un autocollant-étoile `--sun` (3 px) avec la note manuscrite « Au-delà de 12 400 évaluations, le PINN entraîné coûte moins que la LU (128, 400) », ou « Le PINN ne rattrape jamais le solveur ».
- Curseur vertical : trait d'encre en tirets plus une bulle de lecture. Les préréglages sont trois **touches** : « 1 patient », « 1 hôpital/an », « 1 pays/an ».
- Encart à côté : la **carte d'équivalence** (téléphone : % d'une charge pour l'entraînement contre l'évaluation), la même que dans la maquette.
- La note d'honnêteté reste, en Atkinson `--ink-soft`. S'il n'y a pas de PINN : le personnage PINN « je suis encore en train d'apprendre » et des axes en tirets.

**§6.4 `#instruments` : « CodeCarbon contre Joule Profiler »** (sky)
- Deux **personnages-instruments** de 64 px (deux variantes de la machine) : CodeCarbon (corps plein `--sun`) et Joule (corps papier creux). Ils ne sont **pas** des couleurs de méthode : ils sont distingués par la forme.
- Nuage log-log : un point par run, dessiné comme un **mini-badge de méthode** de 20 px. La diagonale y = x est un trait d'encre en tirets tracé à la main. Les bandes ±10 % et ±25 % sont des aplats papier à 50 % puis 25 % (pas de halo). Annotation : « au-dessus : CodeCarbon compte plus que RAPL ».
- Bande des ratios : strip plot de badges, médiane en grand chiffre (« CodeCarbon = 1,09 × Joule »).
- La trace de puissance réutilise l'oscilloscope du §5.3.
- Brosse de zoom : rectangle en tirets d'encre, sans remplissage flou.

**§6.5 `#composants` : « Où part l'énergie »** (paper)
- Barres empilées à 100 %, 3 px d'encre, r = 12. Segments : CPU `--heat` plein, RAM `--sun` à hachures, GPU `--heat-soft` à pois. La forme différencie aussi, pas seulement la couleur.
- Libellés dans les segments en encre. L'interrupteur « absolu / proportion » transforme les barres.
- Si les composants manquent : « décomposition non fournie par l'instrument ».

**§6.6 `#taille` : « Le prix de la finesse »** (paper)
- Log-log, une ligne par méthode solveur, les points étant des badges. La pente est **écrite à la main** en bout de ligne (« pente 1,04 »).
- Copie : « Doubler la grille et les pas de temps multiplie l'énergie par ~8. » Pas d'erreur sur ce graphique.

### 7.3 Le labo (`/labo`)
Aplat de base **sky** (voir `docs/concept/shots/1440-play-128.png`). Les rangées « Mesures » et « Entraînement » sont sur **paper**, « Protocole » sur **mint**.

**En-tête** : h1 « Et si on affine la grille ? » + sous-titre « Plus de points, c'est une tumeur plus nette. C'est aussi beaucoup plus de travail. Appuie sur une touche et regarde les machines. »

**§7.1 Réglages** (colonne gauche, 5/12 ; feuille du bas en mobile)
- **Méthode** : 3 tuiles-personnages (badge de 58 px + nom, autocollants papier, la choisie en `--sun` à −2°). Le badge de la méthode choisie fait son animation propre (grille qui balaie, maillage qui pulse, nœuds qui s'allument).
- **Grille** : les **touches 32 / 64 / 128** avec le nombre de points (signature de la page). Pour nt, trois mini-touches 100 / 200 / 400 ; en mode couples, nt suit n.
- **Variante, masse, phase** : un **interrupteur** chacun. Pour le PINN, les touches de grille sont grisées, avec la note « le PINN ne dépend pas de la grille ».
- « Comparer avec… » : autocollant qui ouvre le choix du run B.
- « Si on le relançait » : trois mini-touches ×1, ×1 000, ×1 000 000.
- Le **commentaire manuscrit réactif** (Shantell 22 px, `aria-live="polite"`) réagit à chaque changement et dit quelque chose de calculé. Exemple : « Quatre fois plus de points. Le naïf transpire déjà, la LU sifflote. »

**§7.2 Visionneuse** (centre)
- **Patch** carré (≤ 560 px, 4 px, r = 28, `--shadow-3`, fond `--cell-bg`). Le champ réel est dessiné en cellules (§4.2) avec le **bord u = 0,5 à l'encre**.
- Légende **en dessous**, en Atkinson : « Grille 128 × 128. Le trait noir, c'est le bord de la tumeur (u = 0,5) à t = 4. » Les valeurs live (t, max u, rayon) sont en **puces** sous le patch, **pas dans les coins**.
- **Scrubber** : piste papier de 20 px de haut (3 px, r = 10), dont le **fond est le kymographe** (rampe des cellules). Le curseur est un **bouton rond à yeux**, le même que celui de l'interrupteur. À gauche, un bouton lecture carré `--sun` (3 px, r = 12) avec un picto triangle. Raccourcis inchangés.
- **Onglets de vue** : autocollants Solution / Erreur à T / Profil. La carte d'erreur utilise la rampe froide, avec une légende dessinée.
- **Comparaison A | B** : un volet vertical, poignée d'encre de 6 px avec un bouton rond papier et deux chevrons. Une puce « A » et une puce « B » en haut de chaque moitié.
- Pendant le chargement, les cellules apparaissent frame par frame en ondulation, et le scrubber se remplit.

**§7.3 Fiche du run** (droite)
- Autocollant papier (3 px, r = 22, `--shadow-3`) qui porte :
  1. l'en-tête (badge + « Différences finies · LU » + « n 128 · nt 400 », avec le `layoutId` venant de l'Arène) ;
  2. le **tampon** et la **jauge-règle** ;
  3. la **machine du run** (190 px) dont la chaleur suit l'énergie, avec un grand chiffre en Bricolage (« 1 310 mWh »), l'autre instrument en dessous (Atkinson), et le kWh scientifique dans l'infobulle ;
  4. durée, puissance moyenne, boucle, répétitions, en phrases courtes ;
  5. CO₂ : « 0,19 mg CO₂ (France, 56 g/kWh) » ;
  6. les **équivalents**, en **carte d'équivalence** mint dont le picto et la phrase changent toutes les 4 s (glissement vertical de 320 ms, pause au survol), multiplicateur appliqué.
- **Recalé** : la fiche est hachurée, le tampon est rouge, l'énergie est barrée d'un trait d'encre, avec la note « exclu du comparatif ».
- En mode comparaison : **deux machines jumelles** côte à côte (comme dans la maquette) plus « Le naïf consomme **×55** ». À chaque changement de grille, les machines secouent et le tampon tombe.

**§7.4 Rangée « Mesures »** (paper)
- Répétitions : 5 pastilles par instrument (pleines pour CodeCarbon, creuses pour Joule), médiane en trait d'encre de 3 px, et une note « l'écart entre essais : ±4 % ».
- Composants (§6.5, petit format) et oscilloscope compact.

**§7.5 Rangée « Entraînement »** (PINN seulement)
- Courbe de perte : trait `--pinn` de 4 px, y log. L'énergie cumulée est une aire `--heat-soft` sur l'axe de droite.
- Le personnage PINN suit le curseur d'itération sur la courbe, avec la toque qui penche, et une bulle « déjà 0,6 Wh dépensés ».
- Pas de snapshots par itération (on n'invente pas).

**§7.6 « Protocole »** (mint)
- Accordéon de 5 **fiches** : autocollants papier empilés, légèrement décalés (±1°), avec en-tête Bricolage 22 px et chevron dessiné. Ouverture en `grid-template-rows: 0fr → 1fr`, 320 ms `--ease-io`.
- Le contenu ne change pas : le problème, la référence, le contrôle, la mesure, du kWh au CO₂.
- Lien « Télécharger les données ». La version des outils et la machine s'affichent en Atkinson tabulaire, pas en mono.

---

## 8. États (restylés, comportements inchangés)

| Situation | Rendu v2 |
|---|---|
| Premier chargement | Chargement initial sur tissue (§6). |
| Données en chargement | Axes en tirets, personnage « je calcule… », sans spinner. |
| Méthode sans runs | Le personnage de la méthode, assis, bouche plate, bulle : « Les mesures des éléments finis ne sont pas encore arrivées. » |
| Instrument absent | Marque creuse absente, avec une puce « Joule : non mesuré ». |
| Course annulée | Personnages assis + tampon « recalé » (§6.2). |
| Données invalides (zod) | Écran sur tissue : la **machine en surchauffe** (h = 1, vapeur) + h2 « Le fichier de données ne respecte pas le contrat. » Les chemins zod sont listés en Atkinson sur un autocollant papier, avec un lien vers `integration/README.md`. |
| Réseau / 404 | La même machine, éteinte (écran vide, yeux fermés) : « Données introuvables à /data/… » + bouton principal « Réessayer ». |
| Route inconnue | Une cellule-visage perdue sur l'aplat sky : « Cette page n'existe pas. » + « Revenir à la tumeur ». |

---

## 9. Accessibilité
- Contrastes du §3.2 : tout texte est en `--ink` ou `--ink-soft` sur les aplats, `-deep` pour un texte coloré.
- Focus : 3 px en tirets d'encre, décalé de 4 px. Cibles ≥ 44 px (les touches font ≥ 96 px).
- Graphiques : `role="img"` + `aria-label` généré, et bouton « Voir le tableau ». Les annotations manuscrites sont **dupliquées dans l'aria-label** (le texte Shantell est en `aria-hidden` si redondant).
- Les personnages et les cellules décoratives sont en `aria-hidden`. Le patch du héros a un label : « Simulation en direct : la tumeur grandit, t = 2,3 sur 4. »
- Statuts : tampon avec texte, hachures pour les recalés, motifs (hachures, pois) pour les composants. **Jamais la couleur seule.**
- `lang="fr"`. Mouvement réduit au §5.9. Aucun scroll horizontal de page (sauf les petits multiples en carrousel interne).

## 10. INTERDIT (à vérifier en revue)

**Hérité de la v1 rejetée**
1. Thème sombre, fond bleu nuit ou noir, texte gris terne. Le seul aplat sombre est le pied de page.
2. Titre en serif éditoriale. **Un mot en italique de couleur d'accent** dans un titre.
3. Monospace, quelle qu'en soit la forme (overlays, axes, badges, tableaux, chemins zod).
4. Capitales décoratives, interlettrage positif, surtitres (« eyebrows »), numéros de section en surtitre (« 02 · … »).
5. Micro-annotations dans les coins des figures (style DICOM ou HUD), réticules, lignes de balayage.
6. Nav en pilule flottante, pastille de statut, toggles segmentés en pilule, ruban de texte vertical.
7. Orbes, halos, `radial-gradient` décoratifs, `box-shadow` flou ou lumineux, `filter: blur`, `backdrop-filter`, glassmorphism.
8. Cartes à filet de 1 px, grilles de filets fins, `<hr>` entre sections.
9. Compteurs-gadgets (« Pendant que vous lisez… »), stat-cards décoratives (« 3 algos · 9 configs »).

**Issu des recherches anti-slop**
10. Dégradé violet ou indigo, ou tout dégradé de fond. Texte en dégradé. Bordure arc-en-ciel animée.
11. Inter, Roboto, Poppins, Space Grotesk, ou la police système par défaut. Une seule police pour titres et corps.
12. Héros centré empilé, suivi de 3 cartes égales. Grilles de cartes identiques. Mises en page bento.
13. Icônes de bibliothèque (lucide, heroicons…), émojis comme icônes ou décor, styles d'icônes mélangés.
14. Fondu vers le haut sur chaque élément au scroll. Plusieurs parallaxes. Easing `linear` ou `ease` sur l'UI. Animations de plus de 400 ms sur des actions répétées. Boucles sans état.
15. Animer `width`, `height`, `top` ou `left` en CSS pour l'UI (sauf l'accordéon et le placement des annotations de graphique).
16. Styles par défaut d'une bibliothèque de graphiques (couleurs, infobulles, légendes de Recharts, Chart.js…). Spinners génériques.
17. Copie vague (« découvrez », « libérez », « innovant »), chiffres ronds inventés, lorem, placeholders.
18. Un seul rayon pour tout. La même ombre partout : l'ombre suit la taille de l'objet.

**Garde-fous du style choisi**
19. Plus de 3 aplats par page, ou un aplat qui porte une donnée.
20. `--heat` utilisé pour autre chose que l'énergie. `--tumour` pour autre chose que la tumeur et les annotations.
21. Shantell pour du texte courant, des contrôles ou des nombres d'axe.
22. Texte blanc sur `--ef` ou `--sun`. Petit texte sur `--pinn`.
23. Inclinaison sur des contrôles ou des données. Plus de 6 éléments inclinés dans une vue.
24. Une annotation qui ne dit rien de vrai, ou un nombre écrit en dur dans une annotation.

Contrôle automatique à lancer avant chaque revue, qui doit revenir vide (hors `docs/`, KaTeX et `node_modules`) :
```sh
grep -rnE "fraunces|instrument-sans|jetbrains|monospace|text-transform:\s*uppercase|letter-spacing:\s*0?\.[0-9]+em|backdrop-filter|blur\(|radial-gradient|0 0 [0-9]+px|prefers-color-scheme:\s*dark|lucide|heroicons" src/
```

---

## 11. Stack (deltas par rapport à la v1)
- **Ajouter** : `@fontsource-variable/bricolage-grotesque@5.3.0`, `@fontsource-variable/atkinson-hyperlegible-next@5.3.0`, `@fontsource-variable/shantell-sans@5.3.0`.
- **Retirer** : `@fontsource-variable/fraunces`, `@fontsource-variable/instrument-sans`, `@fontsource-variable/jetbrains-mono`.
- Pas d'autre changement : React 19.3.1, react-router 8.5.3, motion 14.14.0, d3 en modules, lenis 1.3.28, katex 0.19.1, zod 4.6.7. Toujours pas de Tailwind, de bibliothèque de graphiques ni d'icônes.
- `src/styles/tokens.css` et `global.css` sont à réécrire (§3). `src/lib/heat.ts` contient les rampes `colU(u)`, `machineHeat(h)` et `errorRamp`. `src/lib/algos.ts` : couleurs `--df/--ef/--pinn`.
- Nouveaux composants SVG : `WaveEdge`, `Machine`, `MethodBadge`, `MethodCharacter`, `Flame`, `Puffs`, `Switch`, `Key`, `Stamp`, `HandNote` (texte + flèche), `Sticker`, `FieldWipe`, `CellPatch` (cellules du héros + champ en cellules).
- Composants retirés ou renommés : `Nav` → `TopBar`, `ScanCurtain` → `FieldWipe`, `EmbersLayer` → `PuffsLayer`, `MockBanner` → `ProvisionalNote`, `ValidityBadge` → `Stamp`, `AlgoGlyph` → `MethodBadge`, `LoadingSweep` → `ThinkingSkeleton`. Les API de données ne changent pas.

## 12. Critères d'acceptation (captures Playwright en 1440 et 390)
1. Au premier écran du Récit, la foule de cellules grandit sans interaction, les cellules rouges froncent les sourcils, les yeux suivent le pointeur, et l'écran de la machine affiche t, qui avance pendant que la machine se réchauffe.
2. Le titre atterrit mot par mot, puis le gribouillis et le cercle « 25 fois » se tracent. La valeur 25 est calculée.
3. Dans l'Arène, l'interrupteur d'instrument transforme barres, nombres, flammes et annotations sans saut. Les lignes se réordonnent par ressort.
4. Un run recalé n'apparaît sur aucun axe d'énergie, et porte un tampon rouge dans « Recalés ».
5. Les manifests 9 combinaisons et 3 couples ne cassent aucune vue (les mini-touches indisponibles sont en tirets).
6. Dans le Labo, 32, 64 et 128 relancent l'ondulation de la grille et le tracé du bord (en marches à 32, lisse à 128), et les machines secouent et chauffent. Le scrubber, l'erreur à T et la comparaison A | B fonctionnent. L'URL reflète l'état.
7. En mouvement réduit, aucune boucle, une image fixe à t = 3, et tout reste lisible.
8. La commande grep du §10 revient vide. Aucun texte ne fait moins de 14 px. Tous les contrastes du §3.2 sont respectés.
9. Lighthouse perf ≥ 85 desktop sur le Récit. JS initial < 250 kB gz. Les polices sont en woff2 latin subset avec `font-display: swap`.
10. À 390 px : pas de scroll horizontal, onglets en 3 colonnes, scène du héros de 330 px, contrôles en feuille du bas.
