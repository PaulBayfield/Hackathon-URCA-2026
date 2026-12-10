/**
 * §5.2 « Trois façons de faire pousser la même tumeur » (aplat sun).
 * Scène collante : le patch reçoit la couche de discrétisation de l'étape
 * (grille n × n à l'encre, triangles, points de collocation du PINN) ; à
 * droite, le personnage de la méthode entre avec sa bulle. En fin de
 * section, les trois personnages posent en rang (pas des cartes).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import {
  Bubble,
  CellCrowd,
  CellPatch,
  GroundShadow,
  HandNote,
  MethodCharacter,
  Reveal,
  WaveEdge,
} from '../../../components';
import { configSpace, formatInt, formatNumber, NBSP, type AlgoId, type ResultsFile } from '../../../data';
import { ALGO_META } from '../../../lib/algos';
import { easeOut, springPop } from '../../../lib/motion';
import { useActiveStep, useNarrow, useProblem } from '../lib/hooks';
import { useLiveSim } from '../lib/liveSim';
import { DiscLayer, type Disc } from './discretization';
import styles from './Scene.module.css';

type Step = 'fd' | 'fem' | 'pinn';
const ALGO: Record<Step, AlgoId> = { fd: 'algo1', fem: 'algo2', pinn: 'algo3' };

export function CastScene({ results, reduced }: { results: ResultsFile; reduced: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const step = useActiveStep<Step>(root, 'fd');
  const narrow = useNarrow();
  const pinnRun = results.runs.find((r) => r.algo === 'algo3' && r.params.pinn && r.validation.valid);
  const variants = (algo: AlgoId) => results.algorithms.find((a) => a.id === algo)?.variants ?? [];
  const tags = (algo: AlgoId): Array<{ label: string; good: boolean }> => {
    if (algo === 'algo3') return [{ label: 'entraînement', good: false }, { label: 'inférence', good: true }];
    return variants(algo).map((v) => ({ label: v.label, good: v.role !== 'baseline' }));
  };

  const sentence: Record<Step, ReactNode> = {
    fd: (
      <>
        Une grille de points, Crank-Nicolson pour avancer dans le temps. La méthode de référence du projet. Version naïve : elle
        résout le système à chaque pas. Version LU : elle factorise la matrice une fois pour toutes.
      </>
    ),
    fem: (
      <>
        Des petits triangles qui épousent n’importe quelle forme, comme un vrai cerveau. Ici sur le même carré, pour mesurer
        ce que coûte cette souplesse. Deux façons de ranger la matrice de masse.
      </>
    ),
    pinn: (
      <>
        Un réseau de neurones entraîné avec ScimBa : il apprend la solution, puis la récite très vite sur les{' '}
        {formatInt(results.problem.reference.controlPoints ** 2)} points de contrôle.
        {pinnRun?.params.pinn && (
          <>
            {' '}
            Le nôtre compte {formatInt(pinnRun.params.pinn.parameters)} paramètres.
          </>
        )}{' '}
        On compte l’entraînement et l’inférence séparément.
      </>
    ),
  };

  return (
    <section className={`${styles.castSection} u-field-sun u-grain u-section`} aria-labelledby="cast-title">
      <div className={`u-wrap ${styles.castIntro}`}>
        <Reveal as="h2" className={styles.h2}>
          <span id="cast-title">Trois façons de faire pousser la même tumeur</span>
        </Reveal>
        <Reveal as="p" delay={0.12} className={styles.castLede}>
          Chaque méthode résout la même équation sur le même carré de tissu. Pour chacune, une version «{NBSP}comme on l’écrit
          au premier jet{NBSP}» et une version réfléchie. On vérifie qu’elles se trompent de moins de{' '}
          {formatNumber(results.problem.validityThreshold * 100)}{NBSP}%, puis on compte les wattheures.
        </Reveal>
      </div>

      <div className={`u-wrap ${styles.scroller}`} ref={root}>
        {!narrow && (
          <div className={styles.stageCol}>
            <div className={styles.sticky}>
              <CastStage results={results} step={step} reduced={reduced} />
            </div>
          </div>
        )}

        <div className={styles.steps}>
          {(['fd', 'fem', 'pinn'] as Step[]).map((s, i) => {
            const algo = ALGO[s];
            return (
              <article key={s} className={styles.step} data-step={s} data-active={step === s || undefined}>
                {narrow && (
                  <div className={styles.inlineStage}>
                    <CastStage results={results} step={s} reduced={reduced} />
                  </div>
                )}
                <div className={styles.stepBody}>
                  <div className={styles.charRow}>
                    <motion.div
                      className={styles.charArt}
                      initial={reduced ? false : { x: 90, opacity: 0, rotate: 8 }}
                      whileInView={{ x: 0, opacity: 1, rotate: 0 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={springPop}
                    >
                      <MethodCharacter algo={algo} height={s === 'fd' ? 230 : 205} seed={`cast-${s}`} working={step === s} />
                      <GroundShadow width="80%" />
                    </motion.div>
                    <motion.div
                      className={styles.charBubble}
                      initial={reduced ? false : { opacity: 0, y: 10, scale: 0.96 }}
                      whileInView={{ opacity: 1, y: 0, scale: 1 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={{ ...springPop, delay: 0.35 }}
                    >
                      <Bubble tail="left" tilt={i === 1 ? 2 : -2}>
                        «{NBSP}{ALGO_META[algo].line}{NBSP}»
                      </Bubble>
                    </motion.div>
                  </div>
                  <h3 className={styles.h3} style={{ color: 'var(--ink)' }}>
                    {ALGO_META[algo].name}
                  </h3>
                  <p>{sentence[s]}</p>
                  <div className={styles.tags}>
                    {tags(algo).map((t) => (
                      <span key={t.label} className="u-tag" data-good={t.good || undefined}>
                        {t.label}
                      </span>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <div className={`u-wrap ${styles.lineup}`}>
        {(['algo1', 'algo2', 'algo3'] as AlgoId[]).map((algo, i) => (
          <Reveal key={algo} delay={i * 0.14} className={styles.who}>
            <div className={styles.whoArt} style={{ height: [250, 214, 196][i] }}>
              <MethodCharacter algo={algo} height={[250, 214, 196][i]} seed={`lineup-${algo}`} />
            </div>
            <GroundShadow width="62%" />
            <span className={styles.whoName}>
              {ALGO_META[algo].name}
            </span>
          </Reveal>
        ))}
        <HandNote arrow="up-left" tilt={-3} className={styles.lineupNote}>
          même équation, même carré, même erreur sous {formatNumber(results.problem.validityThreshold * 100)}{NBSP}%.
          <br />
          Seule la facture change.
        </HandNote>
      </div>
      <WaveEdge to="paper" variant={1} />
    </section>
  );
}

/** Le patch d'une étape : la même tumeur, vue par la méthode (grille, triangles, points). */
function CastStage({ results, step, reduced }: { results: ResultsFile; step: Step; reduced: boolean }) {
  const { base, N, perStepJ } = useProblem(results);
  const space = useMemo(() => configSpace(results), [results]);
  const grids = useMemo(() => (space.grids.length ? space.grids : results.protocol.grids), [space, results]);
  const layer = useMemo(() => new DiscLayer(grids), [grids]);
  const live = useLiveSim(N, base, { runS: 9.5, holdS: 3, reduced, perStepJ });

  // Niveau de grille DF : 32 → 64 → 128 tant que l'étape DF est active.
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (step !== 'fd') return;
    if (reduced) {
      setLevel(grids.length - 1);
      return;
    }
    setLevel(0);
    const id = window.setInterval(() => setLevel((l) => (l + 1) % grids.length), 1900);
    return () => window.clearInterval(id);
  }, [step, reduced, grids.length]);

  const overlay = useRef<HTMLCanvasElement>(null);
  const drawOverlay = useCallback(() => {
    const c = overlay.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    layer.draw(ctx, { x: 0, y: 0, w, h }, dpr);
  }, [layer]);

  useEffect(() => {
    layer.mode = step as Disc;
    layer.level = step === 'fd' ? level : layer.level;
    if (reduced) {
      layer.settle();
      drawOverlay();
    }
  }, [step, level, layer, reduced, drawOverlay]);

  useEffect(() => {
    const c = overlay.current;
    if (!c || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => drawOverlay());
    ro.observe(c);
    return () => ro.disconnect();
  }, [drawOverlay]);

  const onFrame = useCallback(
    (dt: number) => {
      live.onFrame(dt);
      layer.tick(dt);
      drawOverlay();
    },
    [live, layer, drawOverlay],
  );

  const n = grids[Math.min(level, grids.length - 1)];
  const caption =
    step === 'fd'
      ? `Grille ${n} × ${n} en vrai : ${formatInt((n + 1) ** 2)} points de calcul. On en dessine ${layer.visualN(Math.min(level, grids.length - 1))} × ${layer.visualN(Math.min(level, grids.length - 1))} pour y voir clair.`
      : step === 'fem'
        ? `${formatInt(layer.femTriangles)} triangles dessinés ici. Les vrais calculs en utilisent bien plus, jusqu’à n = ${grids.at(-1)}.`
        : `${formatInt(300)} points pris au hasard, où le réseau vérifie l’équation. Il en change pendant l’entraînement.`;

  return (
    <>
      <div className={styles.patchWrap}>
        <CellPatch className={styles.patch}>
          <CellCrowd
            sample={live.sample}
            onFrame={onFrame}
            still={reduced}
            frameKey={live.frameKey}
            ariaLabel={`Le même calcul, vu par ${ALGO_META[ALGO[step]].name} : ${caption}`}
          />
          <canvas ref={overlay} className={styles.overlay} aria-hidden />
        </CellPatch>
      </div>
      <motion.p
        key={step + n}
        className={styles.castCaption}
        initial={reduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.32, ease: easeOut } }}
      >
        {caption}
      </motion.p>
    </>
  );
}
