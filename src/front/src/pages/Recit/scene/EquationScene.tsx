/**
 * §5.1 « Une équation » (sur tissue, scène collante). À gauche, l'équation
 * sur un autocollant et le patch de cellules ; à droite, trois étapes.
 * Changer d'étape ne fait pas de fondu : le solveur reçoit de nouveaux
 * paramètres (ρ = 0, puis D = 0, puis les vrais) et la foule réagit.
 */
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CellCrowd, CellPatch, HandNote, Reveal, Sticker, Tooltip, WaveEdge } from '../../../components';
import { formatNumber, NBSP, sanityFacts, type ResultsFile } from '../../../data';
import { easeOut, fisherFrontSpeed, springPop } from '../../../lib/motion';
import type { FkppSim, SimParams } from '../sim/fkpp';
import { useActiveStep, useNarrow, useProblem } from '../lib/hooks';
import { useLiveSim } from '../lib/liveSim';
import { Equation, type Term } from './Equation';
import styles from './Scene.module.css';

type Step = 'diff' | 'prolif' | 'full';

const f = (v: number, d = 2) => formatNumber(v, { decimals: d });

export function EquationScene({ results, reduced }: { results: ResultsFile; reduced: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const step = useActiveStep<Step>(root, 'diff');
  const { base, N, perStepJ } = useProblem(results);
  const { D, rho, T, sigma, A } = results.problem;
  const sanity = sanityFacts(results);


  // Profil 1D (coupe y = 0,5) et instant, écrits directement dans le SVG.
  const lineRef = useRef<SVGPathElement>(null);
  const areaRef = useRef<SVGPathElement>(null);
  const prof = useMemo(() => new Float32Array(N), [N]);
  const [reachedT, setReachedT] = useState(false);
  const narrow = useNarrow();
  const onTick = useCallback(
    (_t: number, sim: { profile: (y: number, out: Float32Array) => Float32Array; done: boolean; params: SimParams }) => {
      if (sim.params.rho === base.rho && sim.params.D === base.D) {
        if (sim.done) setReachedT(true);
        const p = sim.profile(0.5, prof);
        let d = '';
        for (let i = 0; i < p.length; i += 2) {
          const x = (i / (p.length - 1)) * 300;
          const y = 96 - Math.min(1, p[i]) * 86;
          d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
        }
        lineRef.current?.setAttribute('d', d);
        areaRef.current?.setAttribute('d', `${d}L300 96L0 96Z`);
      }
    },
    [base, prof],
  );
  const front = fisherFrontSpeed(D, rho);
  const stage = (st: Step, inline: boolean) => (
    <EqStage step={st} N={N} base={base} T={T} reduced={reduced} perStepJ={perStepJ} onTick={st === 'full' ? onTick : undefined} inline={inline} />
  );

  return (
    <section className={`${styles.eqSection} u-field-tissue u-grain u-section`} aria-labelledby="eq-title">
      <div className="u-wrap">
        <Reveal as="h2" className={styles.h2}>
          <span id="eq-title">Une seule équation fait tout pousser</span>
        </Reveal>
        <p className={`u-lede ${styles.intro}`}>
          La tumeur suit l’équation de Fisher-KPP. Deux termes, deux comportements des cellules. Fais défiler : le calcul
          à gauche change de règles à chaque étape.
        </p>
      </div>

      <div className={`u-wrap ${styles.scroller}`} ref={root}>
        {!narrow && (
          <div className={styles.stageCol}>
            <div className={styles.sticky}>{stage(step, false)}</div>
          </div>
        )}

        <div className={styles.steps}>
          <StepBlock id="diff" active={step} title="Diffusion" stage={narrow ? stage('diff', true) : null}>
            <p>
              Les cellules tumorales migrent dans le tissu voisin. Ici, on a coupé la prolifération (ρ{NBSP}={NBSP}0) : la
              tache s’étale et pâlit, les visages se détendent.
            </p>
            <HandNote arrow={narrow ? 'up' : 'left'} tilt={-3} size="lg" play={step === 'diff'} className={styles.stepNote}>
              elles migrent dans le tissu : D{NBSP}={NBSP}
              {formatNumber(D)}
            </HandNote>
          </StepBlock>

          <StepBlock id="prolif" active={step} title="Prolifération" stage={narrow ? stage('prolif', true) : null}>
            <p>
              Elles se multiplient jusqu’à saturer le tissu. Ici, on a coupé la diffusion (D{NBSP}={NBSP}0) : la tache rougit
              sur place, sans grandir, et les sourcils se froncent.
            </p>
            <HandNote arrow={narrow ? 'up' : 'left'} tilt={3} tone="red" size="lg" play={step === 'prolif'} className={styles.stepNote}>
              elles se multiplient jusqu’à saturer : ρ{NBSP}={NBSP}
              {formatNumber(rho)}
            </HandNote>
          </StepBlock>

          <StepBlock id="full" active={step} title="Ensemble" stage={narrow ? stage('full', true) : null}>
            <p>
              Les deux termes ensemble font avancer un front, à vitesse presque constante :{' '}
              <Tooltip content={<>Vitesse théorique du front de Fisher-KPP, c = 2√(Dρ).<small>Calculée depuis D et ρ de results.json</small></>}>
                <strong tabIndex={0} className="u-num">
                  c{NBSP}≈{NBSP}
                  {formatNumber(front, { sig: 2 })}
                </strong>
              </Tooltip>{' '}
              par unité de temps. Voici la coupe à mi-hauteur, y{NBSP}={NBSP}0,5 :
            </p>
            <figure className={styles.profile}>
              <svg viewBox="0 0 300 100" preserveAspectRatio="none" className={styles.profileSvg} role="img" aria-label="Profil de u le long de y = 0,5 : un front qui avance vers les bords.">
                <line x1="0" x2="300" y1={96 - 0.5 * 86} y2={96 - 0.5 * 86} className={styles.halfLine} />
                <path ref={areaRef} className={styles.profileArea} />
                <path ref={lineRef} className={styles.profileLine} />
                <line x1="0" x2="300" y1="96" y2="96" className={styles.baseLine} />
              </svg>
              <figcaption className={styles.profileCap}>
                <span>x = 0</span>
                <span className={styles.halfNote}>tirets : u = 0,5, le bord de la tumeur</span>
                <span>x = 1</span>
              </figcaption>
            </figure>
            {sanity && (
              <div className={styles.facts} aria-live="polite">
                {(reachedT || reduced) &&
                  [
                    `max u = ${f(sanity.maxU)}`,
                    `rayon ≈ ${f(sanity.radius)}`,
                    `bord ≤ ${formatNumber(sanity.boundaryMaxU, { sig: 2 })}`,
                  ].map((t, i) => (
                    <Tooltip key={t} content={<>Fait de contrôle de la référence à t = {formatNumber(T)}.<small>results.json, problem.sanity</small></>}>
                      <motion.span
                        tabIndex={0}
                        className="u-chip"
                        initial={reduced ? false : { opacity: 0, y: 12, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ ...springPop, delay: i * 0.12 }}
                      >
                        {t}
                      </motion.span>
                    </Tooltip>
                  ))}
                {!reachedT && !reduced && <span className={styles.factsWait}>les faits de contrôle arrivent à t{NBSP}={NBSP}{formatNumber(T)}…</span>}
              </div>
            )}
            <p className={styles.params}>
              Paramètres communs à toutes les méthodes : D{NBSP}={NBSP}
              {formatNumber(D)}, ρ{NBSP}={NBSP}
              {formatNumber(rho)}, σ{NBSP}={NBSP}
              {formatNumber(sigma)}, A{NBSP}={NBSP}
              {formatNumber(A)}, jusqu’à T{NBSP}={NBSP}
              {formatNumber(T)}, et u{NBSP}={NBSP}0 au bord du carré.
            </p>
          </StepBlock>
        </div>
      </div>
      <WaveEdge to="sun" variant={0} />
    </section>
  );
}

function StepBlock({ id, active, title, stage, children }: { id: Step; active: Step; title: string; stage?: ReactNode; children: ReactNode }) {
  return (
    <article className={styles.step} data-step={id} data-active={active === id || undefined}>
      {stage && <div className={styles.inlineStage}>{stage}</div>}
      <div className={styles.stepBody}>
        <h3 className={styles.h3}>{title}</h3>
        {children}
      </div>
    </article>
  );
}

/** La scène d'une étape : l'équation (terme surligné) et le patch calculé en direct. */
function EqStage({
  step,
  N,
  base,
  T,
  reduced,
  perStepJ,
  onTick,
  inline,
}: {
  step: Step;
  N: number;
  base: SimParams;
  T: number;
  reduced: boolean;
  perStepJ: number | null;
  onTick?: (t: number, sim: FkppSim) => void;
  inline: boolean;
}) {
  const tRef = useRef<HTMLSpanElement>(null);
  const params = useMemo<SimParams>(() => {
    if (step === 'diff') return { ...base, rho: 0 };
    if (step === 'prolif') return { ...base, D: 0 };
    return base;
  }, [base, step]);
  const tick = useCallback(
    (t: number, sim: FkppSim) => {
      if (tRef.current) tRef.current.textContent = `t = ${f(t, 1)}`;
      onTick?.(t, sim);
    },
    [onTick],
  );
  const live = useLiveSim(N, params, { runS: 8, holdS: 1.8, reduced, perStepJ, onTick: tick });
  const term: Term = step === 'diff' ? 'diff' : step === 'prolif' ? 'react' : 'all';
  const label =
    step === 'diff' ? 'diffusion seule, ρ = 0' : step === 'prolif' ? 'prolifération seule, D = 0' : 'les deux termes, vrais paramètres';
  return (
    <>
      <Sticker tilt={inline ? 0 : -1} radius={18} shadow={2} className={styles.eqSticker}>
        <Equation active={term} />
      </Sticker>
      <div className={styles.patchWrap}>
        <CellPatch className={styles.patch}>
          <CellCrowd
            sample={live.sample}
            onFrame={live.onFrame}
            still={reduced}
            frameKey={`${step}-${live.frameKey}`}
            ariaLabel={`Champ u calculé en direct sur le carré [0,1]² : ${label}.`}
          />
        </CellPatch>
        <span className={`u-chip ${styles.tChip}`}>
          <span ref={tRef}>t = 0,0</span>
          <span className={styles.tOf}> sur {formatNumber(T)}</span>
        </span>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={step}
            className={styles.regime}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.32, ease: easeOut } }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
          >
            {label}
          </motion.span>
        </AnimatePresence>
      </div>
    </>
  );
}
