/**
 * Rangée « Entraînement » (DESIGN §7.5), PINN uniquement : perte (log y) et aire
 * d'énergie cumulée (rampe thermique, axe droit) sur les mêmes itérations.
 * Curseur d'itération : « énergie dépensée jusqu'ici ». Le contrat ne contient
 * pas d'instantané du champ par itération : la visionneuse garde le champ final.
 */
import { useId, useMemo, useRef, useState } from 'react';
import { motion, useInView } from 'motion/react';
import { scaleLinear, scaleLog } from 'd3-scale';
import { area, curveMonotoneX, line } from 'd3-shape';
import {
  NBSP,
  TOOL_LABEL,
  energyJ,
  energyParts,
  formatNumber,
  findRunById,
  formatDuration,
  formatEnergy,
  formatInt,
  formatPercent,
  formatSci,
  trainingForRun,
  type ResultsFile,
  type Run,
  type TrainingCurve,
  type TrainingFile,
} from '../../data';
import { ALGO_META, runShortLabel } from '../../lib/algos';
import { Bubble, MethodBadge } from '../../components';
import { easeOut } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { useWidth } from './hooks';
import styles from './Training.module.css';

interface Item {
  run: Run;
  curve: TrainingCurve;
  side: 'A' | 'B' | null;
}

/**
 * La courbe cumulée vient d'UNE répétition tracée ; on la remet à l'échelle
 * pour que son dernier point égale la médiane publiée du run (même
 * instrument). Sinon le lecteur verrait deux totaux différents (courbe vs
 * fiche du run) pour le même entraînement.
 */
function normalizeCurve(curve: TrainingCurve, trainRun: Run | undefined): TrainingCurve {
  const last = curve.points[curve.points.length - 1];
  const target = trainRun ? energyJ(trainRun, curve.energyTool) : null;
  if (!last || !(last.energyJ > 0) || target == null || !(target > 0)) return curve;
  const f = target / last.energyJ;
  if (Math.abs(f - 1) < 1e-9) return curve;
  return { ...curve, points: curve.points.map((p) => ({ ...p, energyJ: p.energyJ * f })) };
}

export function trainingItems(training: TrainingFile, runs: (Run | null)[], results?: ResultsFile): Item[] {
  const items: Item[] = [];
  const seen = new Set<string>();
  runs.forEach((run, k) => {
    if (!run || run.algo !== 'algo3') return;
    const curve = trainingForRun(training, run);
    const trainRun = curve ? (run.id === curve.runId ? run : results ? findRunById(results, curve.runId) : undefined) : undefined;
    if (!curve || seen.has(curve.runId)) return;
    seen.add(curve.runId);
    items.push({ run, curve: normalizeCurve(curve, trainRun), side: runs[1] ? (k ? 'B' : 'A') : null });
  });
  return items;
}

