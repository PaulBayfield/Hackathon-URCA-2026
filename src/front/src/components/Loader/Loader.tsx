/**
 * Chargement initial (DESIGN §6), remplace « Acquisition ». Aplat --tissue :
 * la plaque URCA tombe (ressort), puis une petite foule de cellules apparaît en
 * ondulation depuis le centre (même geste que les touches du Labo). La foule
 * est un vrai Fisher-KPP (paramètres du problème) avancé jusqu'à t ≈ 2,5.
 * Reste affiché pendant le chargement RÉEL (plancher 600 ms, l'AppShell gère).
 * Sortie : l'aplat remonte. Mouvement réduit : affichage statique.
 * Monté par l'AppShell : <BootLoader results={…} />
 */
import { useMemo } from 'react';
import { motion } from 'motion/react';
import { easeIO, springPop } from '../../lib/motion';
import { makeMiniSim } from '../../lib/fkppMini';
import { useReducedMotionPref } from '../../lib/motionPreference';
import type { ResultsFile } from '../../data/types';
import { CellCrowd, CellPatch } from '../CellPatch';
import styles from './Loader.module.css';

export interface LoaderStep {
  label: string;
  done: boolean;
}

export function BootLoader({ results }: { results: ResultsFile | null; steps?: LoaderStep[] }) {
  const reduced = useReducedMotionPref();
  const p = results?.problem;
  const sim = useMemo(() => {
    const s = makeMiniSim(48, p ? { D: p.D, rho: p.rho } : undefined);
    s.advance(2.5);
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.D, p?.rho]);

  return (
    <motion.div
      className={`${styles.root} u-grain`}
      role="status"
      aria-live="polite"
      aria-label="Chargement des mesures"
      initial={false}
      exit={reduced ? { opacity: 0, transition: { duration: 0.15 } } : { y: '-100%', transition: { duration: 0.48, ease: easeIO } }}
    >
      <div className={styles.stack}>
        <motion.span
          className={styles.plate}
          initial={reduced ? false : { y: -120, rotate: 6, opacity: 0 }}
          animate={{ y: 0, rotate: -2, opacity: 1 }}
          transition={springPop}
        >
          <img src="/assets/URCA_original.png" alt="Université de Reims Champagne-Ardenne" />
        </motion.span>
        <CellPatch className={styles.patch} radius="44px 52px 40px 56px" shadow={3}>
          <CellCrowd sample={sim.at} ripple={reduced ? undefined : 'boot'} pitch={24} ariaLabel="Une petite tumeur en cellules, calculée à t = 2,5" />
        </CellPatch>
        <p className={styles.caption}>On fait pousser la tumeur…</p>
      </div>
    </motion.div>
  );
}

/** @deprecated v1 — alias de BootLoader. */
export const AcquisitionLoader = BootLoader;
