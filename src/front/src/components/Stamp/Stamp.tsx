/**
 * Tampon de validité (DESIGN §6) : remplace ValidityBadge. Le contrôle
 * d'erreur L2 à t = T est un TAMPON, jamais un axe. Toujours du texte.
 *
 *   <Stamp run={run} />                    « validé » + « erreur 0,8 % » dessous / « c'est la référence » / « recalé » + « erreur 7,8 % »
 *   <Stamp run={run} drop={n} />           retombe (scale 1,5 → 1, 380 ms) quand `drop` change
 *   <Stamp state="fail">recalé</Stamp>     forme libre
 *   <ValidityGauge run={run} />            règle papier 0 → 5 %, curseur triangle
 */
import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { formatPercent } from '../../data/format';
import { isInconsistent, isValid } from '../../data/selectors';
import type { Run } from '../../data/types';
import { springCurve } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { Tooltip } from '../Tooltip';
import styles from './Stamp.module.css';

export type StampState = 'ok' | 'ref' | 'fail';

export function stampOf(run: Run): { state: StampState; text: string; word: string; detail: string | null; tip: string } {
  const valid = run.validation.valid && isValid(run);
  const err = formatPercent(run.validation.errorL2Rel);
  const thr = formatPercent(run.validation.threshold, 2);
  if (run.validation.isReference)
    return { state: 'ref', text: 'c’est la référence', word: 'c’est la référence', detail: null, tip: 'Run de référence : u_ref est défini par ce calcul (erreur nulle par construction).' };
  if (valid)
    return {
      state: 'ok',
      text: `validé, erreur ${err}`,
      word: 'validé',
      detail: `erreur ${err}`,
      tip: `Erreur L2 relative à t = T : ${err}, sous le seuil de ${thr}. Le run entre dans les comparaisons d’énergie.`,
    };
  return {
    state: 'fail',
    text: `recalé, erreur ${err}`,
    word: 'recalé',
    detail: `erreur ${err}`,
    tip: `${run.validation.reason ?? 'Erreur au-dessus du seuil'} (${err} ≥ ${thr}). Exclu des comparaisons d’énergie.`,
  };
}

export interface StampProps {
  run?: Run;
  state?: StampState;
  children?: ReactNode;
  /** Change cette valeur pour faire retomber le tampon. */
  drop?: unknown;
  size?: 'md' | 'sm';
  /** Pas d'infobulle (le tampon est déjà dans une infobulle, par ex.). */
  noTip?: boolean;
  className?: string;
}

export function Stamp({ run, state, children, drop, size = 'md', noTip = false, className }: StampProps) {
  const reduced = useReducedMotionPref();
  const d = run ? stampOf(run) : null;
  const st = state ?? d?.state ?? 'ok';
  const body = (
    <motion.span
      key={drop === undefined ? 'static' : String(drop)}
      className={[styles.stamp, className].filter(Boolean).join(' ')}
      data-state={st}
      data-size={size}
      tabIndex={noTip ? undefined : 0}
      initial={reduced || drop === undefined ? false : { opacity: 0, scale: 1.5, rotate: -5 }}
      animate={{ opacity: 1, scale: 1, rotate: -5 }}
      transition={{ duration: 0.38, ease: springCurve }}
    >
      {children ?? (
        <>
          <span className={styles.word}>{d?.word}</span>
          {d?.detail && <span className={styles.detail}>{d.detail}</span>}
        </>
      )}
      {run && isInconsistent(run) && <span className={styles.warn}>incohérent</span>}
    </motion.span>
  );
  if (noTip || !d) return body;
  return <Tooltip content={d.tip}>{body}</Tooltip>;
}

/** @deprecated v1 — utiliser <Stamp run={run} />. `compact` → taille sm. */
export function ValidityBadge({ run, compact = false }: { run: Run; compact?: boolean }) {
  return <Stamp run={run} size={compact ? 'sm' : 'md'} />;
}

/** Règle d'erreur (§6) : 0 → seuil, graduations, cran du seuil en rouge, curseur triangle. */
export function ValidityGauge({ run }: { run: Run }) {
  const { errorL2Rel: e, threshold: t } = run.validation;
  const valid = run.validation.valid && isValid(run);
  const pos = Math.min(e / t, 1.08) * 100 / 1.08;
  const ticks = Array.from({ length: 11 }, (_, i) => i / 10);
  return (
    <div
      className={styles.gauge}
      data-state={valid ? 'ok' : 'fail'}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={t}
      aria-valuenow={e}
      aria-label={`Erreur L2 relative à t = T : ${formatPercent(e)} (seuil ${formatPercent(t, 2)})`}
    >
      <div className={styles.ruler}>
        {ticks.map((k) => (
          <span key={k} className={styles.tick} data-major={k === 0 || k === 0.5 || k === 1 || undefined} style={{ left: `${(k * 100) / 1.08}%` }} />
        ))}
        <span className={styles.limit} style={{ left: `${100 / 1.08}%` }} />
        <span className={styles.cursor} style={{ left: `${pos}%` }} />
      </div>
      <div className={styles.scale}>
        <span>0 %</span>
        <span className={styles.limitLabel} style={{ left: `${100 / 1.08}%` }}>
          {formatPercent(t, 1)}
        </span>
      </div>
    </div>
  );
}
