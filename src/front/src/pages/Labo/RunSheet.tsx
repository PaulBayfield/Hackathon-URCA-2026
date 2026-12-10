/**
 * Fiche du run (DESIGN §7.3 « Fiche du run ») : un autocollant papier qui porte
 * la machine du run (sa chaleur suit l'énergie), le grand chiffre, le tampon et
 * la règle d'erreur, des phrases courtes (durée, puissance, boucle), le CO₂ et
 * la carte d'équivalence. En comparaison : deux machines jumelles et le ratio.
 * Recalé : fiche hachurée, tampon rouge, énergie barrée, « exclu du comparatif ».
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  TOOL_LABEL,
  breakEven,
  carbonIntensity,
  co2G,
  energyJ,
  formatCO2,
  formatCount,
  formatDuration,
  formatEnergy,
  formatInt,
  formatIntensity,
  formatKWhSci,
  formatPercent,
  formatPower,
  formatRatio,
  instrumentRatio,
  isComparable,
  isValid,
  meanPowerW,
  pinnCounterpart,
  referenceRun,
  toEquivalents,
  type AsyncState,
  type EquivalentsFile,
  type ResultsFile,
  type Run,
  type Tool,
} from '../../data';
import {
  AnimatedNumber,
  HandNote,
  Machine,
  MethodBadge,
  Picto,
  Stamp,
  StickerTabs,
  Switch,
  TextLink,
  Tooltip,
  ValidityGauge,
  emberRateFromPower,
  usePuffs,
  type PictoName,
} from '../../components';
import { ALGO_META, PHASE_LABEL, algoName, runShortLabel, variantLabel } from '../../lib/algos';
import { heatFromJoules } from '../../lib/heat';
import { easeOut } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { cap, nick } from './say';
import type { Multiplier } from './state';
import styles from './RunSheet.module.css';

interface Props {
  results: ResultsFile;
  a: Run;
  b: Run | null;
  mult: Multiplier;
  tool: Tool;
  onTool: (t: Tool) => void;
  equivalents: AsyncState<EquivalentsFile>;
  onOpen: (r: Run) => void;
  /** Change à chaque appui : secousse des machines et chute du tampon. */
  pulse: unknown;
}

const MULT_TEXT: Record<Multiplier, string> = { 1: '', 1000: 'mille fois', 1000000: 'un million de fois' };

const toolFor = (run: Run, tool: Tool): Tool | null => (energyJ(run, tool) != null ? tool : (['codecarbon', 'jouleProfiler'] as Tool[]).find((t) => energyJ(run, t) != null) ?? null);
const validOf = (r: Run) => r.validation.valid && isValid(r);

export function RunSheet({ results, a, b, mult, tool, onTool, equivalents, onOpen, pulse }: Props) {
  const [side, setSide] = useState<'A' | 'B'>('A');
  useEffect(() => {
    if (!b) setSide('A');
  }, [b]);
  const run = side === 'B' && b ? b : a;
  const valid = validOf(run);
  const bothTools = [a, b].some((r) => r && energyJ(r, 'codecarbon') != null && energyJ(r, 'jouleProfiler') != null);

  return (
    <article className={styles.sheet} data-void={(!b && !valid) || undefined} aria-label="Fiche du run">
      {b ? (
        <Twins results={results} a={a} b={b} tool={tool} mult={mult} pulse={pulse} />
      ) : (
        <Solo results={results} run={a} tool={tool} mult={mult} pulse={pulse} />
      )}

      {bothTools && (
        <div className={styles.tool}>
          <Switch
            label="Instrument de mesure"
            checked={tool === 'jouleProfiler'}
            onChange={(on) => onTool(on ? 'jouleProfiler' : 'codecarbon')}
            offLabel="CodeCarbon"
            onLabel="Joule Profiler"
          />
        </div>
      )}

      {b && (
        <StickerTabs<'A' | 'B'>
          size="sm"
          label="Détails du run"
          value={side}
          onChange={setSide}
          className={styles.sideTabs}
          items={[
            { id: 'A', label: `A : ${runShortLabel(results, a)}` },
            { id: 'B', label: `B : ${runShortLabel(results, b)}` },
          ]}
        />
      )}

      <Details results={results} run={run} tool={tool} mult={mult} compare={!!b} onOpen={onOpen} />

      <Equivalents results={results} run={run} tool={tool} mult={mult} state={equivalents} />
    </article>
  );
}

/* ---- En-tête -------------------------------------------------------------- */

