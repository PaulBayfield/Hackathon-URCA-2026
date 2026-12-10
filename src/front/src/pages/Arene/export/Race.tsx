/**
 * La course (DESIGN v2 §5.4, §7.2 §6.2) : le moment orchestré de l'Arène.
 * Chaque personnage court dans son couloir à une vitesse ∝ 1 / durée mesurée
 * (temps compressé : le plus lent met `maxSeconds`). Il porte dans le dos une
 * flamme qui grossit avec l'énergie dépensée, et souffle des bouffées ∝ puissance.
 * Avant le départ : « Place ton pari ». À l'arrivée : podium sur ressort, gerbe
 * de cellules, rapport d'énergie, pari commenté à la main.
 *
 *   import { Race } from '../Arene/export';
 *   <Race results={results} lanes={[{ run: naive }, { run: lu }]} tool="codecarbon" />
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useInView } from 'motion/react';
import {
  Button,
  Flame,
  HandNote,
  Machine,
  MethodBadge,
  MethodCharacter,
  Stamp,
  TextLink,
  emberRateFromPower,
  flameScale,
  usePuffs,
  useMeterAdd,
} from '../../../components';
import {
  TOOL_LABEL,
  anyEnergyJ,
  co2G,
  energyJ,
  formatCO2,
  formatDuration,
  formatEnergy,
  formatPercent,
  formatPower,
  formatRatio,
  isValid,
  meanPowerW,
  type ResultsFile,
  type Run,
  type Tool,
} from '../../../data';
import { ALGO_META, runShortLabel, variantLabel } from '../../../lib/algos';
import { colU, heatFromJoules } from '../../../lib/heat';
import { easeOut, springPop } from '../../../lib/motion';
import { useReducedMotionPref } from '../../../lib/motionPreference';
import { subscribeTicker } from '../../../lib/ticker';
import styles from './Race.module.css';

export interface RaceLane {
  run: Run;
  /** Libellé du couloir (défaut : libellé de la variante). */
  label?: ReactNode;
  /** Sous-titre (ex. « résoudre le système à chaque pas »). */
  sub?: ReactNode;
}

export interface RaceProps {
  results: ResultsFile;
  lanes: RaceLane[];
  /** Instrument du rapport et des compteurs. */
  tool?: Tool;
  /** @deprecated v1 — sans effet (v2 : un seul instrument à la fois). */
  secondTool?: Tool | null;
  unit?: 'energy' | 'co2';
  /** Durée d'affichage du couloir le plus lent (s). */
  maxSeconds?: number;
  /** Départ automatique à l'entrée dans le viewport (sans pari). */
  autoStart?: boolean;
  /** « Place ton pari » avant le départ (défaut : oui, sauf autoStart). */
  bet?: boolean;
  /** Mention sous le rapport (ex. « n 128 · nt 400 »). */
  caption?: ReactNode;
  /** Clé qui remet la course au départ quand elle change (config, instrument). */
  resetKey?: string;
}

type Phase = 'idle' | 'running' | 'done';

const valueOf = (results: ResultsFile, run: Run, tool: Tool, unit: 'energy' | 'co2') =>
  unit === 'energy' ? energyJ(run, tool) : co2G(results, run, tool);
const fmt = (unit: 'energy' | 'co2', v: number) => (unit === 'energy' ? formatEnergy(v) : formatCO2(v));

