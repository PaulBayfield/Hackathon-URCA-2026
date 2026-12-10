/**
 * #ia — « Entraîner ou résoudre ? » (DESIGN v2 §7.2 §6.3), aplat papier.
 * Énergie cumulée pour k tumeurs simulées (log-log) : les solveurs paient à
 * chaque tumeur (pente 1), le PINN paie son entraînement d'abord (plateau).
 * Point de bascule = breakEven(), autocollant-étoile + note manuscrite.
 * À côté : la carte d'équivalence (charge de smartphone).
 */
import { useMemo, useRef, useState } from 'react';
import { motion, useInView } from 'motion/react';
import { scaleLog } from 'd3-scale';
import { line } from 'd3-shape';
import { ChartTooltip, EmptyState, HandNote, Key, MethodBadge, ThinkingSkeleton } from '../../../components';
import {
  TOOL_LABEL,
  breakEven,
  excludedRuns,
  findRun,
  formatConfig,
  formatInt,
  formatNumber,
  formatPercent,
  isComparable,
  pinnCounterpart,
  useEquivalents,
  type Config,
  type ResultsFile,
  type Run,
  type Tool,
} from '../../../data';
import { ALGO_META, variantLabel } from '../../../lib/algos';
import { d, easeOut, springPop } from '../../../lib/motion';
import { useReducedMotionPref } from '../../../lib/motionPreference';
import { useArena } from '../state';
import { decadeDomain, decadeTicks, formatK, formatTick, formatValue, fromJ, logFrac, useSize, type Unit, shortLabel } from '../lib';
import { HatchPattern } from '../parts';
import { Section } from '../Section';
import styles from './Ia.module.css';

const K_MAX = 1e6;
const PRESETS = [
  { k: 1, label: '1 patient' },
  { k: 1e4, label: '1 hôpital par an' },
  { k: 1e6, label: '1 pays par an' },
];

interface Curve {
  id: string;
  label: string;
  run: Run;
  algo: Run['algo'];
  kind: 'solver' | 'pinn';
  fixed: number;
  per: number;
  fixedJ: number;
  perJ: number;
  infer?: Run;
  breakEven?: number;
}

function pinnPairs(results: ResultsFile, tool: Tool) {
  return results.runs
    .filter((r) => r.algo === 'algo3' && r.phase === 'train' && isComparable(r, tool))
    .map((train) => ({ train, infer: pinnCounterpart(results, train) }))
    .filter((p): p is { train: Run; infer: Run } => !!p.infer && isComparable(p.infer, tool))
    .sort((a, b) => (a.train.params.pinn?.parameters ?? 0) - (b.train.params.pinn?.parameters ?? 0));
}

function buildCurves(results: ResultsFile, cfg: Config | null, tool: Tool, unit: Unit): Curve[] {
  const J = (r: Run) => r.energy[tool]!.totalJ.median;
  const v = (r: Run) => fromJ(results, r, J(r), unit);
  const out: Curve[] = [];
  const lu = cfg ? findRun(results, { algo: 'algo1', variant: 'lu', n: cfg.n, nt: cfg.nt }) : undefined;
  const fem = cfg ? findRun(results, { algo: 'algo2', variant: 'lumped', n: cfg.n, nt: cfg.nt }) : undefined;
  for (const s of [lu, fem])
    if (s && isComparable(s, tool))
      out.push({ id: s.id, label: shortLabel(results, s), run: s, algo: s.algo, kind: 'solver', fixed: 0, per: v(s), fixedJ: 0, perJ: J(s) });
  const ref = out[0];
  for (const { train, infer } of pinnPairs(results, tool)) {
    out.push({
      id: train.id,
      label: `PINN ${variantLabel(results, 'algo3', train.variant).replace(/^Réseau\s*/i, '')}`,
      run: train,
      algo: 'algo3',
      infer,
      kind: 'pinn',
      fixed: v(train),
      per: v(infer),
      fixedJ: J(train),
      perJ: J(infer),
      breakEven: ref ? breakEven(J(train), J(infer), J(ref.run)) : undefined,
    });
  }
  return out;
}

