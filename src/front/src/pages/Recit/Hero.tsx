/**
 * §5.0 Héros — « Une tumeur grandit. L'ordinateur chauffe. »
 * La foule de cellules est pilotée par le vrai solveur Fisher-KPP du Récit
 * (paramètres de results.problem, grille de la référence). La machine affiche
 * t, sa barre et sa chaleur suivent t ; le câble fait circuler l'énergie.
 * Chorégraphie (DESIGN §5.4) : patch → mots → machine → chapeau → boutons →
 * gribouillis → note 1 → cercle « N fois » → note 2.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bubble,
  Button,
  CellCrowd,
  CellPatch,
  DrawnCircle,
  DrawnUnderline,
  HandArrow,
  Machine,
  TextLink,
  Tooltip,
  useSessionMeter,
  useShell,
} from '../../components';
import { formatEnergy, formatNumber, formatRatio, NBSP, TOOL_LABEL, type ResultsFile } from '../../data';
import { easeOut, springCurve, wordVariants } from '../../lib/motion';
import { FkppSim } from './sim/fkpp';
import { crowdSampler, useDuel, useNarrow, useProblem } from './lib/hooks';
import styles from './Hero.module.css';

/** Temps réel pour aller de t = 0 à T, puis pause à T (DESIGN §5.4). */
const RUN_S = 9.5;
const HOLD_S = 2.4;
const STILL_T = 3;

const fmtT = (t: number) => formatNumber(t, { decimals: 1 });

const LINES: string[][] = [['Une', 'tumeur'], ['grandit.'], ['L’ordinateur'], ['chauffe.']];

interface Props {
  results: ResultsFile;
  reduced: boolean;
}