export function Training({ results, items }: { results: ResultsFile; items: Item[] }) {
  const reduced = useReducedMotionPref();
  const gid = useId().replace(/:/g, '');
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, { once: true, amount: 0.35 });
  const maxIt = Math.max(...items.map((i) => i.curve.points[i.curve.points.length - 1].iter));
  const [cursor, setCursor] = useState<number | null>(null);
  const it = cursor ?? maxIt;
  const drag = useRef(false);

  const W = useWidth(box, 960);
  const narrow = W < 600;
  const H = narrow ? 280 : 360;
  const m = narrow ? { l: 62, r: 66, t: 40, b: 40 } : { l: 84, r: 96, t: 44, b: 44 };
  const x = scaleLinear().domain([0, maxIt]).range([m.l, W - m.r]);
  const losses = items.flatMap((i) => i.curve.points.map((p) => p.loss)).filter((v) => v > 0);
  const yL = scaleLog()
    .domain([Math.min(...losses) / 1.5, Math.max(...losses) * 1.5])
    .range([H - m.b, m.t]);
  const eMax = Math.max(...items.map((i) => i.curve.points[i.curve.points.length - 1].energyJ));
  const yEwh = scaleLinear().domain([0, (eMax * 1.05) / 3600]).range([H - m.b, m.t]).nice(4);
  const yE = (joules: number) => yEwh(joules / 3600);
  const eTicksWh = yEwh.ticks(4);
  const step = eTicksWh[1] ?? eTicksWh[0] ?? 1;
  const eUnit = energyParts(step * 3600).unit;
  const eUnitF = energyParts(step * 3600).value / step;
  const eTickLabel = (wh: number) => (wh === 0 ? '0' : `${formatNumber(wh * eUnitF, { sig: 4 })}${NBSP}${eUnit}`);
  const thr = results.problem.validityThreshold;

  const paths = useMemo(
    () =>
      items.map((i) => {
        const pts = i.curve.points;
        const lossD = line<(typeof pts)[number]>()
          .x((p) => x(p.iter))
          .y((p) => yL(Math.max(p.loss, 1e-12)))
          .curve(curveMonotoneX)(pts)!;
        const areaD = area<(typeof pts)[number]>()
          .x((p) => x(p.iter))
          .y0(H - m.b)
          .y1((p) => yE(p.energyJ))
          .curve(curveMonotoneX)(pts)!;
        const pass = pts.find((p) => p.errorL2Rel != null && p.errorL2Rel < thr);
        return { ...i, lossD, areaD, pass };
      }),
    [items, maxIt, eMax, W, H], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const at = (c: TrainingCurve, iter: number) => {
    const pts = c.points;
    const last = pts[pts.length - 1];
    if (iter >= last.iter) return { ...last, done: true };
    let k = 0;
    while (k < pts.length - 2 && pts[k + 1].iter < iter) k++;
    const a = pts[k];
    const b = pts[k + 1];
    const w = (iter - a.iter) / (b.iter - a.iter || 1);
    const lerp = (u: number, v: number) => u + (v - u) * w;
    return {
      iter,
      loss: Math.exp(lerp(Math.log(a.loss), Math.log(b.loss))),
      energyJ: lerp(a.energyJ, b.energyJ),
      timeS: lerp(a.timeS, b.timeS),
      done: false,
    };
  };

  const fromEvent = (clientX: number) => {
    const svg = box.current?.querySelector('svg');
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    setCursor(Math.round(Math.min(Math.max(x.invert(px), 0), maxIt)));
  };

  const drawT = reduced ? { duration: 0 } : { duration: 1.6, ease: easeOut };
  const lead = items[0];
  const lp = at(lead.curve, it);
  const leadTotal = lead.curve.points[lead.curve.points.length - 1];
  const charX = x(Math.min(it, leadTotal.iter));
  const charY = yL(lp.loss);
  const flip = charX > W - 260;

  return (
    <div className={styles.wrap}>
      <div ref={box} className={styles.chart}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={styles.svg}
          role="slider"
          tabIndex={0}
          aria-label="Itération d’entraînement"
          aria-valuemin={0}
          aria-valuemax={maxIt}
          aria-valuenow={it}
          aria-valuetext={`itération ${formatInt(it)} : ${formatEnergy(lp.energyJ)} dépensés`}
          onPointerDown={(e) => {
            drag.current = true;
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            fromEvent(e.clientX);
          }}
          onPointerMove={(e) => {
            if (drag.current || e.pointerType === 'mouse') fromEvent(e.clientX);
          }}
          onPointerUp={() => (drag.current = false)}
          onKeyDown={(e) => {
            const st = Math.max(1, Math.round(maxIt / 50));
            if (e.key === 'ArrowRight') setCursor(Math.min(maxIt, it + st));
            else if (e.key === 'ArrowLeft') setCursor(Math.max(0, it - st));
            else if (e.key === 'End') setCursor(null);
            else if (e.key === 'Home') setCursor(0);
            else return;
            e.preventDefault();
          }}
        >
          <defs>
            <clipPath id={`reveal-${gid}`}>
              <motion.rect x={0} y={0} height={H} initial={{ width: reduced ? W : 0 }} animate={{ width: inView || reduced ? W : 0 }} transition={drawT} />
            </clipPath>
          </defs>

          {eTicksWh.map((v) => (
            <g key={`e${v}`}>
              <line x1={m.l} x2={W - m.r} y1={yEwh(v)} y2={yEwh(v)} className={styles.grid} />
              <text x={W - m.r + 10} y={yEwh(v) + 5} className={styles.tick}>
                {eTickLabel(v)}
              </text>
            </g>
          ))}
          {yL
            .ticks(4)
            .filter((v) => Number.isInteger(Math.log10(v)))
            .map((v) => (
              <text key={`l${v}`} x={m.l - 10} y={yL(v) + 5} textAnchor="end" className={styles.tick}>
                {formatSci(v, 1)}
              </text>
            ))}
          {x.ticks(narrow ? 3 : 6).map((v) => (
            <text key={`x${v}`} x={x(v)} y={H - m.b + 26} textAnchor="middle" className={styles.tick}>
              {formatInt(v)}
            </text>
          ))}
          <text x={m.l - 10} y={m.t - 18} textAnchor="start" className={styles.axisL}>
            perte (échelle log)
          </text>
          <text x={W - 4} y={m.t - 18} textAnchor="end" className={styles.axisE}>
            énergie dépensée
          </text>
          <text x={W - m.r} y={H - 4} textAnchor="end" className={styles.tick}>
            itérations
          </text>

          <g clipPath={`url(#reveal-${gid})`}>
            {paths.map((p, k) => (
              <path key={`a${p.curve.runId}`} d={p.areaD} className={styles.area} strokeDasharray={k ? '8 6' : undefined} />
            ))}
          </g>
          {paths.map((p, k) => (
            <motion.path
              key={`l${p.curve.runId}`}
              d={p.lossD}
              fill="none"
              stroke={ALGO_META.algo3.color}
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={k ? '10 8' : undefined}
              initial={{ pathLength: reduced ? 1 : 0 }}
              animate={{ pathLength: inView || reduced ? 1 : 0 }}
              transition={drawT}
            />
          ))}
          {paths.map((p) =>
            p.pass ? (
              <g key={`p${p.curve.runId}`} className={styles.pass}>
                <line x1={x(p.pass.iter)} x2={x(p.pass.iter)} y1={m.t} y2={H - m.b} />
                <text x={x(p.pass.iter) + 10} y={H - m.b - 14}>
                  {p.side ? `${p.side} : ` : ''}sous {formatPercent(thr, 2)} dès l’it. {formatInt(p.pass.iter)}
                </text>
              </g>
            ) : (
              <g key={`p${p.curve.runId}`} className={styles.fail}>
                <text x={W - m.r - 8} y={H - m.b - 14} textAnchor="end">
                  {p.side ? `${p.side} : ` : ''}jamais sous {formatPercent(thr, 2)} : recalé
                </text>
              </g>
            ),
          )}
          <g transform={`translate(${charX} 0)`}>
            <line x1={0} x2={0} y1={m.t} y2={H - m.b} className={styles.cursorLine} />
            {items.map((i) => {
              const p = at(i.curve, it);
              return <circle key={i.curve.runId} cy={yE(p.energyJ)} r={7} className={styles.eDot} />;
            })}
          </g>
        </svg>
        <div className={styles.char} style={{ transform: `translate(${charX}px, ${charY}px)` }} aria-hidden>
          <span className={styles.charInner} style={{ rotate: `${Math.max(-14, Math.min(14, (lp.loss > 0 ? Math.log10(lp.loss) : 0) * 3))}deg` }}>
            <MethodBadge algo="algo3" size={46} mood={lp.done ? 'smile' : 'o'} seed="train-char" />
          </span>
          <Bubble tail={flip ? 'bottom-right' : 'bottom-left'} className={styles.bubble} style={flip ? { right: 18, left: 'auto' } : undefined}>
            déjà {formatEnergy(lp.energyJ)} dépensés
          </Bubble>
        </div>
      </div>

      <div className={styles.readout}>
        {items.map((i) => {
          const p = at(i.curve, it);
          const total = i.curve.points[i.curve.points.length - 1];
          return (
            <p key={i.curve.runId}>
              {i.side ? <b>{i.side} : </b> : null}
              {i.curve.label}, itération <b className="u-num">{formatInt(Math.min(it, total.iter))}</b> : perte {formatSci(p.loss, 2)},{' '}
              <b className="u-num">{formatEnergy(p.energyJ)}</b> dépensés en {formatDuration(p.timeS)} ({formatPercent(p.energyJ / (total.energyJ || 1), 2)} du
              total selon {TOOL_LABEL[i.curve.energyTool]}).
            </p>
          );
        })}
        {items.map((i) => {
          const p = i.run.params.pinn;
          if (!p) return null;
          return (
            <p key={`a${i.curve.runId}`} className={styles.dim}>
              {i.side ? `${i.side} : ` : ''}
              {runShortLabel(results, i.run)}, {p.hiddenLayers.join(' × ')} neurones ({p.activation}), {formatInt(p.parameters)} paramètres, {formatInt(p.iterations)} itérations{' '}
              {p.optimizer}, {formatInt(p.collocationPoints)} points de collocation.
            </p>
          );
        })}
      </div>
    </div>
  );
}