function Head({ results, run, size = 52 }: { results: ResultsFile; run: Run; size?: number }) {
  const cfg = run.algo === 'algo3' ? PHASE_LABEL[run.phase] : run.params.n != null ? `grille ${run.params.n}, ${formatInt(run.params.nt ?? 0)} pas de temps` : '';
  return (
    <header className={styles.head}>
      <MethodBadge algo={run.algo} size={size} layoutId={`run-head-${run.algo}`} seed={`sheet-${run.id}`} />
      <div>
        <h2 className={styles.title}>
          {algoName(results, run.algo)}{' '}
          <span style={{ color: ALGO_META[run.algo].deepVar }}>{shortVariant(results, run)}</span>
        </h2>
        <p className={styles.cfg}>{cfg}</p>
      </div>
    </header>
  );
}

function shortVariant(results: ResultsFile, r: Run) {
  const v = variantLabel(results, r.algo, r.variant);
  const m = /\(([^)]+)\)/.exec(v);
  return m ? m[1] : v;
}

/* ---- Une machine ----------------------------------------------------------- */

function Solo({ results, run, tool, mult, pulse }: { results: ResultsFile; run: Run; tool: Tool; mult: Multiplier; pulse: unknown }) {
  const t = toolFor(run, tool);
  const J = t ? energyJ(run, t) : null;
  const valid = validOf(run);
  const E = J != null ? J * mult : null;
  const h = E != null ? heatFromJoules(E) : 0;
  const numRef = useRef<HTMLDivElement>(null);
  const power = t ? meanPowerW(run, t) : null;
  usePuffs(numRef, { rate: emberRateFromPower(power), active: valid && J != null, speed: 1 });

  return (
    <div className={styles.solo}>
      <Head results={results} run={run} />
      <div className={styles.soloBody}>
        <div ref={numRef} className={styles.machine}>
          <Machine heat={h} size={170} shake={pulse} screen={E != null ? formatEnergy(E) : '—'} progress={h} />
        </div>
        <div className={styles.big}>
          {E != null ? (
            <Tooltip block content={<>{TOOL_LABEL[t!]}, médiane de {run.repetitions} essais, repos soustrait. <small>Soit {formatKWhSci(E)}.</small></>}>
              <span className={styles.bigNum} data-struck={!valid || undefined} tabIndex={0}>
                <AnimatedNumber value={E} format={(v) => formatEnergy(v)} startOnView={false} />
              </span>
            </Tooltip>
          ) : (
            <span className={styles.na}>Énergie non mesurée</span>
          )}
          <span className={styles.bigSub}>
            {mult === 1 ? 'pour un seul calcul' : `si on le relançait ${MULT_TEXT[mult]}`}
            {t ? `, selon ${TOOL_LABEL[t]}` : ''}
          </span>
        </div>
      </div>
      <div className={styles.check}>
        <Stamp run={run} drop={pulse} />
        <ValidityGauge run={run} />
      </div>
      {!valid && (
        <HandNote tone="red" arrow="up" size="sm" className={styles.excl}>
          exclu du comparatif
        </HandNote>
      )}
    </div>
  );
}

/* ---- Deux machines jumelles ------------------------------------------------ */

function Twins({ results, a, b, tool, mult, pulse }: { results: ResultsFile; a: Run; b: Run; tool: Tool; mult: Multiplier; pulse: unknown }) {
  const reduced = useReducedMotionPref();
  const row = [a, b].map((r, k) => {
    const t = toolFor(r, tool);
    const J = t ? energyJ(r, t) : null;
    return { r, k: k ? 'B' : 'A', J, E: J != null ? J * mult : null, valid: validOf(r) };
  });
  const [A, B] = row;
  const comparable = isComparable(a, tool) && isComparable(b, tool);
  const ratio = A.J && B.J ? (A.J >= B.J ? A.J / B.J : B.J / A.J) : null;
  const slow = A.J != null && B.J != null ? (A.J >= B.J ? a : b) : null;
  const sameAlgo = a.algo === b.algo;

  return (
    <div className={styles.twinsWrap}>
      <div className={styles.twins}>
        {row.map((x) => (
          <div key={x.k} className={styles.twin} data-void={!x.valid || undefined}>
            <span className={styles.twinTag}>{x.k}</span>
            <div className={styles.twinMachine}>
              <Machine heat={x.E != null ? heatFromJoules(x.E) : 0} size={120} shake={pulse} screen={x.E != null ? formatEnergy(x.E) : '—'} progress={x.E != null ? heatFromJoules(x.E) : 0} />
            </div>
            <span className={styles.twinNum} data-struck={!x.valid || undefined}>
              {x.E != null ? <AnimatedNumber value={x.E} format={(v) => formatEnergy(v)} startOnView={false} /> : '—'}
            </span>
            <span className={styles.twinName}>
              {sameAlgo ? cap(shortVariant(results, x.r)) : runShortLabel(results, x.r)}
              {x.r.params.n != null ? `, grille ${x.r.params.n}` : ''}
            </span>
            <Stamp run={x.r} size="sm" drop={pulse} className={styles.twinStamp}>
              {x.r.validation.isReference ? 'la référence' : `${x.valid ? 'validé' : 'recalé'}, ${formatPercent(x.r.validation.errorL2Rel)}`}
            </Stamp>
          </div>
        ))}
      </div>
      {ratio != null && slow && (
        <div className={styles.ratio} data-void={!comparable || undefined}>
          <span>{cap(nick(results, slow))} consomme</span>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.em
              key={formatRatio(ratio)}
              className={styles.ratioPill}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.4, rotate: -6 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.38, ease: [0.34, 1.45, 0.64, 1] }}
            >
              {formatRatio(ratio)}
            </motion.em>
          </AnimatePresence>
        </div>
      )}
      {!comparable && <p className={styles.small}>Un des deux est recalé : ratio indicatif, hors comparatif.</p>}
    </div>
  );
}

