/**
 * Transitions de route (DESIGN §5.5).
 *  - <AnimatedOutlet/> : la page sortante descend de 12 px et s'efface (220 ms) ;
 *    la nouvelle entre à ~60 % du volet. Scroll remis à 0 (sauf retour / ancre).
 *  - <FieldWipe/> : volet d'aplat ondulé de la couleur d'ARRIVÉE (Récit tissue,
 *    Arène sun, Labo sky), bordé d'une vague en haut, qui monte du bas puis sort
 *    par le haut (480 ms + 480 ms, easeIO). Au centre, le picto de la page (96 px)
 *    fait un petit saut. Remplace ScanCurtain.
 * Mouvement réduit : fondu enchaîné de 150 ms, sans volet.
 * Montés par l'AppShell uniquement.
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType, useOutlet } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { easeIO, pageVariants, pageVariantsReduced, springPop } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { routeFor, type RouteDef } from '../../routes';
import { Picto } from '../Picto';
import styles from './PageTransition.module.css';

export function AnimatedOutlet() {
  const location = useLocation();
  const navType = useNavigationType();
  const outlet = useOutlet();
  const reduced = useReducedMotionPref();
  const key = routeFor(location.pathname)?.path ?? location.pathname;

  return (
    <AnimatePresence
      mode="wait"
      initial={false}
      onExitComplete={() => {
        if (navType !== 'POP' && !location.hash) window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }}
    >
      <motion.div key={key} className={styles.page} variants={reduced ? pageVariantsReduced : pageVariants} initial="initial" animate="enter" exit="exit">
        {outlet}
      </motion.div>
    </AnimatePresence>
  );
}

export function FieldWipe() {
  const { pathname } = useLocation();
  const reduced = useReducedMotionPref();
  const route = routeFor(pathname);
  const first = useRef(true);
  const [run, setRun] = useState<{ id: number; route: RouteDef } | null>(null);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced || !route) return;
    setRun({ id: Date.now(), route });
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AnimatePresence>
      {run && (
        <motion.div
          key={run.id}
          className={styles.wipe}
          aria-hidden
          style={{ background: `var(--${run.route.field})` }}
          initial={{ y: '110%' }}
          animate={{ y: ['110%', '0%', '0%', '-120%'] }}
          transition={{ duration: 1.1, times: [0, 0.42, 0.55, 1], ease: [easeIO, easeIO, easeIO] }}
          onAnimationComplete={() => setRun((r) => (r?.id === run.id ? null : r))}
        >
          <svg className={styles.waveTop} viewBox="0 0 1440 60" preserveAspectRatio="none">
            <path d="M0 30C120 0 240 60 360 30S600 0 720 30 960 60 1080 30 1320 0 1440 30V60H0z" style={{ fill: `var(--${run.route.field})` }} />
          </svg>
          <svg className={styles.waveBottom} viewBox="0 0 1440 60" preserveAspectRatio="none">
            <path d="M0 34C160 60 300 4 480 26S800 60 980 30 1300 6 1440 28V60H0z" style={{ fill: `var(--${run.route.field})` }} />
          </svg>
          <motion.span
            className={styles.badge}
            initial={{ y: 0, rotate: 0 }}
            animate={{ y: [0, -26, 0], rotate: [0, -6, 0] }}
            transition={{ delay: 0.32, duration: 0.5, ease: easeIO }}
          >
            <Picto name={run.route.picto} size={96} />
          </motion.span>
          <motion.span className={styles.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springPop, delay: 0.38 }}>
            {run.route.label}
          </motion.span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** @deprecated v1 — alias de FieldWipe. */
export const ScanCurtain = FieldWipe;
