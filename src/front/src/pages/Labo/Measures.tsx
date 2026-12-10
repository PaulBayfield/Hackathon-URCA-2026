/**
 * Rangée « Mesures » (DESIGN §7.3 « Mesures ») sur papier : les 5 essais par
 * instrument (CodeCarbon = disque plein, Joule = disque creux, médiane en trait
 * d'encre), où part l'énergie (barres empilées à 100 % : la FORME distingue les
 * composants, pas seulement la couleur) et la puissance en phrases.
 */
import { useMemo, useRef, useState } from 'react';
import { motion, useInView } from 'motion/react';
import { scaleLinear, scaleLog } from 'd3-scale';
import {
  ccIsFlat,
  TOOL_LABEL,
  components,
  energyJ,
  energyRepetitions,
  formatEnergy,
  formatPercent,
  formatPower,
  meanPowerW,
  type ResultsFile,
  type Run,
  type Tool,
} from '../../data';
import { ChartTooltip, HandNote, InstrumentMark } from '../../components';
import { ALGO_META, runShortLabel } from '../../lib/algos';
import { easeOut, springSoft, staggerDelay } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { useWidth } from './hooks';
import styles from './Measures.module.css';

const TOOLS: Tool[] = ['codecarbon', 'jouleProfiler'];
const INK = '#241A33';
const PAPER = '#FFF9F2';

export function Measures({ results, runs }: { results: ResultsFile; runs: Run[] }) {
  return (
    <section className={styles.row} aria-labelledby="labo-mesures">
      <header className={styles.head}>
        <h2 id="labo-mesures">Ce que les wattmètres ont vu</h2>
        <p className="u-lede">
          Chaque calcul a été mesuré cinq fois par deux instruments. Valeurs nettes (repos soustrait), ramenées à une
          exécution.
        </p>
      </header>
      <div className={styles.grid}>
        <div className={styles.block}>
          <h3>Cinq essais, deux instruments</h3>
          <Repetitions results={results} runs={runs} />
          <Power results={results} runs={runs} />
        </div>
        <div className={styles.block}>
          <h3>Où part l’énergie</h3>
          <Components results={results} runs={runs} />
        </div>
      </div>
    </section>
  );
}

/* ---- Répétitions ------------------------------------------------------ */

