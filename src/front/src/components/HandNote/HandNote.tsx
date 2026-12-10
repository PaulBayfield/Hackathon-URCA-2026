/**
 * Annotations dessinées à la main (DESIGN §3.3, §4.6, §5.3 « Draw »).
 * Shantell = notes, bulles, annotations SEULEMENT. Chaque note dit quelque
 * chose de vrai et de CALCULÉ (jamais un nombre en dur).
 *
 *   <HandNote arrow="left" tone="red">÷ {fmt(ratio)} avec la LU !</HandNote>
 *   <HandArrow dir="down-left" tone="ink" />
 *   <DrawnUnderline delay={1.3}>chauffe.</DrawnUnderline>     gribouillis orange (ÉNERGIE)
 *   <DrawnCircle delay={1.7}><strong>25 fois</strong></DrawnCircle>   cercle rouge
 *   <Highlight>ρ u(1 − u)</Highlight>                          surligneur --sun
 *
 * Les tracés se dessinent (pathLength, 900 ms) à l'entrée dans le viewport,
 * ou quand `play` passe à true. Mouvement réduit : déjà tracés.
 */
import type { CSSProperties, ReactNode } from 'react';
import { motion } from 'motion/react';
import { easeOut } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import styles from './HandNote.module.css';

type Tone = 'ink' | 'red';
const STROKE: Record<Tone, string> = { ink: '#241A33', red: '#B81D3A' };

function useDraw(delay: number, play?: boolean, duration = 0.9) {
  const reduced = useReducedMotionPref();
  const done = { pathLength: 1, opacity: 1 };
  if (reduced) return { initial: false as const, animate: done };
  const t = { duration, ease: easeOut, delay };
  const start = { pathLength: 0, opacity: 0 };
  const on = { ...done, transition: { pathLength: t, opacity: { duration: 0.01, delay } } };
  if (play === undefined) return { initial: start, whileInView: on, viewport: { once: true, amount: 0.5 } };
  return { initial: start, animate: play ? on : start };
}

/* ---- Flèche ------------------------------------------------------------- */

export type ArrowDir = 'left' | 'right' | 'down' | 'up' | 'down-left' | 'down-right' | 'up-left' | 'up-right';

const ARROWS: Record<ArrowDir, { w: number; h: number; d: string }> = {
  left: { w: 60, h: 40, d: 'M52 14C36 10 20 10 6 18M6 18l12-9M6 18l13 5' },
  right: { w: 60, h: 40, d: 'M8 14c16-4 32-4 46 4M54 18l-12-9M54 18l-13 5' },
  down: { w: 40, h: 60, d: 'M20 4c-8 16-8 32 0 48M20 52l-8-11M20 52l9-10' },
  up: { w: 40, h: 60, d: 'M20 56c-8-16-8-32 0-48M20 8l-8 11M20 8l9 10' },
  'down-left': { w: 60, h: 70, d: 'M50 4C30 14 14 30 12 60M12 60l-8-12M12 60l12-8' },
  'down-right': { w: 60, h: 70, d: 'M10 4c20 10 36 26 38 56M48 60l8-12M48 60l-12-8' },
  'up-left': { w: 60, h: 70, d: 'M50 66C30 56 14 40 12 10M12 10l-8 12M12 10l12 8' },
  'up-right': { w: 60, h: 70, d: 'M10 66c20-10 36-26 38-56M48 10l8 12M48 10l-12 8' },
};

export interface HandArrowProps {
  dir?: ArrowDir;
  tone?: Tone;
  delay?: number;
  play?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function HandArrow({ dir = 'left', tone = 'ink', delay = 0, play, className, style }: HandArrowProps) {
  const a = ARROWS[dir];
  const draw = useDraw(delay, play, 0.6);
  return (
    <svg width={a.w} height={a.h} viewBox={`0 0 ${a.w} ${a.h}`} className={className} style={{ overflow: 'visible', ...style }} aria-hidden>
      <motion.path d={a.d} fill="none" stroke={STROKE[tone]} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" {...draw} />
    </svg>
  );
}

/* ---- Note libre --------------------------------------------------------- */

export interface HandNoteProps {
  children: ReactNode;
  tone?: Tone;
  /** Flèche dessinée, placée du côté indiqué. */
  arrow?: ArrowDir;
  tilt?: number;
  size?: 'sm' | 'md' | 'lg';
  delay?: number;
  play?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Doublon accessible déjà présent ailleurs (aria-label du graphique) : masquer. */
  decorative?: boolean;
}

export function HandNote({ children, tone = 'ink', arrow, tilt = 0, size = 'md', delay = 0, play, className, style, decorative }: HandNoteProps) {
  const before = arrow === 'left' || arrow === 'up-left' || arrow === 'down-left' || arrow === 'up';
  return (
    <span
      className={[styles.note, className].filter(Boolean).join(' ')}
      data-tone={tone}
      data-size={size}
      data-arrow={arrow}
      style={{ ...style, ...(tilt ? { transform: `rotate(${tilt}deg)` } : null) }}
      aria-hidden={decorative || undefined}
    >
      {arrow && before && <HandArrow dir={arrow} tone={tone} delay={delay} play={play} className={styles.arrow} />}
      <span>{children}</span>
      {arrow && !before && <HandArrow dir={arrow} tone={tone} delay={delay} play={play} className={styles.arrow} />}
    </span>
  );
}

/* ---- Emphases dessinées ------------------------------------------------- */

export function DrawnUnderline({ children, delay = 0, play }: { children: ReactNode; delay?: number; play?: boolean }) {
  const draw = useDraw(delay, play);
  return (
    <span className={styles.under}>
      {children}
      <svg className={styles.squig} viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden>
        <motion.path
          d="M4 18c20-12 34 10 54-2s34 10 54-2 34 10 54-2 34 10 54-2 34 10 54-2 16 4 22 2"
          fill="none"
          stroke="#FF7A1A"
          strokeWidth="8"
          strokeLinecap="round"
          {...draw}
        />
      </svg>
    </span>
  );
}

export function DrawnCircle({ children, delay = 0, play }: { children: ReactNode; delay?: number; play?: boolean }) {
  const draw = useDraw(delay, play);
  return (
    <span className={styles.circled}>
      {children}
      <svg viewBox="0 0 140 50" preserveAspectRatio="none" aria-hidden>
        <motion.path d="M70 4C30 3 4 12 6 26s40 21 72 19 58-10 56-24S96 2 52 7" fill="none" stroke="#F03E4C" strokeWidth="3.5" strokeLinecap="round" {...draw} />
      </svg>
    </span>
  );
}

export function Highlight({ children, on = true }: { children: ReactNode; on?: boolean }) {
  const reduced = useReducedMotionPref();
  return (
    <span className={styles.hl}>
      <motion.span
        className={styles.hlMark}
        aria-hidden
        initial={false}
        animate={{ scaleX: on ? 1 : 0.02, opacity: on ? 1 : 0, rotate: -1 }}
        transition={reduced ? { duration: 0 } : { duration: 0.4, ease: easeOut }}
      />
      <span className={styles.hlText}>{children}</span>
    </span>
  );
}
