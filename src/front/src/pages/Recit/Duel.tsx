/**
 * §5.4 « Le même résultat, N fois moins cher » (aplat paper).
 * Deux machines côte à côte, naïf et LU, sur la même grille. Elles calculent
 * au rythme des durées médianes mesurées (le naïf dure 8 s à l'écran) ; leur
 * chaleur suit l'énergie cumulée. La LU finit, sourit ; le naïf chauffe et
 * fume. Le « même résultat » est prouvé par les tampons.
 */
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView } from 'motion/react';
import { Button, HandNote, Machine, Reveal, Stamp, TextLink, Tooltip, WaveEdge, emberRateFromPower, usePuffs, useSessionMeter } from '../../components';
import {
  energyJ,
  energyParts,
  formatDuration,
  formatEnergy,
  formatKWhSci,
  formatNumber,
  formatRatio,
  meanPowerW,
  NBSP,
  speedup,
  timeRatio,
  TOOL_LABEL,
  type ResultsFile,
  type Run,
  type Tool,
} from '../../data';
import { runLabel, variantLabel } from '../../lib/algos';
import { heatFromJoules } from '../../lib/heat';
import { springPop } from '../../lib/motion';
import { subscribeTicker } from '../../lib/ticker';
import { useDuel, useNarrow, type Duel as DuelData } from './lib/hooks';
import styles from './Duel.module.css';

const RACE_S = 8;

export function Duel({ results, reduced }: { results: ResultsFile; reduced: boolean }) {
  const duel = useDuel(results);
  if (!duel) {
    return (
      <section className={`${styles.section} u-field-paper u-section`} aria-labelledby="duel-title">
        <div className="u-wrap">
          <h2 id="duel-title" className={styles.h2}>
            Course annulée
          </h2>
          <p className="u-lede">
            Il faut un run naïf et un run LU valides, sur la même grille, pour lancer le duel. Les mesures des différences finies
            ne sont pas encore arrivées.
          </p>
        </div>
        <WaveEdge to="mint" variant={3} />
      </section>
    );
  }
  return <DuelInner results={results} duel={duel} reduced={reduced} />;
}

