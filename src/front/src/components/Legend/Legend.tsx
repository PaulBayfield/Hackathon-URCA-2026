/**
 * Légendes partagées v2 (DESIGN §3.2 r.6, §6).
 *  - <InstrumentMark tool="codecarbon" color={ALGO_META.algo1.color} />
 *      CodeCarbon = marque PLEINE (couleur de méthode, contour encre)
 *      Joule Profiler = marque CREUSE (papier, 3 px couleur de méthode + 1,5 px d'encre extérieur)
 *  - <InstrumentLegend />     les deux marques dessinées + libellés
 *  - <AlgoLegend />           badges de méthodes + noms
 *  - <VariantLegend />        « version de départ » pleine / « version optimisée » hachurée
 *  - <FieldLegend min max label format />   rampe u (ou erreur), règle dessinée (ex-HeatLegend)
 */
import type { ReactNode } from 'react';
import { ALGO_META, ALGO_ORDER } from '../../lib/algos';
import { cssGradient, type ColormapName } from '../../lib/heat';
import { TOOL_LABEL, type Tool } from '../../data/selectors';
import type { AlgoId } from '../../data/types';
import { MethodBadge } from '../Method';
import styles from './Legend.module.css';

const INK = '#241A33';

export interface InstrumentMarkProps {
  tool: Tool;
  size?: number;
  /** Couleur de méthode (hex). Défaut : encre douce. */
  color?: string;
  /** 'dot' (nuage, pastilles) ou 'bar' (barres). */
  shape?: 'dot' | 'bar';
}

/** Codage instrument = FORME, pas couleur. SVG inline. */
export function InstrumentMark({ tool, size = 16, color, shape = 'dot' }: InstrumentMarkProps) {
  const c = color && color !== 'currentColor' ? color : '#4A3F5C';
  const filled = tool === 'codecarbon';
  if (shape === 'bar') {
    return (
      <svg width={size * 1.9} height={size} viewBox="0 0 38 20" aria-hidden className={styles.mark}>
        {filled ? (
          <rect x="1.5" y="1.5" width="35" height="17" rx="6" style={{ fill: c }} stroke={INK} strokeWidth="3" />
        ) : (
          <>
            <rect x="1" y="1" width="36" height="18" rx="7" fill="none" stroke={INK} strokeWidth="1.5" />
            <rect x="3.5" y="3.5" width="31" height="13" rx="5" fill="#FFF9F2" style={{ stroke: c }} strokeWidth="3" />
          </>
        )}
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden className={styles.mark}>
      {filled ? (
        <circle cx="10" cy="10" r="8.2" style={{ fill: c }} stroke={INK} strokeWidth="2.6" />
      ) : (
        <>
          <circle cx="10" cy="10" r="9" fill="none" stroke={INK} strokeWidth="1.5" />
          <circle cx="10" cy="10" r="6.6" fill="#FFF9F2" style={{ stroke: c }} strokeWidth="3" />
        </>
      )}
    </svg>
  );
}

export function InstrumentLegend({ tools = ['codecarbon', 'jouleProfiler'] as Tool[], shape = 'dot' as 'dot' | 'bar', color }: { tools?: Tool[]; shape?: 'dot' | 'bar'; color?: string }) {
  return (
    <ul className={styles.legend} aria-label="Instruments de mesure">
      {tools.map((t) => (
        <li key={t}>
          <InstrumentMark tool={t} shape={shape} color={color} />
          <span>
            {TOOL_LABEL[t]} <span className={styles.hint}>({t === 'codecarbon' ? 'marque pleine' : 'marque creuse'})</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AlgoLegend({ algos = ALGO_ORDER, labels }: { algos?: AlgoId[]; labels?: Partial<Record<AlgoId, string>> }) {
  return (
    <ul className={styles.legend} aria-label="Méthodes">
      {algos.map((a) => (
        <li key={a}>
          <MethodBadge algo={a} size={26} still />
          <span>{labels?.[a] ?? ALGO_META[a].name}</span>
        </li>
      ))}
    </ul>
  );
}

/** Pleine = version de départ ; hachurée = version optimisée. */
export function VariantLegend({ color = '#4A3F5C', extra }: { color?: string; extra?: ReactNode }) {
  return (
    <ul className={styles.legend} aria-label="Variantes">
      <li>
        <i className={styles.swatch} style={{ background: color }} /> version de départ
      </li>
      <li>
        <i className={`${styles.swatch} u-stripes`} style={{ ['--c' as string]: color }} /> version optimisée
      </li>
      {extra != null && <li>{extra}</li>}
    </ul>
  );
}

export interface FieldLegendProps {
  min: number;
  max: number;
  format?: (v: number) => string;
  label?: ReactNode;
  colormap?: ColormapName;
  ticks?: number[];
  vertical?: boolean;
  className?: string;
}

export function FieldLegend({ min, max, format = (v) => String(v), label, colormap = 'u', ticks = [], vertical = false, className }: FieldLegendProps) {
  const pct = (v: number) => ((v - min) / (max - min || 1)) * 100;
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')} data-vertical={vertical || undefined}>
      {label != null && <span className={styles.fieldLabel}>{label}</span>}
      <div className={styles.ramp} style={{ backgroundImage: cssGradient(colormap, vertical ? 'to top' : 'to right') }}>
        {ticks.map((t) => (
          <span key={t} className={styles.tick} style={vertical ? { bottom: `${pct(t)}%` } : { left: `${pct(t)}%` }} />
        ))}
      </div>
      <div className={styles.scale}>
        <span>{format(min)}</span>
        {ticks.map((t) => (
          <span key={t} className={styles.tickLabel} style={vertical ? { bottom: `${pct(t)}%` } : { left: `${pct(t)}%` }}>
            {format(t)}
          </span>
        ))}
        <span>{format(max)}</span>
      </div>
    </div>
  );
}

/** @deprecated v1 — alias de FieldLegend. */
export const HeatLegend = FieldLegend;
export type HeatLegendProps = FieldLegendProps;