export function Hero({ results, reduced }: Props) {
  const { revealed } = useShell();
  const play = revealed;
  const meter = useSessionMeter();
  const addRef = useRef(meter.add);
  addRef.current = meter.add;
  const duel = useDuel(results);
  const { base, N, nt, ref: refRun, perStepJ } = useProblem(results);
  const T = base.T;

  const sim = useMemo(() => new FkppSim(base, N), [base, N]);
  const field = useRef<{ u: Float32Array; N: number }>({ u: sim.u, N });
  field.current.N = N;
  const sample = useMemo(() => crowdSampler(() => field.current), []);

  // Écran de la machine (≈ 10 Hz) et câble.
  const [screenT, setScreenT] = useState(reduced ? STILL_T : 0);
  const narrow = useNarrow();

  // Image fixe (mouvement réduit) : t = 3, avec t − / t +.
  const [stillT, setStillT] = useState(STILL_T);
  useEffect(() => {
    if (!reduced) {
      field.current.u = sim.u;
      return;
    }
    const s = new FkppSim(base, N);
    const target = Math.round((stillT / T) * s.params.nt);
    while (s.step < target) s.advance();
    field.current.u = s.u;
    setScreenT(stillT);
  }, [reduced, stillT, base, N, T, sim]);

  const cableRef = useRef<SVGPathElement>(null);
  const loop = useRef({ hold: 0, acc: 0, dash: 0 });
  const playRef = useRef(play);
  playRef.current = play;

  const onFrame = useCallback(
    (dt: number) => {
      const st = loop.current;
      const h = heatOf(sim.t / T);
      st.dash -= dt * (14 + 70 * h);
      cableRef.current?.setAttribute('stroke-dashoffset', st.dash.toFixed(1));
      if (!playRef.current) return;
      if (!sim.done) {
        st.acc += dt * (sim.params.nt / RUN_S);
        let n = 0;
        while (st.acc >= 1 && !sim.done) {
          sim.advance();
          st.acc -= 1;
          n++;
        }
        if (n && perStepJ != null) addRef.current('sim:recit', 'Simulation Fisher-KPP du Récit', perStepJ * n);
      } else {
        st.hold += dt;
        if (st.hold > HOLD_S) {
          st.hold = 0;
          st.acc = 0;
          sim.reset();
        }
      }
      const shown = Math.round(sim.t * 10) / 10;
      setScreenT((prev) => (prev === shown ? prev : shown));
    },
    [sim, T, perStepJ],
  );

  const heat = heatOf(screenT / T);
  const ratioText = duel ? formatNumber(Math.round(duel.ratio), { decimals: 0 }) : null;
  const enter = play ? 'visible' : 'hidden';
  let wi = 0;

  return (
    <section className={`${styles.hero} u-field-tissue u-grain`} aria-labelledby="recit-title">
      <div className={`u-wrap ${styles.grid}`}>
        <div className={styles.text}>
          <h1 id="recit-title" className={`u-hero-title ${styles.title}`} aria-label="Une tumeur grandit. L’ordinateur chauffe.">
            {LINES.map((line, li) => (
              <span key={li} className={styles.line} aria-hidden>
                {line.map((w) => {
                  const i = wi++;
                  const last = li === LINES.length - 1;
                  return (
                    <motion.span
                      key={w}
                      className={styles.word}
                      custom={i}
                      variants={wordVariants}
                      initial={reduced ? false : 'hidden'}
                      animate={enter}
                    >
                      {last ? (
                        <span className={styles.hot}>
                          <DrawnUnderline delay={1.3} play={play}>
                            {w}
                          </DrawnUnderline>
                          <span className={styles.steam} aria-hidden>
                            <i />
                            <i />
                            <i />
                          </span>
                        </span>
                      ) : (
                        w
                      )}
                    </motion.span>
                  );
                })}
              </span>
            ))}
          </h1>

          <motion.p className={`u-lede ${styles.lede}`} {...rise(0.9, play, reduced)}>
            On fait pousser la même tumeur cérébrale avec trois méthodes de calcul, et on branche un wattmètre sur chacune.
            Même résultat à l’écran, facture très différente
            {duel && ratioText ? (
              <>
                {NBSP}: jusqu’à{' '}
                <Tooltip
                  content={
                    <>
                      Différences finies, naïf ÷ LU à n{NBSP}={NBSP}
                      {duel.n}, nt{NBSP}={NBSP}
                      {duel.nt} : {formatRatio(duel.ratio)} d’énergie ({TOOL_LABEL[duel.tool]}, médianes).
                      <small>Calculé depuis results.json</small>
                    </>
                  }
                >
                  <span tabIndex={0} className={styles.circleHost}>
                    <DrawnCircle delay={1.7} play={play}>
                      <strong>{ratioText} fois</strong>
                    </DrawnCircle>
                  </span>
                </Tooltip>{' '}
                moins d’énergie.
              </>
            ) : (
              '.'
            )}
          </motion.p>

          <motion.div className={styles.actions} {...rise(1.1, play, reduced)}>
            <Button to="/arene#course">Voir qui chauffe le plus</Button>
            <TextLink href="#mesure">Comment on mesure{NBSP}?</TextLink>
          </motion.div>
        </div>

        <div className={styles.stage}>
          <motion.div className={styles.patchSlot} {...rise(0.2, play, reduced)}>
            <CellPatch hero className={styles.patch}>
              <CellCrowd
                sample={sample}
                onFrame={onFrame}
                still={reduced}
                frameKey={stillT}
                ariaLabel={`Simulation en direct : la tumeur grandit, t = ${fmtT(screenT)} sur ${fmtT(T)}.`}
              />
            </CellPatch>
          </motion.div>

          <svg className={styles.cable} viewBox="0 0 260 120" aria-hidden>
            <path d="M0 92C60 120 110 30 170 70s70-10 90-30" fill="none" stroke="var(--ink)" strokeWidth="6" strokeLinecap="round" />
            <path
              ref={cableRef}
              d="M0 92C60 120 110 30 170 70s70-10 90-30"
              fill="none"
              stroke="var(--sun)"
              strokeWidth="2.4"
              strokeDasharray="4 14"
              strokeLinecap="round"
            />
          </svg>

          <motion.div className={styles.machine} {...rise(0.65, play, reduced)}>
            <Machine
              heat={heat}
              // Téléphone : machine dessinée à sa vraie taille (118 px), écran court
              // pour que le texte reste au-dessus de 14 px réels.
              screen={narrow ? `t = ${fmtT(screenT)}` : `t = ${fmtT(screenT)} / ${formatNumber(T)}`}
              progress={screenT / T}
              size={narrow ? 118 : 230}
              className={styles.machineSvg}
            />
          </motion.div>

          <motion.div className={styles.n1} {...rise(1.5, play, reduced, 4)}>
            <Bubble tail="none" className={styles.n1Bubble}>
              les cellules rouges
              <br />
              se divisent et envahissent
              <br />
              leurs voisines
            </Bubble>
            <HandArrow dir="down-right" delay={1.8} play={play} className={styles.n1Arrow} />
          </motion.div>

          <motion.div className={styles.n2} {...rise(1.7, play, reduced, -3)}>
            <span className={`u-chip ${styles.n2Chip}`}>ceci est un vrai calcul</span>
            <span className={styles.n2Sub}>
              Fisher-KPP, tourne dans ton navigateur{refRun ? `, grille ${N - 1}` : ''}
            </span>
          </motion.div>
        </div>

        {reduced && (
          <div className={styles.stepper} role="group" aria-label="Instant de la simulation">
            <button type="button" className={styles.stepBtn} onClick={() => setStillT((t) => Math.max(0, t - 0.5))} disabled={stillT <= 0}>
              t −
            </button>
            <span className="u-num">
              t = {fmtT(stillT)} / {formatNumber(T)}
            </span>
            <button type="button" className={styles.stepBtn} onClick={() => setStillT((t) => Math.min(T, t + 0.5))} disabled={stillT >= T}>
              t +
            </button>
            {perStepJ != null && (
              <span className={styles.stepCost}>
                Ce calcul en entier : {formatEnergy(perStepJ * nt)} sur notre machine.
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** Chaleur de la machine du héros : suit t (froide à t = 0, en sueur juste avant T). */
function heatOf(p: number): number {
  return 0.08 + 0.84 * Math.max(0, Math.min(1, p));
}

/** Entrée « Rise » pilotée (chorégraphie du héros), inclinaison finale `tilt`. */
function rise(delay: number, play: boolean, reduced: boolean, tilt = 0) {
  if (reduced) return { initial: false as const, style: tilt ? { rotate: tilt } : undefined };
  return {
    initial: { opacity: 0, y: 26, rotate: tilt },
    animate: play ? { opacity: 1, y: 0, rotate: tilt } : { opacity: 0, y: 26, rotate: tilt },
    transition: {
      opacity: { duration: 0.5, ease: easeOut, delay },
      y: { duration: 0.7, ease: springCurve, delay },
    },
  };
}