function Repetitions({ results, runs }: { results: ResultsFile; runs: Run[] }) {
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, { once: true, amount: 0.3 });
  const reduced = useReducedMotionPref();
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const W = Math.max(300, useWidth(box, 640));
  const narrow = W < 520;
  const rows = useMemo(
    () =>
      runs.flatMap((run) =>
        TOOLS.map((tool) => ({ run, tool, values: energyRepetitions(run, tool), median: energyJ(run, tool) })).filter(
          (r) => r.values.length && r.median != null,
        ),
      ),
    [runs],
  );
  const all = rows.flatMap((r) => r.values);
  if (!all.length) return <p className={styles.empty}>Aucune répétition publiée pour ce run.</p>;
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const m = { l: narrow ? 118 : 170, r: 34 };
  const rowH = 62;
  const top = 18;
  const H = top + rows.length * rowH + 34;
  const useLog = runs.length > 1 && hi / lo > 3;
  // Échelle log « ronde » en wattheures : décades qui encadrent toutes les valeurs.
  const logDom: [number, number] = [10 ** Math.floor(Math.log10(lo / 3600)) * 3600, 10 ** Math.ceil(Math.log10(hi / 3600)) * 3600];
  if (logDom[1] / logDom[0] < 10) logDom[1] = logDom[0] * 10;
  const x = useLog
    ? scaleLog().domain(logDom).range([m.l, W - m.r])
    : scaleLinear()
        .domain([lo - (hi - lo) * 0.2 - 1e-12, hi + (hi - lo) * 0.2 + 1e-12])
        .range([m.l, W - m.r])
        .nice(4);
  const ticks = useLog ? decades(logDom, narrow ? 4 : 6) : x.ticks(narrow ? 3 : 4);
  const spread = Math.max(...rows.map((r) => (Math.max(...r.values) - Math.min(...r.values)) / 2 / r.median!));
  const play = inView || reduced;

  return (
    <div ref={box} className={styles.chartBox}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className={styles.svg}
        role="img"
        aria-label={`Énergie de chaque essai, par instrument. L’écart entre essais reste sous ±${formatPercent(spread)}.`}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={top - 6} y2={H - 30} className={styles.gridLine} />
            <text x={x(v) > W - 44 ? W - 2 : x(v)} y={H - 8} textAnchor={x(v) > W - 44 ? 'end' : 'middle'} className={styles.tick}>
              {formatEnergy(v, 2)}
            </text>
          </g>
        ))}
        {rows.map((r, k) => {
          const y = top + k * rowH + rowH / 2;
          const color = ALGO_META[r.run.algo].color;
          const cc = r.tool === 'codecarbon';
          const mn = Math.min(...r.values);
          const mx = Math.max(...r.values);
          return (
            <g key={`${r.run.id}-${r.tool}`}>
              <text x={0} y={y - 3} className={styles.rowLabel}>
                {runs.length > 1 ? `${r.run === runs[0] ? 'A' : 'B'}, ` : ''}
                {cc ? 'CodeCarbon' : 'Joule'}
              </text>
              <text x={0} y={y + 16} className={styles.rowSub}>
                {narrow ? runShortLabel(results, r.run).split(' ')[0] : runShortLabel(results, r.run)}
              </text>
              <motion.line
                y1={y}
                y2={y}
                stroke={INK}
                strokeWidth={2.5}
                strokeLinecap="round"
                initial={false}
                animate={{ x1: x(play ? mn : r.median!), x2: x(play ? mx : r.median!) }}
                transition={{ duration: 1.1, ease: easeOut }}
              />
              <motion.line
                y1={y - 17}
                y2={y + 17}
                stroke={INK}
                strokeWidth={3}
                strokeLinecap="round"
                initial={false}
                animate={{ x1: x(r.median!), x2: x(r.median!), opacity: play ? 1 : 0 }}
                transition={{ duration: 1.1, ease: easeOut }}
              />
              {r.values.map((v, i) => (
                <motion.g
                  key={i}
                  initial={reduced ? false : { x: x(r.median!), opacity: 0 }}
                  animate={play ? { x: x(v), opacity: 1 } : { x: x(r.median!), opacity: 0 }}
                  transition={{ ...springSoft, delay: play && !reduced ? staggerDelay(i) + k * 0.1 : 0 }}
                  onPointerEnter={(e) => {
                    const rect = box.current?.getBoundingClientRect();
                    if (!rect) return;
                    setHover({ x: e.clientX - rect.left, y: e.clientY - rect.top - 12, text: `${TOOL_LABEL[r.tool]}, essai ${i + 1} : ${formatEnergy(v)}` });
                  }}
                >
                  {cc ? (
                    <circle cx={0} cy={y} r={9} fill={color} stroke={INK} strokeWidth={2.5} />
                  ) : (
                    <>
                      <circle cx={0} cy={y} r={9.5} fill="none" stroke={INK} strokeWidth={1.5} />
                      <circle cx={0} cy={y} r={7.5} fill={PAPER} stroke={color} strokeWidth={3} />
                    </>
                  )}
                </motion.g>
              ))}
            </g>
          );
        })}
      </svg>
      {hover && (
        <ChartTooltip x={hover.x} y={hover.y} visible>
          {hover.text}
        </ChartTooltip>
      )}
      <div className={styles.under}>
        <HandNote arrow="up" tone="red" size="md" tilt={-2} decorative>
          l’écart entre essais : ±{formatPercent(spread)}
        </HandNote>
        <p className={styles.note}>
          Trait vertical : la médiane retenue.{useLog ? ' Échelle logarithmique commune à A et B.' : ''}
        </p>
      </div>
    </div>
  );
}

/** Décades (en Wh, exprimées en J) du domaine ; une sur deux s'il y en a trop. */
function decades([lo, hi]: [number, number], max: number): number[] {
  const out: number[] = [];
  const e0 = Math.round(Math.log10(lo / 3600));
  const e1 = Math.round(Math.log10(hi / 3600));
  const step = e1 - e0 + 1 > max ? 2 : 1;
  for (let e = e0; e <= e1; e += step) out.push(10 ** e * 3600);
  if (out[out.length - 1] < hi * 0.999) out.push(hi);
  return out;
}

/* ---- Composants -------------------------------------------------------- */

type Fill = 'solid' | 'hatch' | 'dots' | 'idle';
const SEG: Record<string, { label: string; fill: Fill; tip?: string }> = {
  cpu: { label: 'CPU', fill: 'solid' },
  ram: { label: 'RAM', fill: 'hatch', tip: 'modélisée d’après la taille de la RAM, pas mesurée' },
  gpu: { label: 'GPU', fill: 'dots' },
  package: { label: 'Processeur', fill: 'solid' },
  dram: { label: 'Mémoire', fill: 'hatch' },
  cpuIdle: { label: 'Repos', fill: 'idle', tip: 'consommation au repos, soustraite du net' },
  ramRaw: { label: 'RAM', fill: 'hatch', tip: 'modélisée, entièrement retirée avec le repos' },
};