/* ---- Détails --------------------------------------------------------------- */

function Details({ results, run, tool, mult, compare, onOpen }: { results: ResultsFile; run: Run; tool: Tool; mult: Multiplier; compare: boolean; onOpen: (r: Run) => void }) {
  const t = toolFor(run, tool);
  const J = t ? energyJ(run, t) : null;
  const other: Tool | null = t ? (t === 'codecarbon' ? 'jouleProfiler' : 'codecarbon') : null;
  const J2 = other ? energyJ(run, other) : null;
  const power = t ? meanPowerW(run, t) : null;
  const ratio = instrumentRatio(run);
  const gPerKWh = carbonIntensity(results, run);
  const co2 = t ? co2G(results, run, t) : null;
  const twin = pinnCounterpart(results, run);

  return (
    <div className={styles.details}>
      {compare && (
        <>
          <Head results={results} run={run} size={44} />
          <div className={styles.check}>
            <Stamp run={run} />
            <ValidityGauge run={run} />
          </div>
        </>
      )}
      <ul className={styles.facts}>
        <li>
          <Tooltip content={`Médiane de ${run.repetitions} essais (de ${formatDuration(run.durationS.min)} à ${formatDuration(run.durationS.max)}).`}>
            <span tabIndex={0}>
              Un calcul dure <b className="u-num">{formatDuration(run.durationS.median)}</b>.
            </span>
          </Tooltip>
        </li>
        {power != null && (
          <li>
            <Tooltip content={`${TOOL_LABEL[t!]} : énergie nette divisée par la durée. Le débit des bouffées de vapeur suit ce chiffre.`}>
              <span tabIndex={0}>
                La machine tire <b className="u-num">{formatPower(power)}</b> de plus qu’au repos.
              </span>
            </Tooltip>
          </li>
        )}
        <li>
          <Tooltip content="Un calcul de quelques millisecondes est invisible pour un échantillonnage à 1 s : on l’enchaîne, puis on divise.">
            <span tabIndex={0}>
              {run.loopCount > 1 ? (<>Mesuré en boucle de <b className="u-num">{formatInt(run.loopCount)}</b> exécutions, {run.repetitions} fois.</>) : (<>Assez long pour être mesuré seul, {run.repetitions} fois.</>)}
            </span>
          </Tooltip>
        </li>
        {J2 != null && other && (
          <li>
            {TOOL_LABEL[other]} trouve <b className="u-num">{formatEnergy(J2 * mult)}</b>
            {ratio != null ? <> (CodeCarbon = {formatRatio(ratio, 2)} Joule)</> : null}.
          </li>
        )}
        {J != null && co2 != null && (
          <li>
            <Tooltip content={results.protocol.codecarbon.carbonIntensitySource}>
              <span tabIndex={0}>
                Côté climat : <b className="u-num">{formatCO2(co2 * mult)}</b> ({results.protocol.codecarbon.countryIsoCode === 'FRA' ? 'France' : results.protocol.codecarbon.countryIsoCode}, {formatIntensity(gPerKWh)}).
              </span>
            </Tooltip>
          </li>
        )}
      </ul>
      {run.algo === 'algo3' && <PinnLink results={results} run={run} twin={twin} tool={t ?? tool} onOpen={onOpen} />}
    </div>
  );
}