export function Ia() {
  const { results, config, tool, unit } = useArena();
  const curves = useMemo(() => buildCurves(results, config, tool, unit), [results, config, tool, unit]);
  const pinns = curves.filter((c) => c.kind === 'pinn');
  const lu = curves.find((c) => c.kind === 'solver');
  const excluded = excludedRuns(results).filter((r) => r.algo === 'algo3' && r.phase === 'train');
  const first = pinns[0];

  return (
    <Section
      id="ia"
      field="paper"
      next="sky"
      wave={2}
      padTop={104}
      title="Entraîner ou résoudre ?"
      lede={
        <>
          Le réseau de neurones paie son entraînement une fois, puis chaque évaluation sur les{' '}
          {formatInt(results.problem.reference.controlPoints ** 2)} points de contrôle ne coûte presque rien. Le solveur, lui, repaie
          tout à chaque tumeur. Qui gagne dépend du nombre de tumeurs à simuler.
        </>
      }
    >
      {pinns.length === 0 ? (
        <div className={styles.emptyWrap}>
          <EmptyState algo="algo3">Je suis encore en train d'apprendre : les mesures du réseau de neurones arrivent.</EmptyState>
          <ThinkingSkeleton height={280} algo="algo3" label="axes en attente du PINN" />
        </div>
      ) : (
        <div className={styles.layout}>
          <figure className={styles.chartFig}>
            {first && lu && (
              <p className={styles.headline}>
                {Number.isFinite(first.breakEven!) ? (
                  <>
                    Au-delà de <strong>{formatInt(first.breakEven!)} évaluations</strong>, le {first.label} entraîné coûte moins que le
                    solveur {lu.label}
                    {config ? ` (${formatConfig(config.n, config.nt)})` : ''}.
                  </>
                ) : (
                  <>
                    Le {first.label} ne rattrape jamais le solveur {lu.label} : une évaluation coûte autant qu'un calcul complet.
                  </>
                )}
              </p>
            )}
            <BreakEvenChart curves={curves} />
            <figcaption className={styles.note}>
              Une évaluation PINN ne vaut que pour les mêmes paramètres D, ρ et u₀ : ce scénario suppose qu'on réutilise exactement
              la même solution. Mesure : {TOOL_LABEL[tool]}.
            </figcaption>
          </figure>
          <aside className={styles.side}>
            <EquivCard curves={pinns} />
            <TrainVsInfer curves={pinns} />
            {excluded.length > 0 && (
              <ul className={styles.excluded}>
                {excluded.map((r) => (
                  <li key={r.id}>
                    {shortLabel(results, r)}, {r.params.pinn?.iterations.toLocaleString('fr-FR')} itérations : recalé (
                    {formatPercent(r.validation.errorL2Rel)} d'erreur), absent du graphique.
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}
    </Section>
  );
}

function Star({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="-20 -20 40 40" width={size} height={size} x={-size / 2} y={-size / 2} overflow="visible" aria-hidden>
      <path
        d="M0-17L5-6 17-5 8 3 11 15 0 9-11 15-8 3-17-5-5-6z"
        fill="#241A33"
        transform="translate(3 3)"
      />
      <path d="M0-17L5-6 17-5 8 3 11 15 0 9-11 15-8 3-17-5-5-6z" fill="#FFD23F" stroke="#241A33" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

function BreakEvenChart({ curves }: { curves: Curve[] }) {
  const { unit } = useArena();
  const [wrap, { width }] = useSize<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const inView = useInView(svgRef, { once: true, amount: 0.35 });
  const reduced = useReducedMotionPref();
  const [k, setK] = useState<number | null>(null);

  const W = Math.max(width, 280);
  const narrow = W < 560;
  const H = narrow ? 300 : 420;
  const m = { l: 70, r: narrow ? 14 : 120, t: 20, b: 46 };
  const cost = (c: Curve, kk: number) => c.fixed + kk * c.per;
  const lo = Math.min(...curves.map((c) => cost(c, 1)));
  const hi = Math.max(...curves.map((c) => cost(c, K_MAX)));
  const yDom = decadeDomain(lo, hi, unit);
  const x = scaleLog().domain([1, K_MAX]).range([m.l, W - m.r]);
  const y = scaleLog().domain(yDom).range([H - m.b, m.t]);
  const ks = Array.from({ length: 97 }, (_, i) => 10 ** ((i / 96) * Math.log10(K_MAX)));
  const path = (c: Curve) => line<number>().x((kk) => x(kk)).y((kk) => y(cost(c, kk)))(ks) ?? '';
  const yTicks = decadeTicks(yDom, unit).filter((_, i, a) => !narrow || a.length < 7 || i % 2 === 0);
  const xTicks = narrow ? [1, 100, 1e4, 1e6] : [1, 10, 100, 1e3, 1e4, 1e5, 1e6];
  const show = inView || reduced;

  const onMove = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < m.l || px > W - m.r) return;
    setK(Math.max(1, Math.round(x.invert(px))));
  };
  const be = curves.filter((c) => c.kind === 'pinn' && c.breakEven != null && Number.isFinite(c.breakEven) && c.breakEven <= K_MAX);
  const ref = curves.find((c) => c.kind === 'solver');
  const sorted = k == null ? [] : curves.slice().sort((a, b) => cost(a, k) - cost(b, k));

  return (
    <div className={styles.chartWrap}>
      <div className={styles.presets} role="group" aria-label="Lire le coût pour">
        {PRESETS.map((p) => (
          <Key key={p.k} size="md" className={styles.preset} pressed={k === p.k} onClick={() => setK(k === p.k ? null : p.k)} sub={`k = ${formatK(p.k)}`}>
            {p.label}
          </Key>
        ))}
      </div>
      <div ref={wrap} className={styles.svgWrap}>
        <svg
          ref={svgRef}
          width={W}
          height={H}
          role="img"
          aria-label={`Énergie cumulée selon le nombre de tumeurs simulées, de 1 à ${formatK(K_MAX)}.${be.length && ref ? ` Bascule à k = ${formatInt(be[0].breakEven!)}.` : ''}`}
          onPointerMove={onMove}
          onPointerLeave={() => setK((v) => (PRESETS.some((p) => p.k === v) ? v : null))}
          className={styles.svg}
        >
          <defs>
            <clipPath id="ia-clip">
              <rect x={m.l - 4} y={m.t - 6} width={W - m.l - m.r + 8} height={H - m.t - m.b + 12} />
            </clipPath>
          </defs>
          {yTicks.map((t) => (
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
                {formatK(t)}
              </text>
            </g>
          ))}
          <text x={W - m.r} y={H - 2} textAnchor="end" className={styles.axisLabel}>
            tumeurs simulées, k
          </text>
          <g clipPath="url(#ia-clip)">
            {curves.map((c, i) => (
              <motion.path
                key={c.id}
                d={path(c)}
                fill="none"
                stroke={ALGO_META[c.algo].color}
                strokeWidth={4}
                strokeLinecap="round"
                initial={{ pathLength: reduced ? 1 : 0 }}
                animate={{ pathLength: show ? 1 : 0 }}
                transition={{ duration: reduced ? 0 : 1.6, ease: easeOut, delay: reduced ? 0 : i * 0.14 }}
              />
            ))}
          </g>
          {!narrow &&
            curves.map((c) => (
              <motion.text
                key={`l-${c.id}`}
                x={W - m.r + 10}
                y={y(cost(c, K_MAX))}
                dy="0.32em"
                className={styles.lineLabel}
                fill={ALGO_META[c.algo].deep}
                initial={{ opacity: reduced ? 1 : 0 }}
                animate={{ opacity: show ? 1 : 0 }}
                transition={{ duration: d.ui, delay: reduced ? 0 : 1.5 }}
              >
                {c.label}
              </motion.text>
            ))}
          {ref &&
            be.slice(0, 2).map((c, bi) => {
              const bx = x(c.breakEven!);
              const by = y(cost(ref, c.breakEven!));
              return (
                <motion.g
                  key={`be-${c.id}`}
                  initial={reduced ? false : { opacity: 0, scale: 0.94 }}
                  animate={show ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.94 }}
                  transition={{ ...springPop, delay: reduced ? 0 : 1.7 + bi * 0.15 }}
                  style={{ transformOrigin: `${bx}px ${by}px` }}
                >
                  <line x1={bx} x2={bx} y1={by} y2={H - m.b} className={styles.beDrop} />
                  <g transform={`translate(${bx} ${by})`}>
                    <Star size={bi === 0 ? 34 : 26} />
                  </g>
                </motion.g>
              );
            })}
          {k != null && (
            <g pointerEvents="none">
              <line x1={x(k)} x2={x(k)} y1={m.t} y2={H - m.b} className={styles.cursor} />
              {curves.map((c) => (
                <circle key={c.id} cx={x(k)} cy={y(cost(c, k))} r={6} fill={ALGO_META[c.algo].color} stroke="#241A33" strokeWidth={2.5} />
              ))}
            </g>
          )}
        </svg>
        {ref && be[0] && (
          <motion.div
            className={styles.beNote}
            style={{ left: x(be[0].breakEven!), top: y(cost(ref, be[0].breakEven!)) }}
            data-flip={x(be[0].breakEven!) > W * 0.55 || undefined}
            initial={{ opacity: reduced ? 1 : 0 }}
            animate={{ opacity: show ? 1 : 0 }}
            transition={{ duration: d.small, delay: reduced ? 0 : 1.9 }}
          >
            <HandNote tone="red" tilt={-3} arrow={x(be[0].breakEven!) > W * 0.55 ? 'right' : 'left'} play={show} delay={1.9} decorative>
              bascule à {formatInt(be[0].breakEven!)}
            </HandNote>
          </motion.div>
        )}
        <ChartTooltip x={k != null ? x(k) : 0} y={m.t + 10} visible={k != null}>
          {k != null && (
            <span className={styles.read}>
              <strong>Pour {formatK(k)} tumeur{k > 1 ? 's' : ''}</strong>
              {sorted.map((c, i) => (
                <span key={c.id} className={styles.readItem} data-best={i === 0 || undefined}>
                  <MethodBadge algo={c.algo} size={20} still seed={`read-${c.id}`} />
                  <span>{c.label}</span>
                  <b>{formatValue(unit, cost(c, k))}</b>
                </span>
              ))}
            </span>
          )}
        </ChartTooltip>
      </div>
      {narrow && (
        <ul className={styles.legend}>
          {curves.map((c) => (
            <li key={c.id}>
              <MethodBadge algo={c.algo} size={22} still seed={`lg-${c.id}`} />
              <span>{c.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Carte d'équivalence (§6) : entraînement contre évaluation, en charge de smartphone. */
function EquivCard({ curves }: { curves: Curve[] }) {
  const eq = useEquivalents();
  const c = curves[0];
  if (eq.status !== 'ready' || !c) return null;
  const phone = eq.data.equivalents.find((e) => e.id === 'smartphone-charge' && e.basis === 'energy' && e.joules);
  if (!phone?.joules) return null;
  const train = c.fixedJ / phone.joules;
  const infer = c.perJ / phone.joules;
  const fill = Math.max(0.02, Math.min(1, train));
  return (
    <div className={styles.equiv}>
      <svg className={styles.phone} viewBox="0 0 70 120" width="62" height="106" aria-hidden style={{ ['--fill' as string]: fill }}>
        <rect x="4" y="4" width="62" height="112" rx="13" fill="#FFF9F2" stroke="#241A33" strokeWidth="3.5" />
        <rect x="25" y="11" width="20" height="4" rx="2" fill="#241A33" />
        <rect className={styles.battery} x="12" y="24" width="46" height="84" rx="4" fill="#C042E8" stroke="#241A33" strokeWidth="2" />
        <path d="M14 66h42" stroke="#241A33" strokeWidth="1.5" strokeDasharray="3 4" opacity=".35" />
      </svg>
      <p>
        Entraîner le {c.label} coûte{' '}
        <b>
          {train >= 1.5 ? `${formatNumber(train, { sig: 2 })} charges` : formatPercent(train)}
        </b>{' '}
        {train >= 1.5 ? 'complètes' : "d'une charge"} de smartphone. Une fois entraîné, il répond pour <b>{formatPercent(infer)}</b>.
        <small>{phone.source}</small>
      </p>
    </div>
  );
}

function TrainVsInfer({ curves }: { curves: Curve[] }) {
  const { results, unit } = useArena();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const reduced = useReducedMotionPref();
  const vals = curves.flatMap((c) => [c.fixed, c.per]).filter((v) => v > 0);
  const dom = decadeDomain(Math.min(...vals), Math.max(...vals), unit);
  const show = inView || reduced;
  return (
    <div ref={ref} className={styles.tvi}>
      <h3>Une fois contre mille fois</h3>
      {curves.map((c, ci) => {
        const p = c.run.params.pinn;
        return (
          <div key={c.id} className={styles.net}>
            <div className={styles.netHead}>
              <MethodBadge algo="algo3" size={30} still seed={`tvi-${c.id}`} />
              <strong>{variantLabel(results, 'algo3', c.run.variant)}</strong>
              {p && <span className={styles.netMeta}>{formatInt(p.parameters)} paramètres</span>}
            </div>
            {[
              { label: 'Entraînement', v: c.fixed, lite: false },
              { label: 'Une évaluation', v: c.per, lite: true },
            ].map((b, bi) => {
              const f = Math.max(0.03, logFrac(b.v, dom));
              return (
                <div key={b.label} className={styles.bar}>
                  <span className={styles.barLabel}>{b.label}</span>
                  <svg className={styles.barSvg} viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden>
                    <defs>{b.lite && <HatchPattern id={`tvi-h-${ci}`} color="#C042E8" />}</defs>
                    <motion.rect
                      x="1"
                      y="2"
                      height="16"
                      rx="4"
                      fill={b.lite ? `url(#tvi-h-${ci})` : '#C042E8'}
                      stroke="#241A33"
                      strokeWidth="2.5"
                      vectorEffect="non-scaling-stroke"
                      initial={false}
                      animate={{ width: show ? f * 98 : 0 }}
                      transition={{ duration: d.data, ease: easeOut, delay: reduced ? 0 : 0.2 + ci * 0.14 + bi * 0.14 }}
                    />
                  </svg>
                  <span className={styles.barVal}>{formatValue(unit, b.v)}</span>
                </div>
              );
            })}
            <p className={styles.ratio}>
              1 entraînement = <b>{formatInt(c.fixed / c.per)}</b> évaluations
            </p>
          </div>
        );
      })}
    </div>
  );
}
