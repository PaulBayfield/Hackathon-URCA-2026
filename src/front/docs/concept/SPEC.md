# Concept A: « Ça chauffe, docteur »

An illustrated explorable explanation on bright colour fields. The tumour is a crowd of small cells with faces, driven by a real Fisher-KPP solver running in the browser. The computer is a small boxy machine character that warms up, sweats and puffs steam as the calculation runs. Each method is a character with its own shape and colour. All numbers come with a drawn annotation that says what to notice.

Mockup: `index.html` (vanilla HTML/CSS/JS, Google Fonts only). Shots: `shots/`.

## 1. Palette (named roles, light only)

| Role | Hex | Use |
|---|---|---|
| paper | `#FFF9F2` | comparison section, chips, buttons' inner faces, character faces |
| ink | `#241A33` | all text, all outlines (3–4px), hard shadows |
| ink-soft | `#4A3F5C` | secondary text only (≥ 7:1 on paper) |
| tissue | `#FFD3DB` | Récit hero field (brain-tissue pink) + top bar |
| tissue-deep | `#FFB8C5` | small pictogram fills |
| healthy cell | `#FFE7A0` → `#FF9C5B` | colormap u = 0 → 0.5 |
| tumour cell | `#F03E4C` (deep `#B81D3A`) | colormap u = 0.5 → 1, drawn annotations |
| sun | `#FFD23F` | "cast" field, primary button, active tab/key, ON switch |
| heat | `#FF7A1A` | energy only: flames, heat squiggle, progress on machine screens |
| sky | `#BFE2FF` (deep `#7CC2FF`) | Labo field, cool machine |
| mint | `#D4F5E4` / `#8FE3BF` | "optimised" tags, equivalence card, warm-but-OK machine |
| DF (différences finies) | `#2D5BFF` | method identity everywhere |
| EF (éléments finis) | `#12A36A` | method identity everywhere |
| PINN | `#C042E8` | method identity everywhere |

Rules: no gradients except the cell colormap and the machine's heat interpolation (blue → mint → sun → `#FF6B3D`). No glows, no blur. Each section is one flat colour field. Fields change at a wavy SVG edge, the single recurring divider motif. Light paper grain (feTurbulence, ~5%) on the coloured fields only.

## 2. Type

- Display: **Bricolage Grotesque** 800, `wdth` 80–92, `opsz` 72–96. Hero 106px, line-height .92, tracking −0.018em. H2 72px. Numbers use the same face at `wdth` 80 with tabular figures.
- Text: **Atkinson Hyperlegible Next** 400/700, 18–21px, line-height 1.5.
- Hand annotations only: **Shantell Sans** 500/700, 16–22px. Used for speech bubbles, notes on figures and chart call-outs. Never for body text or controls.
- No uppercase, no letter-spaced labels, no monospace. French sentence case. Emphasis comes from a drawn element (orange squiggle under "chauffe.", red hand-drawn circle around "25 fois"), never from an italic accent word.

## 3. Shapes and surfaces

- Outline: 3px ink on interactive items and stickers, 4px on big objects (tissue patch, characters, machine).
- Elevation: hard offset shadow `4px 4px 0 ink` (8px on the hero patch). Pressed state moves the item into its shadow (`translate(4px,4px)`, shadow 0) in 140ms.
- Radii by role: buttons and tabs 14–16px, keys 20px, tissue patch irregular 56/64/52/70px, pills 999px, bars 12px.
- Hand-placed tilt only on a few chosen items: active tab −3°, tissue patch +1.5°, notes ±3–4°, equivalence card −0.6°, "validé" stamp −5°. Controls and data stay straight.
- Almost no cards. Content sits on the colour field. The one boxed item is the equivalence card, which is a real comparison.

## 4. Illustration language

- Flat vector, ink outlines, one white gloss stroke on round things, two-dot eyes with a white catch-light. Inspired by Kurzgesagt's flat style, set on light colour fields.
- **Cells**: wobbly ellipses in a hex packing. Their colour and size follow the live density u. Cells with u > 0.55 get frowning brows and wobble faster. Every cell blinks on its own phase, and their pupils follow the pointer.
- **Machine** (the computer): a rounded box with a screen (t and a progress bar), a face, a side fan, a thermometer and feet. State maps to heat h ∈ [0,1]. Body colour runs blue → mint → sun → orange. The mouth goes from smile to flat to wavy, then blush appears. Above 0.55 the fan speeds up and steam puffs rise. Above 0.8 it sweats.
- **Method characters**: DF is a blue grid tile whose grid lines light up in turn as it computes. EF is a green triangle mesh. PINN is a violet neuron blob with a mortarboard, and its nodes pulse as it learns. Each one has a shrunken badge version for chart rows.
- **Pictograms**: a flame (energy, size = log energy), a phone (charge equivalence), and tab icons drawn in the same 2.6px stroke style.