function Components({ results, runs }: { results: ResultsFile; runs: Run[] }) {
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, { once: true, amount: 0.3 });
  const reduced = useReducedMotionPref();
  const play = inView || reduced;
  const bars = runs.flatMap((run) =>
    TOOLS.filter((t) => run.energy[t]).map((tool) => {
      const total = energyJ(run, tool) ?? 0;
      const comps = components(run, tool);
      const get = (id: string) => comps.find((c) => c.id === id);
      const c = run.energy.codecarbon?.components;
      let raw = false;
      let segs: { id: string; j: number }[];
      if (tool === 'codecarbon' && c && ccIsFlat(run)) {
        raw = true;
        const cpuNet = c.cpu?.netJ.median ?? 0;
        const idle = Math.max(0, (c.cpu?.rawJ?.median ?? cpuNet) - cpuNet);
        segs = [
          { id: 'cpu', j: cpuNet },
          { id: 'cpuIdle', j: idle },
          { id: 'ramRaw', j: c.ram?.rawJ?.median ?? 0 },
        ];
      } else if (tool === 'codecarbon') segs = (['cpu', 'ram', 'gpu'] as const).map((id) => ({ id, j: get(id)?.j ?? 0 }));
      else segs = (['package', 'dram'] as const).map((id) => ({ id, j: get(id)?.j ?? 0 }));
      segs = segs.filter((s) => s.j > 0);
      const sum = segs.reduce((acc, s) => acc + s.j, 0) || 1;
      return { run, tool, total, raw, segs, sum };
    }),
  );
  if (!bars.length) return <p className={styles.empty}>Décomposition non fournie par l’instrument.</p>;
  return (
    <div ref={box} className={styles.bars}>
      {bars.map((b, k) => (
        <div key={`${b.run.id}-${b.tool}`} className={styles.bar}>
          <div className={styles.barHead}>
            <span className={styles.barName}>
              <InstrumentMark tool={b.tool} shape="bar" size={18} color={ALGO_META[b.run.algo].color} />
              {runs.length > 1 ? `${b.run === runs[0] ? 'A' : 'B'}, ` : ''}
              {TOOL_LABEL[b.tool]}
            </span>
            <span className="u-num">{b.raw ? `${formatEnergy(b.sum)} brut, ${formatEnergy(b.total)} net` : formatEnergy(b.total)}</span>
          </div>
          <div className={styles.track} role="img" aria-label={`${TOOL_LABEL[b.tool]} : ${b.segs.map((s) => `${SEG[s.id].label} ${formatPercent(s.j / b.sum)}`).join(', ')}`}>
            <motion.div
              className={styles.stack}
              initial={reduced ? false : { scaleX: 0.02 }}
              animate={{ scaleX: play ? 1 : 0.02 }}
              transition={{ duration: 1.1, ease: easeOut, delay: play && !reduced ? staggerDelay(k, 0.14) : 0 }}
            >
              {b.segs.map((s) => {
                const share = s.j / b.sum;
                return (
                  <span
                    key={s.id}
                    className={styles.seg}
                    data-fill={SEG[s.id].fill}
                    style={{ flexGrow: share }}
                    title={`${SEG[s.id].label} : ${formatEnergy(s.j)}${SEG[s.id].tip ? `, ${SEG[s.id].tip}` : ''}`}
                  >
                    {share > 0.16 && (
                      <span className={styles.segLabel}>
                        {SEG[s.id].label} {formatPercent(share)}
                      </span>
                    )}
                  </span>
                );
              })}
            </motion.div>
          </div>
        </div>
      ))}
      <ul className={styles.legend}>
        {[...new Set(bars.flatMap((b) => b.segs.map((s) => SEG[s.id].fill)))].map((f) => (
          <li key={f}>
            <i className={styles.swatch} data-fill={f} />
            {f === 'solid' ? 'processeur (mesuré)' : f === 'hatch' ? 'mémoire' : f === 'dots' ? 'carte graphique' : 'repos soustrait'}
          </li>
        ))}
      </ul>
      {results.hardware.gpu == null && <p className={styles.note}>Mesures sur processeur seul : la machine n’a pas de carte graphique.</p>}
    </div>
  );
}

/* ---- Puissance --------------------------------------------------------- */

function Power({ runs }: { results: ResultsFile; runs: Run[] }) {
  const lines = runs.flatMap((run, k) =>
    TOOLS.map((tool) => {
      const idle = run.energy[tool]?.idlePowerW;
      const idleW = idle ? Object.values(idle as Record<string, number | null | undefined>).reduce<number>((a, b) => a + (b ?? 0), 0) : null;
      return { run, tool, w: meanPowerW(run, tool), idleW, k };
    }).filter((l) => l.w != null),
  );
  if (!lines.length) return null;
  return (
    <div className={styles.power}>
      <h3>Puissance</h3>
      <ul>
        {lines.map((l) => (
          <li key={`${l.run.id}-${l.tool}`}>
            <InstrumentMark tool={l.tool} size={16} color={ALGO_META[l.run.algo].color} />
            <span>
              {runs.length > 1 ? `${l.k ? 'B' : 'A'}, ` : ''}
              {TOOL_LABEL[l.tool]} : <b className="u-num">{formatPower(l.w!)}</b> au-dessus du repos
              {l.idleW ? <> (repos soustrait : {formatPower(l.idleW)})</> : null}.
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.note}>La courbe de puissance seconde par seconde n’est pas encore dans les données exportées.</p>
    </div>
  );
}
