/**
 * Nombre qui roule (DESIGN §5.7) : 1,1 s, easing quartique, DANS L'ESPACE LOG
 * pour les énergies (`log`, par défaut dès que les deux bornes sont > 0 et
 * `log` n'est pas false). Pas de halo à l'arrivée. Mouvement réduit : valeur
 * finale directement. Le texte est écrit dans le DOM (pas de re-render par image).
 *
 *   <AnimatedNumber value={joules} format={formatEnergy} log />
 *   <AnimatedNumber value={25.3} format={formatRatio} className="u-num-xl" />
 */
import { useEffect, useRef } from 'react';
import { animate, useInView } from 'motion/react';
import { d as dur, easeOutQuart } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import styles from './AnimatedNumber.module.css';

export interface AnimatedNumberProps {
  value: number;
  format: (v: number) => string;
  /** Valeur de départ du premier comptage (défaut : 0, ou 1 % de la valeur si `log`). */
  from?: number;
  /** Interpolation logarithmique (défaut : oui). false pour des valeurs qui passent par 0. */
  log?: boolean;
  /** Durée forcée (s) ; sinon ∝ log de l'écart. */
  duration?: number;
  /** @deprecated v1 — sans effet (plus de halo). */
  glow?: boolean;
  /** Attendre que l'élément soit visible pour compter (défaut true). */
  startOnView?: boolean;
  className?: string;
  /** Texte accessible (sinon la valeur finale formatée). */
  ariaLabel?: string;
  title?: string;
}

export function AnimatedNumber({
  value,
  format,
  from,
  log = true,
  duration,
  startOnView = true,
  className,
  ariaLabel,
  title,
}: AnimatedNumberProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotionPref();
  const inView = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const current = useRef<number | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const write = (v: number) => {
      current.current = v;
      el.textContent = formatRef.current(v);
    };
    if (!Number.isFinite(value)) {
      write(value);
      return;
    }
    if (reduced) {
      write(value);
      return;
    }
    if (startOnView && !inView) {
      if (current.current == null) el.textContent = formatRef.current(from ?? (log ? value / 100 : 0));
      return;
    }
    const start = current.current ?? from ?? (log ? value / 100 : 0);
    if (start === value) {
      write(value);
      return;
    }
    const d = duration ?? dur.data;
    const useLog = log && start > 0 && value > 0;
    const controls = animate(useLog ? Math.log(start) : start, useLog ? Math.log(value) : value, {
      duration: d,
      ease: easeOutQuart,
      onUpdate: (v) => write(useLog ? Math.exp(v) : v),
      onComplete: () => write(value),
    });
    return () => controls.stop();
  }, [value, reduced, inView, startOnView, duration, log, from]);

  return (
    <span
      ref={ref}
      className={[styles.num, className].filter(Boolean).join(' ')}
      aria-label={ariaLabel ?? (Number.isFinite(value) ? format(value) : undefined)}
      title={title}
    >
      {format(reduced || !Number.isFinite(value) ? value : from ?? (log ? value / 100 : 0))}
    </span>
  );
}
