/**
 * Petites pièces locales de l'Arène : nombre qui roule avec son unité en
 * petit, motif de hachures « version optimisée », pointillés de décades.
 */
import { useEffect, useRef } from 'react';
import { animate, useInView } from 'motion/react';
import { d, easeOutQuart } from '../../lib/motion';
import { mixRgb } from '../../lib/heat';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { valueParts, type Unit } from './lib';

/** Couleur claire des hachures : mélange 55 % couleur / 45 % blanc (§3.2 r.2). */
export function lighten(hex: string, k = 0.45): string {
  const [r, g, b] = mixRgb(hex, '#FFFFFF', k);
  return `rgb(${r} ${g} ${b})`;
}

/** Motif SVG de hachures diagonales (-45°) dans la couleur de la méthode. */
export function HatchPattern({ id, color }: { id: string; color: string }) {
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width="18" height="18" patternTransform="rotate(45)">
      <rect width="9" height="18" fill={color} />
      <rect x="9" width="9" height="18" fill={lighten(color)} />
    </pattern>
  );
}

/**
 * Grand nombre Bricolage qui roule DANS L'ESPACE LOG (1,1 s, quartique),
 * unité en Atkinson 700 plus petite. Écrit dans le DOM, pas de re-render par image.
 */
export function RollNumber({ value, unit, className, sig = 3 }: { value: number; unit: Unit; className?: string; sig?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotionPref();
  const inView = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const cur = useRef<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const write = (v: number) => {
      cur.current = v;
      const p = valueParts(unit, v, sig);
      el.firstChild!.textContent = p.num;
      el.lastChild!.textContent = p.unit;
    };
    if (!(value > 0) || reduced) {
      write(value);
      return;
    }
    if (!inView) {
      if (cur.current == null) write(value / 100);
      return;
    }
    const start = cur.current && cur.current > 0 ? cur.current : value / 100;
    if (start === value) return write(value);
    const c = animate(Math.log(start), Math.log(value), {
      duration: d.data,
      ease: easeOutQuart,
      onUpdate: (v) => write(Math.exp(v)),
      onComplete: () => write(value),
    });
    return () => c.stop();
  }, [value, unit, reduced, inView, sig]);

  const p = valueParts(unit, reduced ? value : value / 100, sig);
  return (
    <span ref={ref} className={className} aria-label={valueParts(unit, value, sig).num + ' ' + valueParts(unit, value, sig).unit}>
      <span aria-hidden>{p.num}</span>
      <small aria-hidden>{p.unit}</small>
    </span>
  );
}