export function Race({
  results,
  lanes,
  tool = 'codecarbon',
  unit = 'energy',
  maxSeconds = 8,
  autoStart = false,
  bet: withBet = !autoStart,
  caption,
  resetKey,
}: RaceProps) {
  const reduced = useReducedMotionPref();
  const addToMeter = useMeterAdd();
  const root = useRef<HTMLDivElement>(null);
  const inView = useInView(root, { once: true, amount: 0.3 });
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [bet, setBet] = useState<string | null>(null);
  const [runId, setRunId] = useState(0);
  const elapsedRef = useRef(0);

  const invalid = lanes.find((l) => !l.run.validation.valid || !isValid(l.run));
  const maxDur = Math.max(...lanes.map((l) => l.run.durationS.median));
  const scale = maxDur > 0 ? maxSeconds / maxDur : 1; // s affichées par s réelle
  const energies = lanes.map((l) => valueOf(results, l.run, tool, unit));
  const joules = lanes.map((l) => energyJ(l.run, tool) ?? anyEnergyJ(l.run) ?? 0);

  const ranked = useMemo(
    () =>
      lanes
        .map((l, i) => ({ l, i, e: energies[i] }))
        .filter((x): x is { l: RaceLane; i: number; e: number } => x.e != null)
        .sort((a, b) => a.e - b.e),
    [lanes, energies.join('|')], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const ratio = best && worst && best.e > 0 ? worst.e / best.e : null;

  const finish = useCallback(() => {
    elapsedRef.current = maxSeconds;
    setElapsed(maxSeconds);
    setPhase('done');
    for (const l of lanes) {
      const j = anyEnergyJ(l.run);
      if (j != null) addToMeter(`run:${l.run.id}`, `Course · ${runShortLabel(results, l.run)}`, j, { once: true });
    }
  }, [lanes, maxSeconds, addToMeter, results]);

  const start = useCallback(() => {
    if (invalid) return;
    setRunId((k) => k + 1);
    if (reduced) {
      finish();
      return;
    }
    elapsedRef.current = 0;
    setElapsed(0);
    setPhase('running');
  }, [invalid, reduced, finish]);

  const reset = useCallback(() => {
    elapsedRef.current = 0;
    setElapsed(0);
    setPhase('idle');
  }, []);

  useEffect(() => {
    if (autoStart && inView && phase === 'idle' && runId === 0) start();
  }, [autoStart, inView, phase, runId, start]);

  // Nouvelles données (config, instrument) : retour sur la ligne de départ.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    reset();
    setBet(null);
  }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase !== 'running') return;
    return subscribeTicker((dt) => {
      elapsedRef.current = Math.min(maxSeconds, elapsedRef.current + dt);
      setElapsed(elapsedRef.current);
      if (elapsedRef.current >= maxSeconds) finish();
    });
  }, [phase, maxSeconds, finish]);

  const t = phase === 'done' ? maxSeconds : elapsed;
  const prog = (r: Run) => (phase === 'idle' ? 0 : Math.min(1, r.durationS.median * scale > 0 ? t / (r.durationS.median * scale) : 1));
  const realClock = t / scale;
  const eMax = Math.max(...energies.map((e) => e ?? 0));
  const cumJ = lanes.reduce((a, l, i) => a + joules[i] * prog(l.run), 0);
  const betRight = bet != null && best ? bet === best.l.run.id : null;
  const nameOf = (l: RaceLane) => l.label ?? variantLabel(results, l.run.algo, l.run.variant);

  return (
    <div ref={root} className={styles.race} data-phase={phase} data-cancelled={invalid ? true : undefined}>
      <div className={styles.field}>
        <div className={styles.clock} aria-live="off">
          <span className={styles.clockLabel}>Temps de calcul réel</span>
          <span className={styles.clockNum}>{formatDuration(Math.max(realClock, 0), 3)}</span>
          <HandNote className={styles.scaleNote} size="sm" arrow="left">
            ici, 1 s = {formatDuration(1 / scale, 2)} en vrai
          </HandNote>
        </div>
        <ol className={styles.lanes}>
          {lanes.map((l, i) => (
            <Lane
              key={l.run.id}
              lane={l}
              name={nameOf(l)}
              results={results}
              p={prog(l.run)}
              phase={phase}
              cancelled={!!invalid}
              place={phase === 'done' ? ranked.findIndex((x) => x.i === i) : -1}
              energy={energies[i]}
              eMax={eMax}
              tool={tool}
              unit={unit}
              index={i}
            />
          ))}
        </ol>
      </div>

      <div className={styles.side}>
        <span className={styles.tape} aria-hidden />
        <AnimatePresence mode="wait" initial={false}>
          {invalid ? (
            <motion.div key="cancel" className={styles.panel} {...panelMotion(reduced)}>
              <h3>Course annulée</h3>
              <HandNote tone="red" tilt={-2}>
                {variantLabel(results, invalid.run.algo, invalid.run.variant)}
                {invalid.run.params.pinn ? ` (${invalid.run.params.pinn.iterations.toLocaleString('fr-FR')} itérations)` : ''} ne passe pas
                le contrôle ({formatPercent(invalid.run.validation.errorL2Rel)}).
              </HandNote>
              <p className={styles.small}>On ne compare pas l'énergie d'un calcul faux : les coureurs restent assis.</p>
            </motion.div>
          ) : phase === 'idle' ? (
            <motion.div key="bet" className={styles.panel} {...panelMotion(reduced)}>
              {withBet && (
                <>
                  <h3>Place ton pari</h3>
                  <p className={styles.betQ}>Lequel finira la course avec la plus petite facture&nbsp;?</p>
                  <div className={styles.bets} role="radiogroup" aria-label="Ton pari : le plus sobre">
                    {lanes.map((l) => (
                      <button
                        key={l.run.id}
                        type="button"
                        role="radio"
                        aria-checked={bet === l.run.id}
                        className={styles.betBtn}
                        data-on={bet === l.run.id || undefined}
                        onClick={() => setBet(l.run.id)}
                      >
                        <MethodBadge algo={l.run.algo} size={34} still seed={`bet-${l.run.id}`} mood={bet === l.run.id ? 'smug' : undefined} />
                        <span>{nameOf(l)}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              <div className={styles.go}>
                <Button onClick={start}>{bet || !withBet ? 'Lancer la course' : 'Lancer sans parier'}</Button>
              </div>
            </motion.div>
          ) : phase === 'running' ? (
            <motion.div key="run" className={styles.panel} {...panelMotion(reduced)}>
              <div className={styles.meterMachine}>
                <Machine heat={heatFromJoules(cumJ)} screen={formatEnergy(cumJ, 2)} progress={t / maxSeconds} size={150} />
              </div>
              <p className={styles.small}>La machine compte : {TOOL_LABEL[tool]}, énergie cumulée des deux couloirs.</p>
            </motion.div>
          ) : (
            <motion.div key={`done-${runId}`} className={styles.panel} {...panelMotion(reduced)}>
              {best && worst && lanes.length > 1 && (
                <Podium first={best.l} second={worst.l} reduced={reduced} />
              )}
              {ratio != null && (
                <div className={styles.ratio}>
                  <motion.span
                    className="u-num-xl"
                    initial={reduced ? false : { opacity: 0, scale: 0.94, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ ...springPop, delay: reduced ? 0 : 0.45 }}
                  >
                    {formatRatio(ratio)}
                  </motion.span>
                  <span className={styles.ratioText}>
                    moins d'{unit === 'energy' ? 'énergie' : 'émissions'} pour <strong>{best && nameOf(best.l)}</strong>
                    {caption ? <>, {caption}</> : null}
                  </span>
                </div>
              )}
              {betRight != null && best && worst && (
                <HandNote tone={betRight ? 'ink' : 'red'} tilt={-3} delay={0.8} className={styles.betNote}>
                  {betRight ? 'Bien vu !' : <>Raté : c'était {nameOf(best.l)}.</>}{' '}
                  {nameOf(worst.l)} a brûlé {fmt(unit, worst.e)}.
                </HandNote>
              )}
              <TextLink onClick={reset}>Revenir sur la ligne de départ</TextLink>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

const panelMotion = (reduced: boolean) =>
  reduced
    ? { initial: false as const }
    : {
        initial: { opacity: 0, y: 14 },
        animate: { opacity: 1, y: 0, transition: { duration: 0.32, ease: easeOut } },
        exit: { opacity: 0, y: -8, transition: { duration: 0.18, ease: easeOut } },
      };

function Lane({
  lane,
  name,
  results,
  p,
  phase,
  cancelled,
  place,
  energy,
  eMax,
  tool,
  unit,
  index,
}: {
  lane: RaceLane;
  name: ReactNode;
  results: ResultsFile;
  p: number;
  phase: Phase;
  cancelled: boolean;
  place: number;
  energy: number | null;
  eMax: number;
  tool: Tool;
  unit: 'energy' | 'co2';
  index: number;
}) {
  const { run } = lane;
  const head = useRef<HTMLSpanElement>(null);
  const power = meanPowerW(run, tool);
  const running = phase === 'running' && p < 1;
  usePuffs(head, { rate: emberRateFromPower(power, 0.9), active: running, speed: 1.1 });
  const meta = ALGO_META[run.algo];
  const role = results.algorithms.find((a) => a.id === run.algo)?.variants.find((v) => v.id === run.variant)?.role;
  const spent = energy != null ? energy * p : 0;
  // Flamme : position log de l'énergie déjà dépensée sur [eMax / 1000, eMax].
  const ft = spent > 0 && eMax > 0 ? Math.max(0, Math.min(1, (Math.log10(spent / eMax) + 3) / 3)) : 0;
  const arrived = phase !== 'idle' && p >= 1;
  const pose = cancelled ? 'sit' : running ? 'run' : 'idle';
  const mood = cancelled ? 'flat' : place === 0 ? 'smug' : place > 0 ? 'wavy' : arrived ? 'smile' : undefined;

  return (
    <li className={styles.lane} style={{ ['--c' as string]: meta.colorVar, ['--cd' as string]: meta.deepVar }}>
      <div className={styles.laneHead}>
        <span className={styles.laneName}>
          <strong title={typeof lane.sub === 'string' ? lane.sub : undefined}>{name}</strong>
          {role === 'optimized' && (
            <span className="u-tag" data-good>
              optimisé
            </span>
          )}
        </span>
        <span className={styles.counter} aria-label={`Énergie dépensée : ${energy != null ? fmt(unit, spent) : 'non mesurée'}`}>
          {energy != null ? fmt(unit, spent) : 'non mesuré'}
        </span>
      </div>
      <div
        className={styles.track}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p * 100)}
        aria-label={`Progression : ${runShortLabel(results, run)}`}
      >
        <span className={styles.mid} aria-hidden />
        <svg className={styles.finish} viewBox="0 0 16 96" preserveAspectRatio="none" aria-hidden>
          {Array.from({ length: 12 }, (_, k) => (
            <rect key={k} x={(k % 2) * 8} y={k * 8} width="8" height="8" fill="#241A33" />
          ))}
        </svg>
        <div className={styles.runner} style={{ ['--p' as string]: p }} data-arrived={arrived || undefined}>
          <span className={styles.flame} aria-hidden>
            <Flame size={40} scale={phase === 'idle' || cancelled ? 0.25 : flameScale(ft)} fast={running} />
          </span>
          <span ref={head} className={styles.head} aria-hidden />
          <MethodCharacter algo={run.algo} pose={pose} mood={mood} height={66} working={running} seed={`race-${run.id}-${index}`} />
        </div>
      </div>
      <div className={styles.laneFoot}>
        <Stamp run={run} size="sm" />
        <span className={styles.laneMeta}>
          {formatDuration(run.durationS.median)} par calcul{power != null && `, ${formatPower(power)} nets`}
        </span>
      </div>
    </li>
  );
}

/** Podium : deux marches (encre, papier) qui tombent sur ressort + gerbe de 12 cellules. */
function Podium({ first, second, reduced }: { first: RaceLane; second: RaceLane; reduced: boolean }) {
  const drop = (delay: number) =>
    reduced ? { initial: false as const } : { initial: { y: -70, opacity: 0 }, animate: { y: 0, opacity: 1 }, transition: { ...springPop, delay } };
  return (
    <div className={styles.podium} aria-label="Podium de la sobriété">
      <motion.div className={styles.step} data-rank="1" {...drop(0)}>
        <span className={styles.onStep}>
          {!reduced && <CellBurst />}
          <MethodBadge algo={first.run.algo} size={58} mood="smug" seed="podium-1" />
        </span>
        <span className={styles.stepNum}>1</span>
      </motion.div>
      <motion.div className={styles.step} data-rank="2" {...drop(0.12)}>
        <span className={styles.onStep}>
          <MethodBadge algo={second.run.algo} size={46} mood="wavy" seed="podium-2" />
        </span>
        <span className={styles.stepNum}>2</span>
      </motion.div>
    </div>
  );
}

const BURST = Array.from({ length: 12 }, (_, i) => {
  const a = -Math.PI / 2 + ((i / 11) - 0.5) * 2.6;
  const r = 70 + ((i * 37) % 40);
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r, u: (i % 4) / 3, s: 0.8 + ((i * 13) % 5) / 10, rot: ((i * 47) % 60) - 30 };
});

function CellBurst() {
  return (
    <span className={styles.burst} aria-hidden>
      {BURST.map((c, i) => (
        <motion.svg
          key={i}
          viewBox="-12 -12 24 24"
          width={22 * c.s}
          height={22 * c.s}
          className={styles.cell}
          initial={{ x: 0, y: 0, opacity: 0, scale: 0.94 }}
          animate={{ x: [0, c.dx * 0.8, c.dx], y: [0, c.dy, c.dy + 60], opacity: [0, 1, 0], rotate: c.rot, scale: 1 }}
          transition={{ duration: 0.9, ease: easeOut, delay: 0.2 + i * 0.015, times: [0, 0.45, 1] }}
        >
          <ellipse rx="10" ry="9" fill={colU(c.u)} stroke="#241A33" strokeWidth="2" />
          <circle cx="-3.5" cy="-1" r="1.8" fill="#241A33" />
          <circle cx="3.5" cy="-1" r="1.8" fill="#241A33" />
          <path d="M-3 3.5q3 2.5 6 0" stroke="#241A33" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </motion.svg>
      ))}
    </span>
  );
}