## 5. Motion

Principles: things move because the system is alive. Ambient loops are desynchronised (`animation-delay` per item) and none of them is decoration-only.
- Easing: enter `cubic-bezier(.23,1,.32,1)`, on-screen moves `(.65,0,.35,1)`, springs `(.34,1.45,.64,1)`, used only where physics applies (switch knob, landing words, stamp). Durations: press 120–160ms, small UI 300–400ms, bars and numbers 1.1s.
- Only transform and opacity are animated, plus SVG attributes for the data. Nothing scales up from 0 (start from 0.94 or above).
- `prefers-reduced-motion`: all loops stop, a static frame at t = 3 is drawn, and text appears without movement.

Signature animations:
1. **Living tumour** (hero): the README's Fisher-KPP (D = 0.002, ρ = 1, σ = 0.08, A = 0.5) is integrated on a 64² grid in real time from t = 0 to 4. It pauses for 2.4s at t = 4, then restarts. The machine's screen and thermometer follow simulation time.
2. **Headline drop**: the headline words land one by one with a slight rotation (110ms stagger, spring). Then the orange squiggle draws under "chauffe." and the red circle draws around "25 fois" (stroke-dashoffset).
3. **Flames on bars**: chart bars grow on a log scale with a 140ms stagger. Numbers roll in log space. A flicking flame at the end of each bar is scaled by log energy. Toggling CodeCarbon / Joule Profiler morphs every bar, number and annotation, and the switch knob, which has a face, springs across.
4. **Grid keys** (Labo): pressing 32/64/128 makes the tissue grid pop back cell by cell in a ripple from the centre. The u = 0.5 border is drawn in ink, with visible steps at 32 and a smooth curve at 128. Both machines shake and heat to their own level, the numbers roll, the "validé" stamp thumps down and the handwritten comment changes.
5. Ambient: blinking eyes everywhere, bobbing characters, spinning fans, flowing dashes along the power cable, phone battery filling to 6% in a loop.

## 6. Components

- **Top bar**: on the tissue field. The real URCA logo sits on a tilted white plate. The three page tabs are sticker buttons with icons, and the active one is sun-yellow and tilted. No status pill.
- **Primary button**: sun fill, 3px ink, hard shadow, with a flame icon. Hover lifts it 2px. Press pushes it into the shadow. One primary per view. The secondary action is a text link with a thick red underline.
- **Toggle**: a physical slide switch (track + knob with eyes). Both option names are written next to it, and the chosen one is in ink.
- **Keys**: chunky keyboard keys with an 8px ink "depth" shadow. The selected key is sun-yellow and pressed down. Each key also shows the real point count.
- **Charts**: horizontal bars on a log scale, labelled directly on the bar. Optimised variants use diagonal stripes of the same method colour. Values sit on the right in display type. Faint dotted decade lines are labelled once, with the note "chaque graduation multiplie par 10". One handwritten call-out per insight, with a drawn arrow, placed by JS at the end of the bar. Bars never use a library's default colours.
- **Speech bubbles / notes**: paper fill, 3px ink, hard shadow, Shantell Sans. Each one says something true.
- **Stamp**: a validity gate shown as a rubber stamp in EF green ("erreur 0,8 % · validé"), not a traffic light.

## 7. Mapping to the 3 pages

- **Récit (/)**: tissue-pink hero with the live tumour and the machine. Then a sun field "Trois façons…" with the cast. Then the paper comparison "Qui a le plus chauffé ?", then the equivalence card. The scrolly steps change the sticky tissue patch (growth, then the machine heating, then the cast arriving). The page's one orchestrated moment is the hero choreography.
- **Arène (/arene)**: paper field with lanes in the method colours. The three characters race (speed follows runtime) and carry a flame that grows with energy. Before the start comes "Place ton pari" (pick the most frugal method). At the finish, a podium thumps down on springs and a burst of cells pops. Error gate = the green stamp. The race is the page's one orchestrated moment.
- **Labo (/labo)**: sky field. Grid keys, a method switch and a lumped-mass switch (the same switch component), then the tissue grid with its ink frontier, the twin machines and the chart above. The handwritten comment reacts to every change. The key press is the signature moment here.
- On every page: the top bar on the tissue field, wavy edges between fields, and the footer on an ink field with a sun-coloured link.
