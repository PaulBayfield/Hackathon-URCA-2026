/**
 * Page « Le labo » (/labo), DESIGN v2 §7.3 : « Et si on affine la grille ? ».
 * Aplat ciel : réglages (méthode, touches 32 / 64 / 128, commentaire manuscrit)
 * · patch de cellules (le vrai champ, bord u = 0,5) · fiche du run (machines).
 * Puis, sur papier : « Entraînement » (PINN) et « Mesures » ; sur menthe : « Protocole ».
 * Deep-links : ?run=<id> ou ?a=<id>&b=<id> (+ &x=1000|1000000, &vue=erreur|profil).
 * Sans paramètre : DF naïf contre DF LU à la plus grande grille (les machines jumelles).
 */
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  anyEnergyJ,
  useEquivalents,
  useFields,
  useResults,
  useTraining,
  type Run,
  type Tool,
} from '../../data';
import { AsyncGate, Button, ThinkingSkeleton, WaveEdge, useSessionMeter, useShell } from '../../components';
import { runShortLabel } from '../../lib/algos';
import { easeIO, easeOut, riseVariants, riseVariantsReduced } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { useMediaQuery } from './hooks';
import { Measures } from './Measures';
import { Protocol } from './Protocol';
import { RailMain, RailMore, selOf } from './Rail';
import { RunSheet } from './RunSheet';
import { sayFor } from './say';
import { resolveSelection, suggestedPartner, useLaboState, type Selection } from './state';
import { Training, trainingItems } from './Training';
import { Viewer } from './Viewer';
import styles from './Labo.module.css';

