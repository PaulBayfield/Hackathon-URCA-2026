/**
 * #taille — « Le prix de la finesse » (DESIGN §6.6), seulement si ≥ 2 configs.
 * Log-log : taille du problème (n+1)² × nt contre énergie, une ligne par
 * solveur. Pente annotée. Pas d'erreur ici : ce n'est pas une étude de convergence.
 */
import { useMemo, useRef, useState } from 'react';
import { motion, useInView } from 'motion/react';
import { scaleLog } from 'd3-scale';
import { ChartTooltip, HandNote, MethodBadge } from '../../../components';
import {
  formatConfig,
  formatInt,
  formatNumber,
  superscript,
  isComparable,
  problemSize,
  seriesKey,
  type Run,
} from '../../../data';
import { ALGO_META } from '../../../lib/algos';
import { d, easeOut, springSoft } from '../../../lib/motion';
import { useReducedMotionPref } from '../../../lib/motionPreference';
import { useArena } from '../state';
import { decadeDomain, decadeTicks, formatTick, formatValue, primaryTool, useSize, valueOf, shortLabel } from '../lib';
import { Section } from '../Section';
import styles from './Taille.module.css';

interface Pt {
  run: Run;
  s: number;
  e: number;
}
interface Series {
  key: string;
  label: string;
  algo: Run['algo'];
  baseline: boolean;
  pts: Pt[];
  slope: number;
  fit: (s: number) => number;
}

function fitLogLog(pts: Pt[]) {
  const xs = pts.map((p) => Math.log10(p.s));
  const ys = pts.map((p) => Math.log10(p.e));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my);
    den += (x - mx) ** 2;
  });
  const slope = den ? num / den : NaN;
  const b = my - slope * mx;
  return { slope, fit: (s: number) => 10 ** (b + slope * Math.log10(s)) };
}

export function Taille() {
  const { results, space, tool, unit, config } = useArena();
  const main = primaryTool(tool);
  const series = useMemo<Series[]>(() => {
    const groups = new Map<string, Pt[]>();
    for (const r of results.runs) {
      if (r.phase !== 'solve' || !isComparable(r, main)) continue;
      const s = problemSize(r);
      const e = valueOf(results, r, main, unit);
      if (s == null || e == null || !(e > 0)) continue;
      const k = seriesKey(r);
      groups.set(k, [...(groups.get(k) ?? []), { run: r, s, e }]);
    }
    return [...groups.entries()]
      .filter(([, pts]) => pts.length >= 2)
      .map(([key, pts]) => {
        pts.sort((a, b) => a.s - b.s);
        const r0 = pts[0].run;
        const role = results.algorithms.find((a) => a.id === r0.algo)?.variants.find((v) => v.id === r0.variant)?.role;
        return { key, label: shortLabel(results, r0), algo: r0.algo, baseline: role === 'baseline', pts, ...fitLogLog(pts) };
      })
      .sort((a, b) => b.pts[b.pts.length - 1].e - a.pts[a.pts.length - 1].e);
  }, [results, main, unit]);

  if (space.available.length < 2 || !series.length) return null;

  // « Doubler n et nt » : rapport moyen entre configs (n, nt) → (2n, 2nt).
  const doubling: number[] = [];
  for (const s of series)
    for (const p of s.pts) {
      const q = s.pts.find((o) => o.run.params.n === p.run.params.n! * 2 && o.run.params.nt === p.run.params.nt! * 2);
      if (q) doubling.push(q.e / p.e);
    }
  const dbl = doubling.length ? 10 ** (doubling.reduce((a, b) => a + Math.log10(b), 0) / doubling.length) : null;
  const sizeFactor = (() => {
    const c = space.available.find((a) => space.has(a.n * 2, a.nt * 2));
    return c ? ((2 * c.n + 1) ** 2 * 2 * c.nt) / ((c.n + 1) ** 2 * c.nt) : null;
  })();

  return (
    <Section
      id="taille"
      field="paper"
      next={null}
      padTop={72}
      title="Le prix de la finesse"
      lede={
        <>
          {dbl != null && (
            <>
              Doubler la grille et les pas de temps multiplie l'énergie par ~{formatNumber(dbl, { sig: 2 })}
              {sizeFactor != null && <> (le problème, lui, grossit de ×{formatNumber(sizeFactor, { sig: 2 })})</>}.{' '}
            </>
          )}
          Ce n'est pas une étude de convergence : pas d'erreur ici, seulement le coût selon la taille.
        </>
      }
    >
      <div className={styles.card}>
        <ScalingChart series={series} current={config} />
        <p className={styles.foot}>
          {space.available.length} configurations. Trait plein : droite ajustée, sa pente est écrite au bout. Pointillés : même
          grille, plus de pas de temps. En abscisse, (n + 1)² × nt.
        </p>
      </div>
    </Section>
  );
}

