/**
 * §5.3 « Mesurer l'invisible » (aplat paper, ancre #mesure).
 * Le contrat ne publie pas encore de trace de puissance : au lieu d'un
 * oscilloscope inventé, la machine est branchée à un « wattmètre » qui montre
 * le protocole avec les vraies valeurs du run le plus court : boucler,
 * soustraire le repos, comparer deux instruments (médiane de N essais).
 */
import { useEffect, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import { HandNote, InstrumentLegend, Machine, Reveal, Sticker, Tooltip } from '../../components';
import {
  comparableRuns,
  energyRepetitions,
  formatDuration,
  formatEnergy,
  formatInt,
  formatKWhSci,
  formatNumber,
  formatPower,
  formatRatio,
  instrumentRatio,
  NBSP,
  TOOL_LABEL,
  type ResultsFile,
  type Run,
  type Tool,
} from '../../data';
import { runSentence } from '../../lib/algos';
import { heatFromJoules } from '../../lib/heat';
import { easeOut, springSoft } from '../../lib/motion';
import { subscribeTicker } from '../../lib/ticker';
import { useActiveStep, useInViewport, useNarrow } from './lib/hooks';
import styles from './Measure.module.css';

type Step = 'loop' | 'idle' | 'tools';

function useShortRun(results: ResultsFile) {
  return useMemo(() => {
    const solve = comparableRuns(results).filter((r) => r.phase === 'solve');
    const looped = solve.filter((r) => r.loopCount > 1);
    const byDur = (a: Run, b: Run) => a.durationS.median - b.durationS.median;
    const short = (looped.length ? looped : solve).slice().sort(byDur)[0];
    const long = comparableRuns(results)
      .filter((r) => instrumentRatio(r) != null)
      .sort(byDur)
      .at(-1);
    return { short, long };
  }, [results]);
}

function idleSum(run: Run, tool: Tool): number | null {
  const idle = run.energy[tool]?.idlePowerW;
  if (!idle) return null;
  const parts = tool === 'codecarbon' ? (['cpu', 'ram', 'gpu'] as const) : (['package', 'dram'] as const);
  return parts.reduce((s, k) => s + ((idle as Record<string, number | undefined>)[k] ?? 0), 0);
}

export function Measure({ results, reduced }: { results: ResultsFile; reduced: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const step = useActiveStep<Step>(root, 'loop');
  const { short, long } = useShortRun(results);
  const every = results.protocol.codecarbon.measurePowerSecs || 1;
  const reps = results.protocol.repetitions;

  const head = (
    <div className="u-wrap">
      <Reveal as="h2" className={styles.h2}>
        <span id="measure-title">Mesurer l’invisible</span>
      </Reveal>
      <p className={`u-lede ${styles.lede}`}>
        Un calcul de quelques millisecondes ne fait pas bouger un wattmètre. Alors on ruse, en trois gestes, et on refait
        tout {reps}{NBSP}fois.
      </p>
    </div>
  );

  if (!short) {
    return (
      <section id="mesure" className={`${styles.section} u-field-paper`} aria-labelledby="measure-title">
        {head}
        <div className={`u-wrap ${styles.empty}`}>
          <Machine heat={0.1} size={160} />
          <p>Les mesures n’ont pas encore été publiées : le protocole s’affichera avec elles.</p>
        </div>
      </section>
    );
  }

  const tool: Tool = short.energy.codecarbon ? 'codecarbon' : 'jouleProfiler';
  const net = short.energy[tool]!.totalJ.median;
  const measureWin = short.loopCount * short.durationS.median;
  const idle = idleSum(short, tool);
  const narrow = useNarrow();
  const rig = (st: Step) => {
    const screen = st === 'loop' ? `× ${formatInt(short.loopCount)}` : st === 'idle' ? (idle ? `− ${formatPower(idle)}` : 'repos') : `${reps} essais`;
    const heat = heatFromJoules(net * short.loopCount) * 0.6 + (st === 'tools' ? 0.25 : st === 'idle' ? 0.12 : 0.18);
    return (
      <div className={styles.rig}>
        <div className={styles.machine}>
          <Machine heat={heat} screen={narrow ? undefined : screen} shake={st} size={narrow ? 72 : 280} title={`La machine de mesure : ${screen}`} />
        </div>
        <svg className={styles.wire} viewBox="0 0 120 80" aria-hidden>
          <path d="M4 70C40 74 50 14 116 18" fill="none" stroke="var(--ink)" strokeWidth="6" strokeLinecap="round" />
          <path d="M4 70C40 74 50 14 116 18" fill="none" stroke="var(--sun)" strokeWidth="2.4" strokeDasharray="4 14" strokeLinecap="round" className={styles.wireDash} />
        </svg>
        <Sticker radius={22} shadow={3} className={styles.meter}>
          <p className={styles.meterHead}>
            <strong>Le wattmètre.</strong> Ici : {runSentence(results, short)}.
          </p>
          {st === 'loop' && <LoopPanel run={short} every={every} reduced={reduced} />}
          {st === 'idle' && <IdlePanel run={short} reduced={reduced} />}
          {st === 'tools' && <ToolsPanel results={results} run={short} long={long} reduced={reduced} />}
        </Sticker>
      </div>
    );
  };

  return (
    <section id="mesure" className={`${styles.section} u-field-paper`} aria-labelledby="measure-title">
      {head}
      <div className={`u-wrap ${styles.scroller}`} ref={root}>
        {!narrow && (
          <div className={styles.stageCol}>
            <div className={styles.sticky}>{rig(step)}</div>
          </div>
        )}

        <div className={styles.steps}>
          <article className={styles.step} data-step="loop" data-active={step === 'loop' || undefined}>
            {narrow && <div className={styles.inlineStage}>{rig('loop')}</div>}
            <div className={styles.stepBody}>
              <h3 className={styles.h3}>Boucler</h3>
              <p>
                Le calcul le plus court dure {formatDuration(short.durationS.median)}. CodeCarbon, lui, ne regarde la prise
                que toutes les {formatNumber(every)}{NBSP}s. On enchaîne donc le calcul {formatInt(short.loopCount)}{NBSP}fois
                d’affilée ({formatDuration(measureWin)} de mesure), puis on divise.
              </p>
            </div>
          </article>
          <article className={styles.step} data-step="idle" data-active={step === 'idle' || undefined}>
            {narrow && <div className={styles.inlineStage}>{rig('idle')}</div>}
            <div className={styles.stepBody}>
              <h3 className={styles.h3}>Soustraire le repos</h3>
              <p>
                Même sans rien faire, la machine consomme{idle ? ` environ ${formatPower(idle)}` : ''}. On mesure ce repos à part,
                et on le retire : il ne reste que ce que le calcul a coûté.
              </p>
            </div>
          </article>
          <article className={styles.step} data-step="tools" data-active={step === 'tools' || undefined}>
            {narrow && <div className={styles.inlineStage}>{rig('tools')}</div>}
            <div className={styles.stepBody}>
              <h3 className={styles.h3}>Deux instruments</h3>
              <p>
                CodeCarbon estime à partir de la puissance du processeur. Joule Profiler lit directement les compteurs
                d’énergie du processeur. On garde les deux, et la médiane de {reps}{NBSP}essais.
              </p>
              <InstrumentLegend />
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

/* ---- (a) Boucler ---------------------------------------------------------- */

function LoopPanel({ run, every, reduced }: { run: Run; every: number; reduced: boolean }) {
  const d = run.durationS.median;
  const loops = run.loopCount;
  const win = loops * d;
  const samples = Math.max(0, Math.floor(win / every));
  const narrow = useNarrow();
  const W = narrow ? 330 : 460;
  const x0 = 14;
  const x1 = W - 14;
  const sx = (s: number) => x0 + (s / win) * (x1 - x0);
  const execW = Math.max(3, sx(d) - x0);
  const box = useRef<SVGSVGElement>(null);
  const cursor = useRef<SVGGElement>(null);
  const fill = useRef<SVGRectElement>(null);
  const dots = useRef<SVGGElement>(null);
  const visible = useInViewport(box);

  useEffect(() => {
    const set = (p: number) => {
      const x = x0 + p * (x1 - x0);
      cursor.current?.setAttribute('transform', `translate(${x.toFixed(1)} 0)`);
      fill.current?.setAttribute('width', String(Math.max(0, x - x0)));
      const kids = dots.current?.children;
      if (kids)
        for (let k = 0; k < kids.length; k++) kids[k].setAttribute('data-on', p >= ((k + 1) * every) / win ? '1' : '0');
    };
    if (reduced || !visible) {
      set(1);
      return;
    }
    const SWEEP = 3.6;
    const PAUSE = 1.2;
    let t = 0;
    return subscribeTicker((dt) => {
      t = (t + dt) % (SWEEP + PAUSE);
      set(Math.min(1, t / SWEEP));
    });
  }, [reduced, visible, every, win, x1]);

  return (
    <figure className={styles.fig}>
      <svg ref={box} viewBox={`0 0 ${W} 218`} className={styles.svg} role="img" aria-label={`Une exécution dure ${formatDuration(d)} ; on la boucle ${loops} fois, soit ${formatDuration(win)} de mesure et ${samples} relevés CodeCarbon.`}>
        <text x={x0} y={20} className={styles.t}>
          1 calcul : {formatDuration(d)}
        </text>
        <rect x={x0} y={30} width={execW} height={22} rx={6} className={styles.exec} />
        <text x={x0 + execW + 12} y={46} className={styles.tHand}>
          trop court pour être vu
        </text>

        <text x={x0} y={86} className={styles.t}>
          × {formatInt(loops)} d’affilée : {formatDuration(win)}
        </text>
        <rect x={x0} y={96} width={x1 - x0} height={30} rx={10} className={styles.band} />
        <rect ref={fill} x={x0} y={96} width={0} height={30} rx={10} className={styles.bandFill} />
        {execW >= 6 &&
          Array.from({ length: Math.min(loops - 1, 200) }, (_, k) => (
            <line key={k} x1={x0 + (k + 1) * execW} x2={x0 + (k + 1) * execW} y1={100} y2={122} className={styles.sep} />
          ))}
        <rect x={x0} y={96} width={x1 - x0} height={30} rx={10} className={styles.bandStroke} />

        <g ref={dots}>
          {Array.from({ length: Math.min(samples, 60) }, (_, k) => (
            <circle key={k} cx={sx((k + 1) * every)} cy={152} r={7} className={styles.sample} data-on="0" />
          ))}
        </g>
        <text x={x0} y={184} className={styles.t}>
          {narrow ? <>{samples} relevés CodeCarbon</> : <>{samples} relevés CodeCarbon (un toutes les {formatNumber(every)}{NBSP}s)</>}
        </text>
        <text x={x0} y={208} className={styles.tSoft}>
          {narrow ? <>Mesure ÷ {formatInt(loops)} = un calcul</> : <>Énergie mesurée ÷ {formatInt(loops)} = énergie d’un calcul</>}
        </text>
        <g ref={cursor}>
          <line y1={90} y2={162} className={styles.cursor} />
        </g>
      </svg>
    </figure>
  );
}

/* ---- (b) Soustraire le repos ---------------------------------------------- */

function IdlePanel({ run, reduced }: { run: Run; reduced: boolean }) {
  const rows = (['codecarbon', 'jouleProfiler'] as Tool[])
    .map((tool) => {
      const m = run.energy[tool];
      if (!m) return null;
      const net = m.totalJ.median;
      const raw = m.rawTotalJ?.median ?? null;
      return { tool, net, raw, idle: raw != null ? Math.max(0, raw - net) : null };
    })
    .filter((r): r is NonNullable<typeof r> => r != null);
  const max = Math.max(...rows.map((r) => r.raw ?? r.net));
  const narrow = useNarrow();
  const W = narrow ? 330 : 460;
  const x0 = 14;
  const span = W - 28;
  const t = (delay: number) => (reduced ? { duration: 0 } : { duration: 1.1, ease: easeOut, delay });
  return (
    <figure className={styles.fig}>
      <svg viewBox={`0 0 ${W} 214`} className={styles.svg} role="img" aria-label={rows.map((r) => `${TOOL_LABEL[r.tool]} : ${formatEnergy(r.net)} nets${r.raw != null ? ` sur ${formatEnergy(r.raw)} bruts` : ''}`).join(' ; ')}>
        <defs>
          <pattern id="recit-idle-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <rect width="9" height="9" fill="var(--paper)" />
            <rect width="4" height="9" fill="var(--ink)" opacity=".18" />
          </pattern>
        </defs>
        {rows.map((r, i) => {
          const y = 26 + i * 96;
          const wNet = (r.net / max) * span;
          const wIdle = r.idle != null ? (r.idle / max) * span : 0;
          const hollow = r.tool === 'jouleProfiler';
          return (
            <g key={r.tool}>
              <text x={x0} y={y} className={styles.t}>
                {TOOL_LABEL[r.tool]}
              </text>
              <motion.rect
                x={x0 + wNet}
                y={y + 10}
                height={30}
                rx={10}
                fill="url(#recit-idle-hatch)"
                stroke="var(--ink)"
                strokeWidth={3}
                strokeDasharray="6 5"
                initial={reduced ? false : { width: 0, opacity: 0 }}
                animate={{ width: Math.max(0, wIdle), opacity: 1 }}
                transition={t(0.5 + i * 0.14)}
              />
              <motion.rect
                x={x0}
                y={y + 10}
                height={30}
                rx={10}
                className={hollow ? styles.netHollow : styles.net}
                initial={reduced ? false : { width: 0 }}
                animate={{ width: wNet }}
                transition={t(i * 0.14)}
              />
              <text x={x0} y={y + 62} className={styles.tSoft}>
                <tspan className={styles.tStrong}>{formatEnergy(r.net)}</tspan> pour le calcul
                {r.raw != null && !narrow && <>, sur {formatEnergy(r.raw)} au compteur</>}
              </text>
            </g>
          );
        })}
      </svg>
      <HandNote tone="red" arrow="up-left" tilt={-2} size="sm" className={styles.idleNote}>
        hachures : le repos, soustrait
      </HandNote>
    </figure>
  );
}

/* ---- (c) Deux instruments ------------------------------------------------- */

function ToolsPanel({ results, run, long, reduced }: { results: ResultsFile; run: Run; long?: Run; reduced: boolean }) {
  const tools = (['codecarbon', 'jouleProfiler'] as Tool[]).filter((t) => run.energy[t]);
  const all = tools.flatMap((t) => energyRepetitions(run, t));
  const lo = Math.min(...all) * 0.92;
  const hi = Math.max(...all) * 1.05;
  const W = useNarrow() ? 330 : 460;
  const x0 = 24;
  const x1 = W - 24;
  const px = (j: number) => x0 + ((j - lo) / (hi - lo || 1)) * (x1 - x0);
  const ratio = instrumentRatio(run);
  const ratioLong = long && long.id !== run.id ? instrumentRatio(long) : null;
  return (
    <figure className={styles.fig}>
      <svg viewBox={`0 0 ${W} 168`} className={styles.svg} role="img" aria-label={`${run.repetitions} répétitions par instrument ; trait : la médiane retenue.`}>
        {tools.map((t, row) => {
          const reps = energyRepetitions(run, t);
          const med = run.energy[t]!.totalJ.median;
          const y = 34 + row * 70;
          const hollow = t === 'jouleProfiler';
          return (
            <g key={t}>
              <text x={x0} y={y - 12} className={styles.t}>
                {TOOL_LABEL[t]} : médiane {formatEnergy(med)}
              </text>
              <line x1={x0} x2={x1} y1={y + 14} y2={y + 14} className={styles.track} />
              {reps.map((j, k) => (
                <motion.circle
                  key={k}
                  cy={y + 14}
                  r={9}
                  className={hollow ? styles.repHollow : styles.rep}
                  initial={reduced ? false : { cx: px(med), opacity: 0 }}
                  animate={{ cx: px(j), opacity: 1 }}
                  transition={reduced ? { duration: 0 } : { ...springSoft, delay: 0.1 + (row * 5 + k) * 0.06 }}
                />
              ))}
              <line x1={px(med)} x2={px(med)} y1={y - 2} y2={y + 30} className={styles.median} />
            </g>
          );
        })}
      </svg>
      {ratio != null && (
        <p className={styles.ratio}>
          <Tooltip content={<>Énergie médiane CodeCarbon ÷ Joule Profiler, {runSentence(results, run)}.<small>{formatKWhSci(run.energy.codecarbon?.totalJ.median ?? 0)} contre {formatKWhSci(run.energy.jouleProfiler?.totalJ.median ?? 0)}</small></>}>
            <span tabIndex={0} className="u-num-big">
              {formatRatio(ratio, 2)}
            </span>
          </Tooltip>
          <span>
            CodeCarbon / Joule Profiler ici
            {ratioLong != null && long && <>, et {formatRatio(ratioLong, 2)} sur le calcul le plus long ({formatDuration(long.durationS.median)})</>}
          </span>
        </p>
      )}
    </figure>
  );
}
