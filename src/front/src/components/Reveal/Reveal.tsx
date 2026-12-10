/**
 * « Rise » (DESIGN §5.3) : opacité 0 → 1 (500 ms) + montée de 26 px en
 * ressort (700 ms), seuil 0,18, une seule fois. Pas de flou.
 * RATIONNÉ : un titre et un bloc par section au maximum ; les graphiques
 * entrent par leur propre animation de données.
 *
 *   <Reveal as="h2">Trois façons…</Reveal>
 *   <Reveal delay={0.12} tilt={-1}>…</Reveal>     tilt = inclinaison finale (°)
 *   <Reveal index={i}>…</Reveal>                  (v1) délai = index × 80 ms
 */
import type { CSSProperties, ReactNode } from 'react';
import { motion } from 'motion/react';
import { riseVariants, riseVariantsReduced, staggerDelay } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';

type Tag = 'div' | 'section' | 'li' | 'article' | 'header' | 'figure' | 'p' | 'span' | 'h1' | 'h2' | 'h3';

export interface RevealProps {
  children: ReactNode;
  as?: Tag;
  /** Délai en secondes. */
  delay?: number;
  /** @deprecated v1 — délai = staggerDelay(index). */
  index?: number;
  once?: boolean;
  amount?: number;
  /** Inclinaison conservée à l'arrivée (degrés). */
  tilt?: number;
  className?: string;
  style?: CSSProperties;
  id?: string;
}

export function Reveal({ children, as = 'div', delay, index = 0, once = true, amount = 0.18, tilt, className, style, id }: RevealProps) {
  const reduced = useReducedMotionPref();
  const Comp = motion[as];
  return (
    <Comp
      id={id}
      className={className}
      style={tilt ? { ...style, rotate: tilt } : style}
      variants={reduced ? riseVariantsReduced : riseVariants}
      custom={delay ?? staggerDelay(index)}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, amount }}
    >
      {children}
    </Comp>
  );
}