function DuelInner({ results, duel, reduced }: { results: ResultsFile; duel: DuelData; reduced: boolean }) {
  const { naive, lu, tool, ratio, ratios } = duel;
  const meter = useSessionMeter();
  const sectionRef = useRef<HTMLElement>(null);
  const inView = useInView(sectionRef, { once: true, amount: 0.35 });
  const dN = naive.durationS.median;
  const dL = lu.durationS.median;
  const eN = energyJ(naive, tool) ?? 0;
  const eL = energyJ(lu, tool) ?? 0;
  const other: Tool = tool === 'codecarbon' ? 'jouleProfiler' : 'codecarbon';
  const ratioOther = speedup(naive, lu, other);
  const tRatio = timeRatio(naive, lu);

  const [run, setRun] = useState(0);
  const [s, setS] = useState(reduced ? dN : 0); // secondes mesurées écoulées
  const done = s >= dN;
  const luDone = s >= dL;

  useEffect(() => {
    if (inView && run === 0) setRun(1);
  }, [inView, run]);

  useEffect(() => {
    if (reduced) {
      setS(dN);
      return;
    }
    if (run === 0) return;
    setS(0);
    const scale = dN / RACE_S;
    let t = 0;
    let last = 0;
    const unsub = subscribeTicker((dt) => {
      t += dt * scale;
      last += dt;
      if (t >= dN) {
        unsub();
        setS(dN);
        meter.add(`run:${naive.id}`, runLabel(results, naive), eN, { once: true });
        meter.add(`run:${lu.id}`, runLabel(results, lu), eL, { once: true });
        return;
      }
      if (last > 0.05) {
        last = 0;
        setS(t);
      }
    });
    return unsub;
  }, [run, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  const lanes = [
    { run: naive, d: dN, e: eN, finished: done, key: 'naive' as const },
    { run: lu, d: dL, e: eL, finished: luDone, key: 'lu' as const },
  ];
  const minR = ratios.length ? Math.min(...ratios) : NaN;
  const maxR = ratios.length ? Math.max(...ratios) : NaN;
  const ratioRound = formatNumber(Math.round(ratio), { decimals: 0 });

  return (
    <section ref={sectionRef} className={`${styles.section} u-field-paper u-section`} aria-labelledby="duel-title">
      <div className={`u-wrap ${styles.head}`}>
        <Reveal as="h2" className={styles.h2}>
          <span id="duel-title">
            Le même résultat, {ratioRound}{NBSP}fois moins cher
          </span>
        </Reveal>
        <p className={`u-lede ${styles.lede}`}>
          Même méthode (différences finies), même grille (n{NBSP}={NBSP}
          {duel.n}, nt{NBSP}={NBSP}
          {duel.nt}), même solution. La seule différence : le naïf résout le système à chaque pas, la LU factorise la matrice
          une seule fois. Elles tournent ici au rythme de leurs durées mesurées.
        </p>
      </div>

      <div className={`u-wrap ${styles.arena}`}>
        {lanes.map((l) => (
          <Lane key={l.key} results={results} lane={l} s={Math.min(s, l.d)} tool={tool} running={run > 0 && !l.finished && !reduced} />
        ))}
      </div>

      <div className={`u-wrap ${styles.verdict}`}>
        <AnimatePresence>
          {done && (
            <motion.p
              className={styles.big}
              initial={reduced ? false : { opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={springPop}
            >
              Le naïf consomme{' '}
              <Tooltip content={<>Énergie {TOOL_LABEL[tool]} du naïf ÷ celle de la LU (médianes).<small>{formatKWhSci(eN)} contre {formatKWhSci(eL)}</small></>}>
                <em tabIndex={0} className={styles.ratioTag}>
                  {formatRatio(ratio)}
                </em>
              </Tooltip>
              pour le même résultat.
            </motion.p>
          )}
        </AnimatePresence>
        <p className={styles.facts}>
          {ratioOther != null && (
            <>
              Selon {TOOL_LABEL[other]} : {formatRatio(ratioOther)}.{' '}
            </>
          )}
          {tRatio != null && <>En temps : {formatRatio(tRatio)}. </>}
          {ratios.length > 1 && Number.isFinite(minR) && (
            <>
              Sur les {ratios.length} configurations mesurées, de {formatRatio(minR)} à {formatRatio(maxR)}.
            </>
          )}
        </p>
        <div className={styles.actions}>
          <Button variant="sticker" picto="dice" onClick={() => setRun((k) => k + 1)} disabled={reduced}>
            Relancer
          </Button>
          <TextLink to="/arene#course">Voir toutes les courses</TextLink>
        </div>
      </div>
      <WaveEdge to="mint" variant={3} />
    </section>
  );
}

function Lane({
  results,
  lane,
  s,
  tool,
  running,
}: {
  results: ResultsFile;
  lane: { run: Run; d: number; e: number; finished: boolean; key: 'naive' | 'lu' };
  s: number;
  tool: Tool;
  running: boolean;
}) {
  const { run, d, e, finished } = lane;
  const p = d > 0 ? s / d : 1;
  const spent = e * p;
  const heat = heatFromJoules(spent);
  const puffRef = useRef<HTMLDivElement>(null);
  usePuffs(puffRef, { rate: emberRateFromPower(meanPowerW(run, tool)), active: running, speed: 0.6 + heat });
  const name = variantLabel(results, run.algo, run.variant);
  const narrow = useNarrow();
  const narrowPhone = useNarrow('(max-width: 600px)');
  const parts = energyParts(Math.max(spent, e * 1e-3));
  return (
    <div className={styles.lane} data-lane={lane.key} data-finished={finished || undefined}>
      <div className={styles.machineSlot}>
        <div ref={puffRef} className={styles.puffAnchor} aria-hidden />
        <Machine
          heat={heat}
          screen={finished ? 'fini !' : `${formatNumber(p * 100, { decimals: 0 })} %`}
          progress={p}
          size={narrow ? 150 : 230}
          shake={finished ? 'done' : undefined}
          title={`${name} : ${formatNumber(p * 100, { decimals: 0 })} % du calcul, ${formatEnergy(spent)} dépensés`}
        />
        {finished && lane.key === 'lu' && (
          <HandNote arrow={narrowPhone ? undefined : 'left'} tilt={-4} className={styles.laneNote}>
            fini en {formatDuration(d)}, elle sifflote
          </HandNote>
        )}
        {!finished && lane.key === 'naive' && s > 0 && (
          <HandNote tone="red" arrow={narrowPhone ? undefined : 'left'} tilt={3} className={styles.laneNote} decorative>
            encore {formatDuration(Math.max(0, d - s))}…
          </HandNote>
        )}
      </div>
      <p className={styles.laneName}>{name}</p>
      <p className={styles.laneNum}>
        <span className="u-num-xl">{formatNumber(parts.value, { sig: 3 })}</span>
        <small>{parts.unit}</small>
      </p>
      <p className={styles.laneTime}>{formatDuration(s)} de calcul</p>
      <div className={styles.stampSlot}>
        {/* les deux machines montrent leur tampon : même résultat, à l'erreur près */}
        <Stamp run={run} drop={finished ? 1 : 0} />
      </div>
    </div>
  );
}
