/**
 * Barres empilées des composantes d'énergie (DESIGN v2 §6.5, réutilisables
 * par le Labo). SVG : contour d'encre 3 px, rayon 12, ombre dure. La FORME
 * distingue aussi les segments, pas seulement la couleur : plein --heat,
 * hachures --sun, aplat --heat-soft, pois --heat-soft, hachures d'encre (repos).
 *
 *   mode 'share'    : 100 % (proportions)
 *   mode 'absolute' : longueur ∝ log du total sur `domain`, segments au prorata
 */
import { useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { ChartTooltip, InstrumentMark, MethodBadge } from '../../../components';
import { TOOL_LABEL, formatPercent, type AlgoId, type Tool } from '../../../data';
import { ALGO_META } from '../../../lib/algos';
import { d, easeOut, staggerDelay, stagger } from '../../../lib/motion';
import { useReducedMotionPref } from '../../../lib/motionPreference';
import { useSize } from '../lib';
import styles from './StackedBars.module.css';

export type SegTone = 'heat' | 'sunHatch' | 'soft' | 'softDots' | 'idle';

export interface StackSegment {
  id: string;
  label: string;
  /** Libellé court pour les segments étroits (défaut : label). */
  short?: string;
  /** Remplissage (forme + couleur) ; sinon déduit de l'id. */
  tone?: SegTone | string;
  /** Valeur dans l'unité affichée (≥ 0). */
  value: number;
  modeled?: boolean;
  /** Détail affiché au survol. */
  detail?: ReactNode;
}

export interface StackRow {
  id: string;
  label: ReactNode;
  algo: AlgoId;
  tool: Tool;
  segments: StackSegment[];
  total: number;
  note?: ReactNode;
  group?: string;
}

export interface StackedBarsProps {
  rows: StackRow[];
  mode: 'share' | 'absolute';
  format: (v: number) => string;
  domain?: [number, number];
  shown?: boolean;
}

/** Remplissage par domaine (légende = barres, quel que soit l'ordre). */
export const SEG_TONE: Record<string, SegTone> = {
  cpu: 'heat',
  core: 'heat',
  package: 'soft',
  pkgRest: 'soft',
  uncore: 'sunHatch',
  ram: 'sunHatch',
  dram: 'softDots',
  gpu: 'softDots',
  cpuIdle: 'idle',
};

export const TONE_FILL: Record<SegTone, string> = {
  heat: '#FF7A1A',
  sunHatch: 'url(#sb-sun-hatch)',
  soft: '#FFC089',
  softDots: 'url(#sb-soft-dots)',
  idle: 'url(#sb-idle)',
};

/** Pastille de légende dessinée avec le même remplissage que les segments. */
export function SegSwatch({ tone }: { tone: SegTone }) {
  return (
    <svg width="34" height="20" viewBox="0 0 34 20" aria-hidden className={styles.swatch}>
      <SegDefs />
      <rect x="1.5" y="1.5" width="31" height="17" rx="5" fill={TONE_FILL[tone]} stroke="#241A33" strokeWidth="2.5" />
    </svg>
  );
}

function SegDefs() {
  return (
    <defs>
      <pattern id="sb-sun-hatch" patternUnits="userSpaceOnUse" width="12" height="12" patternTransform="rotate(45)">
        <rect width="12" height="12" fill="#FFF9F2" />
        <rect width="6" height="12" fill="#FFD23F" />
      </pattern>
      <pattern id="sb-soft-dots" patternUnits="userSpaceOnUse" width="10" height="10">
        <rect width="10" height="10" fill="#FFC089" />
        <circle cx="5" cy="5" r="2" fill="#241A33" opacity=".5" />
      </pattern>
      <pattern id="sb-idle" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(45)">
        <rect width="10" height="10" fill="#FFF9F2" />
        <rect width="3" height="10" fill="#241A33" opacity=".22" />
      </pattern>
    </defs>
  );
}

const toneOf = (s: StackSegment): SegTone => {
  const t = s.tone ?? SEG_TONE[s.id] ?? 'heat';
  return (t in TONE_FILL ? t : 'heat') as SegTone;
};

export function StackedBars({ rows, mode, format, domain, shown = true }: StackedBarsProps) {
  const reduced = useReducedMotionPref();
  const [ref, { width: W }] = useSize<HTMLDivElement>();
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; row: StackRow; seg: StackSegment; share: number } | null>(null);
  const frac = (v: number) => {
    if (mode === 'share' || !domain) return 1;
    if (!(v > 0)) return 0;
    const t = (Math.log10(v) - Math.log10(domain[0])) / (Math.log10(domain[1]) - Math.log10(domain[0]));
    return Math.max(0.03, Math.min(1, t));
  };
  const H = 34;

  return (
    <div ref={box} className={styles.root}>
      <ul className={styles.rows}>
        {rows.map((row, ri) => {
          const sum = row.segments.reduce((a, s) => a + Math.max(0, s.value), 0);
          const len = (shown ? frac(row.total) : 0) * Math.max(W - 6, 0);
          const cont = row.group != null && rows[ri - 1]?.group === row.group;
          const tr = { duration: reduced ? 0 : d.data, ease: easeOut, delay: reduced ? 0 : staggerDelay(ri, stagger.bars) };
          let acc = 0;
          return (
            <li key={row.id} className={styles.row} data-cont={cont || undefined}>
              <span className={styles.label}>
                <MethodBadge algo={row.algo} size={28} still seed={`sb-${row.id}`} />
                <span className={styles.labelText}>{row.label}</span>
                <InstrumentMark tool={row.tool} size={14} color={ALGO_META[row.algo].color} />
              </span>
              <div ref={ri === 0 ? ref : undefined} className={styles.track}>
                {row.segments.length && sum > 0 ? (
                  <svg width={Math.max(W, 1)} height={H + 6} className={styles.svg} role="img" aria-label={`${TOOL_LABEL[row.tool]} : ${row.segments.map((s) => `${s.label} ${formatPercent(s.value / sum)}`).join(', ')}`}>
                    <SegDefs />
                    <clipPath id={`sb-clip-${ri}`}>
                      <motion.rect x="1.5" y="1.5" height={H - 3} rx="12" initial={false} animate={{ width: Math.max(0, len - 3) }} transition={tr} />
                    </clipPath>
                    <motion.rect x="4.5" y="4.5" height={H - 3} rx="12" fill="#241A33" initial={false} animate={{ width: Math.max(0, len - 3) }} transition={tr} />
                    <g clipPath={`url(#sb-clip-${ri})`}>
                      {row.segments.map((s) => {
                        const w = Math.max(0, s.value) / sum;
                        if (!(w > 0)) return null;
                        const x0 = acc;
                        acc += w;
                        const px = w * len;
                        const full = s.label.length * 8.4 + 18 < px;
                        const short = !full && (s.short ?? s.label).length * 8.4 + 14 < px;
                        return (
                          <motion.g
                            key={s.id}
                            className={styles.seg}
                            initial={false}
                            animate={{ x: x0 * len + 1.5 }}
                            transition={tr}
                            onPointerEnter={(e) => {
                              const r = box.current!.getBoundingClientRect();
                              setTip({ x: e.clientX - r.left, y: e.clientY - r.top - 8, row, seg: s, share: w });
                            }}
                            onPointerLeave={() => setTip(null)}
                          >
                            <motion.rect y="1.5" height={H - 3} fill={TONE_FILL[toneOf(s)]} initial={false} animate={{ width: px }} transition={tr} />
                            <motion.line x1={0} x2={0} y1={1.5} y2={H - 1.5} stroke="#241A33" strokeWidth={2.5} opacity={x0 > 0 ? 1 : 0} />
                            {(full || short) && (
                              <motion.text
                                x={8}
                                y={H / 2 + 1}
                                dy="0.32em"
                                className={styles.segText}
                                initial={false}
                                animate={{ opacity: shown ? 1 : 0 }}
                                transition={{ duration: d.small, delay: reduced ? 0 : tr.delay + 0.6 }}
                              >
                                {full ? s.label : s.short}
                              </motion.text>
                            )}
                          </motion.g>
                        );
                      })}
                    </g>
                    <motion.rect
                      x="1.5"
                      y="1.5"
                      height={H - 3}
                      rx="12"
                      fill="none"
                      stroke="#241A33"
                      strokeWidth="3"
                      initial={false}
                      animate={{ width: Math.max(0, len - 3) }}
                      transition={tr}
                      pointerEvents="none"
                    />
                  </svg>
                ) : (
                  <span className={styles.empty}>{row.note ?? "décomposition non fournie par l'instrument"}</span>
                )}
              </div>
              <span className={styles.total}>{format(row.total)}</span>
            </li>
          );
        })}
      </ul>
      <ChartTooltip x={tip?.x ?? 0} y={tip?.y ?? 0} visible={!!tip}>
        {tip && (
          <span className={styles.tip}>
            <strong>
              {TOOL_LABEL[tip.row.tool]}, {tip.seg.label}
              {tip.seg.modeled ? ' (modélisée)' : ''}
            </strong>
            <span>
              {format(tip.seg.value)}, soit {formatPercent(tip.share)} du total
            </span>
            {tip.seg.detail}
          </span>
        )}
      </ChartTooltip>
    </div>
  );
}
