/**
 * Presets de mouvement v2 (docs/DESIGN.md §5.2). Miroir JS des variables CSS
 * --ease-* / --d-* de tokens.css. Ne pas inventer de courbes locales.
 *
 *  - easeOut   : entrées
 *  - easeIO    : déplacements à l'écran, données
 *  - springPop : physique seulement (bouton, tampon, podium, mots qui atterrissent)
 *  - springSoft: réordonnancement, layoutId
 *
 * Rien ne part de l'échelle 0 (≥ 0,94). Pas de flou. Pas de `linear` sur l'UI.
 */
import type { Transition, Variants } from 'motion/react';

/* ---- Tokens v2 ---------------------------------------------------------- */

export const easeOut = [0.23, 1, 0.32, 1] as const;
export const easeIO = [0.65, 0, 0.35, 1] as const;
/** Rebond CSS (cubic-bezier) : bouton, mots, tampon. */
export const springCurve = [0.34, 1.45, 0.64, 1] as const;

export const springPop = { type: 'spring', stiffness: 520, damping: 24, mass: 0.9 } satisfies Transition;
export const springSoft = { type: 'spring', stiffness: 260, damping: 30 } satisfies Transition;

/** Durées en secondes (motion). */
export const d = {
  press: 0.14,
  small: 0.32,
  ui: 0.4,
  data: 1.1,
  draw: 0.9,
} as const;

/** Décalages (s). Au plus 8 éléments décalés, puis le reste d'un bloc. */
export const stagger = {
  words: 0.11,
  bars: 0.14,
  items: 0.08,
  maxItems: 8,
  /** @deprecated v1 — utiliser `items` */
  list: 0.08,
  /** @deprecated v1 — utiliser `items` */
  card: 0.08,
} as const;

/** Délai de décalage plafonné à `stagger.maxItems` éléments. */
export function staggerDelay(index: number, step: number = stagger.items): number {
  return Math.min(index, stagger.maxItems) * step;
}

/* ---- Entrées ------------------------------------------------------------ */

/** « Rise » (§5.3) : opacité 500 ms easeOut + translateY 26 px → 0 en ressort 700 ms. Pas de flou. */
export const riseVariants: Variants = {
  hidden: { opacity: 0, y: 26 },
  visible: (delay: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: {
      opacity: { duration: 0.5, ease: easeOut, delay },
      y: { duration: 0.7, ease: springCurve, delay },
    },
  }),
};
export const riseVariantsReduced: Variants = {
  hidden: { opacity: 1 },
  visible: { opacity: 1 },
};

/** Mot qui atterrit (titre du héros seulement) : translateY(.4em) rotate(6°) scale(.94) → repos. */
export const wordVariants: Variants = {
  hidden: { opacity: 0, y: '0.4em', rotate: 6, scale: 0.94 },
  visible: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    rotate: 0,
    scale: 1,
    transition: {
      opacity: { duration: 0.35, ease: easeOut, delay: 0.12 + i * stagger.words },
      default: { duration: 0.7, ease: springCurve, delay: 0.12 + i * stagger.words },
    },
  }),
};

/** Tampon qui tombe (§5.4) : scale 1.5 → 1, opacité 0 → 1, 380 ms en rebond. */
export const stampDrop: Variants = {
  hidden: { opacity: 0, scale: 1.5 },
  visible: { opacity: 1, scale: 1, transition: { duration: 0.38, ease: springCurve } },
};

/** Commentaire qui change : fondu + 8 px, 320 ms. */
export const sayVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: d.small, ease: easeOut } },
};

/* ---- Compatibilité v1 (pages pas encore migrées) ------------------------ */

/** @deprecated v1 — utiliser `easeOut` / `easeIO`. */
export const ease = {
  out: easeOut,
  inOut: easeIO,
  /** @deprecated plus de balayage linéaire : alias de easeIO */
  scan: easeIO,
};

/** @deprecated v1 — utiliser `d`. */
export const dur = {
  micro: d.press,
  short: d.small,
  med: d.ui,
  long: d.draw,
  epic: d.data,
} as const;
/** @deprecated v1 */
export const ms = {
  micro: 140,
  short: 320,
  med: 400,
  long: 900,
  epic: 1100,
} as const;

/** @deprecated v1 — `layout` = springSoft, `soft` = springSoft. */
export const spring = {
  layout: springSoft,
  soft: springSoft,
  pop: springPop,
} as const;

export const transition = {
  /** Transitions de données (barres, points, axes) : 1,1 s easeOut. */
  morph: { duration: d.data, ease: easeOut } satisfies Transition,
  enter: { duration: d.ui, ease: easeOut } satisfies Transition,
  exit: { duration: 0.22, ease: easeIO } satisfies Transition,
  /** @deprecated v1 */
  scan: { duration: d.draw, ease: easeIO } satisfies Transition,
  /** Infobulles, petits fondus : 120 ms. */
  fade: { duration: 0.12, ease: easeOut } satisfies Transition,
  /** Tracé d'un trait (stroke-dashoffset / pathLength). */
  draw: { duration: d.draw, ease: easeOut } satisfies Transition,
  /** Tracé d'une ligne de graphique. */
  drawLine: { duration: 1.6, ease: easeOut } satisfies Transition,
} as const;

/** @deprecated v1 — utiliser `riseVariants` (custom = délai en s). */
export const revealVariants: Variants = {
  hidden: riseVariants.hidden,
  visible: (i: number = 0) => (riseVariants.visible as (x: number) => object)(staggerDelay(i)),
} as Variants;
/** @deprecated v1 */
export const revealVariantsReduced: Variants = riseVariantsReduced;

export const staggerContainer = (step: number = stagger.items): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren: step } },
});

export const itemVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: transition.enter },
};

/** Page : sortie −12 px vers le bas + fondu (220 ms), entrée à 60 % du volet. */
export const pageVariants: Variants = {
  initial: { opacity: 0, y: 12 },
  enter: { opacity: 1, y: 0, transition: { duration: d.ui, ease: easeOut, delay: 0.3 } },
  exit: { opacity: 0, y: 12, transition: { duration: 0.22, ease: easeIO } },
};
export const pageVariantsReduced: Variants = {
  initial: { opacity: 0 },
  enter: { opacity: 1, transition: { duration: 0.15 } },
  exit: { opacity: 0, transition: { duration: 0.15 } },
};

/**
 * Durée d'un nombre qui roule (s). v2 : 1,1 s fixe (§5.7) ; gardée en
 * fonction pour compatibilité.
 */
export function countDuration(_from: number, _to: number): number {
  return d.data;
}

/** Quartique sortante, pour les nombres qui roulent dans l'espace log. */
export const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

/** Vitesse du front Fisher-KPP c = 2√(Dρ). */
export function fisherFrontSpeed(D: number, rho: number): number {
  return 2 * Math.sqrt(D * rho);
}