export default function LaboPage() {
  const results = useResults();
  const fields = useFields();
  const training = useTraining();
  const equivalents = useEquivalents();
  const { state, write } = useLaboState(results);
  const { a, b, mult, view, unknown } = state;
  const [tool, setTool] = useState<Tool>('codecarbon');
  const [prevA, setPrevA] = useState<Run | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const mobile = useMediaQuery('(max-width: 900px)');
  const reduced = useReducedMotionPref();
  const { revealed } = useShell();
  const meter = useSessionMeter();

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheetOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sheetOpen]);
  useEffect(() => {
    if (!mobile) setSheetOpen(false);
  }, [mobile]);

  // Compteur de session : chaque run ouvert ajoute son énergie médiane, une fois.
  useEffect(() => {
    for (const r of [a, b]) {
      if (!r) continue;
      const j = anyEnergyJ(r);
      if (j != null) meter.add(`run:${r.id}`, `${runShortLabel(results, r)} ouvert dans le Labo`, j, { once: true });
    }
  }, [a, b, results]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Applique une sélection à A ; B suit quand il est le jumeau de A, ou la grille. */
  const onSelect = useCallback(
    (patch: Partial<Selection>) => {
      const na = resolveSelection(results, { ...selOf(a), ...patch });
      if (!na || na.id === a.id) return;
      let nb: Run | null = b;
      if (b) {
        const twinOfA = suggestedPartner(results, a)?.id === b.id;
        if (patch.algo && patch.algo !== a.algo) nb = twinOfA ? suggestedPartner(results, na) ?? null : b;
        else if ((patch.n != null || patch.nt != null) && b.algo !== 'algo3' && na.params.n != null)
          nb = resolveSelection(results, { ...selOf(b), n: na.params.n, nt: na.params.nt }) ?? b;
        else if (patch.variant && twinOfA) nb = suggestedPartner(results, na) ?? null;
        if (nb && nb.id === na.id) nb = suggestedPartner(results, na) ?? null;
      }
      setPrevA(a);
      write({ a: na, b: nb });
    },
    [results, a, b, write],
  );

  const openRun = useCallback(
    (r: Run) => {
      setPrevA(null);
      write({ a: r, b: null });
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    },
    [write, reduced],
  );

  const comment = sayFor({ results, a, b, prevA, tool });
  const pulse = `${a.id}|${b?.id ?? ''}|${mult}|${tool}`;
  const ripple = `${a.id}|${b?.id ?? ''}`;
  const showTraining = (a.algo === 'algo3' || b?.algo === 'algo3') && training.status !== 'missing';

  const rise = reduced ? riseVariantsReduced : riseVariants;
  const go = revealed ? 'visible' : 'hidden';

  const more = (
    <RailMore
      results={results}
      a={a}
      b={b}
      onSelect={onSelect}
      mult={mult}
      onMult={(m) => write({ mult: m })}
      onCompare={(r) => {
        setPrevA(null);
        write({ b: r });
      }}
      onSwap={() => b && write({ a: b, b: a })}
    />
  );

  return (
    <div className={styles.page}>
      <div className={`u-field-tissue ${styles.lip}`} aria-hidden>
        <WaveEdge to="sky" variant={2} />
      </div>

      <section className={`u-field-sky u-grain ${styles.bench}`} aria-labelledby="labo-titre">
        <div className="u-wrap">
          <header className={styles.intro}>
            <motion.h1 id="labo-titre" className={styles.h1} variants={rise} initial="hidden" animate={go} custom={0.05}>
              Et si on affine la grille ?
            </motion.h1>
            <motion.p className={`u-lede ${styles.lede}`} variants={rise} initial="hidden" animate={go} custom={0.18}>
              Plus de points, c’est une tumeur plus nette. C’est aussi beaucoup plus de travail. Appuie sur une touche et
              regarde les machines.
            </motion.p>
            {unknown.length > 0 && (
              <p className={styles.unknown} role="status">
                Run introuvable : <b>{unknown.join(', ')}</b>. On affiche celui par défaut.
              </p>
            )}
          </header>

          <div className={styles.grid} data-compare={!!b || undefined}>
            <motion.aside className={styles.rail} aria-label="Réglages" variants={rise} initial="hidden" animate={go} custom={0.28}>
              <RailMain results={results} a={a} b={b} onSelect={onSelect} comment={comment} />
              {mobile ? (
                <Button variant="sticker" picto="gear" onClick={() => setSheetOpen(true)} aria-expanded={sheetOpen} aria-controls="labo-sheet">
                  Plus de réglages
                </Button>
              ) : (
                more
              )}
            </motion.aside>

            <motion.div className={styles.viewerCol} variants={rise} initial="hidden" animate={go} custom={0.4}>
              <Viewer results={results} fields={fields} a={a} b={b} view={view} onView={(v) => write({ view: v })} ripple={ripple} onTryGrid={(n) => onSelect({ n })} />
            </motion.div>

            <motion.div className={styles.sheetCol} variants={rise} initial="hidden" animate={go} custom={0.52}>
              <RunSheet
                results={results}
                a={a}
                b={b}
                mult={mult}
                tool={tool}
                onTool={setTool}
                equivalents={equivalents}
                onOpen={openRun}
                pulse={pulse}
              />
            </motion.div>
          </div>
        </div>
        <WaveEdge to="paper" variant={1} />
      </section>

      <section className={`u-field-paper ${styles.paperField}`}>
        <AnimatePresence initial={false}>
          {showTraining && (
            <motion.div
              key="training"
              className={styles.trainingWrap}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.4, ease: easeOut }}
            >
              <div className="u-wrap">
                <section className={styles.row} aria-labelledby="labo-train">
                  <header className={styles.rowHead}>
                    <h2 id="labo-train">Il apprend avant de calculer</h2>
                    <p className="u-lede">
                      Le réseau de neurones paie d’avance : la perte dégringole, l’énergie grimpe à vitesse constante
                      jusqu’à la dernière itération. Glisse sur la courbe.
                    </p>
                  </header>
                  <AsyncGate state={training} loading={<ThinkingSkeleton height={300} algo="algo3" label="je retrouve mes courbes…" />}>
                    {(tf) => {
                      const items = trainingItems(tf, [a, b], results);
                      return items.length ? (
                        <Training results={results} items={items} />
                      ) : (
                        <p className={styles.muted}>Pas de courbe d’entraînement publiée pour ce réseau.</p>
                      );
                    }}
                  </AsyncGate>
                </section>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="u-wrap">
          <Measures results={results} runs={b ? [a, b] : [a]} />
        </div>
        <WaveEdge to="mint" variant={3} />
      </section>

      <Protocol results={results} run={a} tool={tool} equivalents={equivalents} onOpen={openRun} />

      <AnimatePresence>
        {mobile && sheetOpen && (
          <>
            <motion.div
              key="backdrop"
              className={styles.backdrop}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: easeOut }}
              onClick={() => setSheetOpen(false)}
            />
            <motion.div
              key="sheet"
              id="labo-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Plus de réglages"
              className={styles.bottomSheet}
              initial={reduced ? { opacity: 0 } : { y: '100%' }}
              animate={reduced ? { opacity: 1 } : { y: 0 }}
              exit={reduced ? { opacity: 0 } : { y: '100%' }}
              transition={{ duration: reduced ? 0.15 : 0.42, ease: easeIO }}
            >
              <WaveEdge to="paper" variant={0} position="top" />
              <div className={styles.sheetScroll}>
                <div className={styles.sheetBar}>
                  <h2 className={styles.sheetTitle}>Réglages</h2>
                  <Button variant="sticker" onClick={() => setSheetOpen(false)}>
                    Fermer
                  </Button>
                </div>
                {more}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