function PinnLink({ results, run, twin, tool, onOpen }: { results: ResultsFile; run: Run; twin: Run | undefined; tool: Tool; onOpen: (r: Run) => void }) {
  const train = run.phase === 'train' ? run : twin;
  const infer = run.phase === 'infer' ? run : twin;
  const ref = referenceRun(results);
  const trainJ = train ? energyJ(train, tool) : null;
  const inferJ = infer ? energyJ(infer, tool) : null;
  const solveJ = ref ? energyJ(ref, tool) : null;
  const k = trainJ != null && inferJ != null && solveJ != null ? breakEven(trainJ, inferJ, solveJ) : null;
  const validBoth = !!train && !!infer && isComparable(train, tool) && isComparable(infer, tool);
  return (
    <div className={styles.pinn}>
      {twin && (
        <TextLink onClick={() => onOpen(twin)}>
          {twin.phase === 'train' ? 'Voir son entraînement' : 'Voir son évaluation'} ({energyJ(twin, tool) != null ? formatEnergy(energyJ(twin, tool)!) : '—'})
        </TextLink>
      )}
      {k != null && ref && validBoth && (
        <p className={styles.small}>
          {Number.isFinite(k) ? (
            <>
              Rentable face à {runShortLabel(results, ref)} après <b className="u-num">{formatInt(k)}</b> évaluations.
            </>
          ) : (
            <>Une évaluation coûte au moins une résolution {runShortLabel(results, ref)} : jamais rentable.</>
          )}
        </p>
      )}
      {!validBoth && <p className={styles.small}>Modèle recalé : pas de point de bascule calculé.</p>}
    </div>
  );
}

/* ---- Carte d'équivalence ----------------------------------------------------- */

function pictoFor(id: string): PictoName {
  if (/phone|smartphone|charge/.test(id)) return 'phone';
  if (/car|km|voiture/.test(id)) return 'car';
  return 'bulb';
}

function Equivalents({ results, run, tool, mult, state }: { results: ResultsFile; run: Run; tool: Tool; mult: Multiplier; state: AsyncState<EquivalentsFile> }) {
  const reduced = useReducedMotionPref();
  const t = toolFor(run, tool);
  const J = t ? energyJ(run, t) : null;
  const joules = J != null ? J * mult : null;
  const gPerKWh = carbonIntensity(results, run);
  const list = useMemo(() => {
    if (state.status !== 'ready' || joules == null) return [];
    const score = (c: number) => Math.abs(Math.log10(c) - 1);
    return toEquivalents(joules, state.data, gPerKWh).sort((x, y) => score(x.count) - score(y.count));
  }, [state, joules, gPerKWh]);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const runKey = `${run.id}-${mult}-${t}`;
  useEffect(() => setI(0), [runKey]);
  useEffect(() => {
    if (paused || reduced || list.length < 2) return;
    const id = window.setInterval(() => setI((k) => (k + 1) % list.length), 4000);
    return () => window.clearInterval(id);
  }, [paused, reduced, list.length]);
  if (!list.length) return null;
  const cur = list[i % list.length];
  return (
    <section
      className={styles.equiv}
      aria-label="Équivalent du quotidien"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className={styles.equivPicto}>
        <Picto name={pictoFor(cur.id)} size={46} />
      </div>
      <div className={styles.equivText} aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.p
            key={`${cur.id}-${runKey}`}
            initial={reduced ? { opacity: 0 } : { y: '70%', opacity: 0 }}
            animate={{ y: '0%', opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { y: '-70%', opacity: 0 }}
            transition={{ duration: 0.32, ease: easeOut }}
          >
            <Tooltip content={<>{cur.source} {cur.basis === 'co2' ? <small>Converti avec {formatIntensity(gPerKWh)}.</small> : <small>Comparaison en énergie, quel que soit le mix électrique.</small>}</>}>
              <span tabIndex={0}>
                Autant que <b>{formatCount(cur.count)}</b> {cur.label}
              </span>
            </Tooltip>
          </motion.p>
        </AnimatePresence>
      </div>
      {list.length > 1 && (
        <div className={styles.dots}>
          {list.map((e, k) => (
            <button
              key={e.id}
              type="button"
              className={styles.dot}
              data-on={k === i % list.length || undefined}
              aria-label={`Équivalent ${k + 1} / ${list.length}`}
              aria-current={k === i % list.length || undefined}
              onClick={() => setI(k)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