function ScalingChart({ series, current }: { series: Series[]; current: { n: number; nt: number } | null }) {
  const { unit, space, results } = useArena();
  const [wrap, { width }] = useSize<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const inView = useInView(svgRef, { once: true, amount: 0.35 });
  const reduced = useReducedMotionPref();
  const [hover, setHover] = useState<Pt | null>(null);
  const W = Math.max(width, 280);
  const narrow = W < 640;
  const H = narrow ? 330 : 440;
  const m = { l: 70, r: narrow ? 16 : 250, t: 44, b: 46 };
  const allPts = series.flatMap((s) => s.pts);
  const sx = [Math.min(...allPts.map((p) => p.s)), Math.max(...allPts.map((p) => p.s))];
  const xd: [number, number] = [10 ** Math.floor(Math.log10(sx[0])), 10 ** Math.ceil(Math.log10(sx[1]))];
  const yd = decadeDomain(Math.min(...allPts.map((p) => p.e)), Math.max(...allPts.map((p) => p.e)), unit);
  const x = scaleLog().domain(xd).range([m.l, W - m.r]);
  const y = scaleLog().domain(yd).range([H - m.b, m.t]);
  const xTicks: number[] = [];
  for (let k = Math.log10(xd[0]); k <= Math.log10(xd[1]) + 1e-9; k++) xTicks.push(10 ** k);
  const show = inView || reduced;
  // Notes de pente au bout des lignes : anti-collision (écart 34 px), repli vers le haut.
  const labelY = (() => {
    const GAP = 46;
    const items = series.map((s, i) => ({ i, y: y(s.pts[s.pts.length - 1].e) })).sort((a, b) => a.y - b.y);
    for (let k = 1; k < items.length; k++) items[k].y = Math.max(items[k].y, items[k - 1].y + GAP);
    const bottom = H - m.b;
    if (items.length && items[items.length - 1].y > bottom) {
      items[items.length - 1].y = bottom;
      for (let k = items.length - 2; k >= 0; k--) items[k].y = Math.min(items[k].y, items[k + 1].y - GAP);
    }
    const out: number[] = [];
    items.forEach((it) => (out[it.i] = it.y));
    return out;
  })();
  const bs = narrow ? 20 : 24;

  return (
    <div ref={wrap} className={styles.wrap}>
      <svg ref={svgRef} width={W} height={H} className={styles.svg} role="img" aria-label={`Énergie selon la taille du problème, log-log. ${series.map((s) => `${s.label} : pente ${formatNumber(s.slope, { decimals: 2 })}`).join(', ')}.`}>
        {decadeTicks(yd, unit).map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} className={styles.grid} />
            <text x={m.l - 10} y={y(t)} dy="0.32em" textAnchor="end" className={styles.tick}>
              {formatTick(unit, t)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={m.t} y2={H - m.b} className={styles.grid} />
            <text x={x(t)} y={H - m.b + 22} textAnchor="middle" className={styles.tick}>
              10{superscript(Math.round(Math.log10(t)))}
            </text>
          </g>
        ))}
        <text x={W - m.r} y={H - 2} textAnchor="end" className={styles.axisLabel}>
          points × pas de temps
        </text>
        {series.map((s, si) => {
          const meta = ALGO_META[s.algo];
          const byN = new Map<number, Pt[]>();
          s.pts.forEach((p) => byN.set(p.run.params.n!, [...(byN.get(p.run.params.n!) ?? []), p]));
          const path = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.s)},${y(p.e)}`).join('');
          const last = s.pts[s.pts.length - 1];
          const delay = reduced ? 0 : si * 0.14;
          return (
            <g key={s.key}>
              <motion.path
                d={`M${x(s.pts[0].s)},${y(s.fit(s.pts[0].s))}L${x(last.s)},${y(s.fit(last.s))}`}
                stroke={meta.color}
                strokeWidth={4}
                strokeLinecap="round"
                strokeDasharray={s.baseline ? undefined : '14 9'}
                fill="none"
                initial={{ pathLength: reduced ? 1 : 0 }}
                animate={{ pathLength: show ? 1 : 0 }}
                transition={{ duration: reduced ? 0 : 1.6, ease: easeOut, delay }}
              />
              {space.mode !== 'pairs' &&
                [...byN.values()].map((g) =>
                  g.length >= 2 ? (
                    <motion.path
                      key={g[0].run.id}
                      d={path(g)}
                      stroke="#241A33"
                      strokeOpacity={0.18}
                      strokeWidth={2}
                      strokeDasharray="1 6"
                      strokeLinecap="round"
                      fill="none"
                      initial={{ opacity: reduced ? 1 : 0 }}
                      animate={{ opacity: show ? 1 : 0 }}
                      transition={{ duration: d.ui, delay: reduced ? 0 : 1 + delay }}
                    />
                  ) : null,
                )}
              {s.pts.map((p, i) => {
                const cur = current && p.run.params.n === current.n && p.run.params.nt === current.nt;
                const size = cur ? bs * 1.35 : bs;
                return (
                  <motion.g
                    key={p.run.id}
                    initial={false}
                    animate={{ x: x(p.s) - size / 2, y: y(p.e) - size / 2, opacity: show ? 1 : 0 }}
                    transition={show ? { ...springSoft, delay: reduced ? 0 : delay + 0.4 + i * 0.06 } : { duration: 0 }}
                    onPointerEnter={() => setHover(p)}
                    onPointerLeave={() => setHover(null)}
                    style={{ cursor: 'default' }}
                  >
                    <MethodBadge algo={s.algo} size={size} still seed={`tl-${p.run.id}`} mood={s.baseline ? undefined : 'smile'} />
                  </motion.g>
                );
              })}
            </g>
          );
        })}
      </svg>
      {!narrow &&
        series.map((s, si) => {
          const last = s.pts[s.pts.length - 1];
          return (
            <motion.div
              key={s.key}
              className={styles.slopeNote}
              style={{ left: x(last.s) + 22, top: labelY[si], color: ALGO_META[s.algo].deep }}
              initial={{ opacity: reduced ? 1 : 0 }}
              animate={{ opacity: show ? 1 : 0 }}
              transition={{ duration: d.small, delay: reduced ? 0 : 0.6 + si * 0.1 }}
            >
              <span className={styles.slopeName}>{s.label}</span>
              <span className={styles.slopeHand}>pente {formatNumber(s.slope, { decimals: 2 })}</span>
            </motion.div>
          );
        })}
      {narrow && (
        <ul className={styles.legend}>
          {series.map((s) => (
            <li key={s.key}>
              <MethodBadge algo={s.algo} size={22} still seed={`tlg-${s.key}`} />
              <span className={styles.legendLabel}>{s.label}</span>
              <HandNote size="sm" decorative>
                pente {formatNumber(s.slope, { decimals: 2 })}
              </HandNote>
            </li>
          ))}
        </ul>
      )}
      <ChartTooltip x={hover ? x(hover.s) : 0} y={hover ? y(hover.e) - 14 : 0} visible={!!hover}>
        {hover && (
          <span className={styles.tip}>
            <strong>{shortLabel(results, hover.run)}</strong>
            <span>{formatConfig(hover.run.params.n, hover.run.params.nt)}</span>
            <span>
              {formatInt(hover.s)} points × pas, {formatValue(unit, hover.e)}
            </span>
          </span>
        )}
      </ChartTooltip>
    </div>
  );
}
