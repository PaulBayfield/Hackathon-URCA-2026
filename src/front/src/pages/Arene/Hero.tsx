/**
 * En-tête de l'Arène (DESIGN v2 §7.2) : « Qui a le plus chauffé ? ».
 * À droite, la machine de mesure chauffe au niveau du run le plus gourmand
 * de la config choisie (elle secoue quand on change de réglage), entourée des
 * trois méthodes. La note manuscrite donne l'écart calculé, en ordres de grandeur.
 */
import { useMemo } from 'react';
import { motion } from 'motion/react';
import { Bubble, Button, DrawnUnderline, Flame, HandNote, Machine, MethodCharacter, TextLink, useShell } from '../../components';
import { excludedRuns, formatConfig, formatNumber, formatPercent, isComparable, runsForConfig } from '../../data';
import { heatFromJoules } from '../../lib/heat';
import { easeOut, springPop } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { useArena } from './state';
import { formatValue, useMedia, useSize, valueOf } from './lib';
import styles from './Arene.module.css';

export const SECTIONS = [
  { id: 'tableau', label: 'Qui consomme quoi' },
  { id: 'course', label: 'La course' },
  { id: 'ia', label: 'Entraîner ou résoudre ?' },
  { id: 'instruments', label: 'Les deux instruments' },
  { id: 'composants', label: "Où part l'énergie" },
  { id: 'taille', label: 'Le prix de la finesse' },
];

export function Hero({ showTaille }: { showTaille: boolean }) {
  const { results, config, tool, unit } = useArena();
  const { revealed } = useShell();
  const reduced = useReducedMotionPref();
  const go = revealed || reduced;
  const narrow = useMedia('(max-width: 900px)');
  // La troupe tient sur une ligne : on calcule les tailles depuis la largeur de la scène.
  const [stageRef, { width: stageW }] = useSize<HTMLDivElement>();
  const k = stageW > 0 ? Math.max(0.55, Math.min(1, stageW / 640)) : 1;
  const sz = (v: number) => Math.round(v * k);

  const pts = useMemo(() => {
    const runs = config ? runsForConfig(results, config) : results.runs;
    return runs
      .filter((r) => isComparable(r, tool))
      .map((r) => ({ r, j: r.energy[tool]!.totalJ.median, v: valueOf(results, r, tool, unit)! }))
      .filter((p) => p.v > 0)
      .sort((a, b) => a.v - b.v);
  }, [results, config, tool, unit]);

  const lo = pts[0];
  const hi = pts[pts.length - 1];
  const orders = lo && hi ? Math.log10(hi.v / lo.v) : 0;
  const excluded = excludedRuns(results).length;
  const shakeKey = `${config ? formatConfig(config.n, config.nt) : ''}-${tool}-${unit}`;

  const pop = (delay: number) =>
    reduced
      ? { initial: false as const }
      : {
          initial: { opacity: 0, y: 34, scale: 0.94 },
          animate: go ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 34, scale: 0.94 },
          transition: { ...springPop, delay, opacity: { duration: 0.3, ease: easeOut, delay } },
        };

  return (
    <header className={`u-field-paper ${styles.hero}`}>
      <div className={`u-wrap ${styles.heroGrid}`}>
        <div className={styles.heroText}>
          <motion.h1 className="u-hero-title" {...pop(0.05)}>
            Qui a le plus{' '}
            <DrawnUnderline delay={0.9} play={go}>
              chauffé&nbsp;?
            </DrawnUnderline>
          </motion.h1>
          <motion.p className="u-lede" {...pop(0.18)}>
            Même tumeur, mêmes paramètres, trois méthodes. Ici on ne regarde que la facture : l'énergie nette d'un calcul
            complet{config ? ` (${formatConfig(config.n, config.nt)})` : ''}, médiane de {results.protocol.repetitions} essais.
            Plus la flamme est grosse, plus la facture l'est.
          </motion.p>
          <motion.div className={styles.heroActions} {...pop(0.3)}>
            <Button href="#course">Lancer la course</Button>
            <TextLink href="#tableau">Voir qui consomme quoi</TextLink>
          </motion.div>
          <motion.nav className={styles.toc} aria-label="Sections de l'Arène" {...pop(0.42)}>
            {SECTIONS.filter((s) => s.id !== 'taille' || showTaille).map((s) => (
              <a key={s.id} href={`#${s.id}`} className="u-tag">
                {s.label}
              </a>
            ))}
          </motion.nav>
          {excluded > 0 && (
            <motion.p className={styles.heroFine} {...pop(0.5)}>
              {excluded} runs ratent le contrôle des {formatPercent(results.problem.validityThreshold, 2)} d'erreur : ils restent
              sur le banc, hors de tous les graphiques d'énergie.
            </motion.p>
          )}
        </div>

        <div ref={stageRef} className={styles.stage} aria-hidden>
          <div className={styles.stageTop}>
            {hi && !narrow && (
              <motion.div className={styles.stageBubble} {...pop(0.75)}>
                <Bubble tail="bottom-left" tilt={-2}>
                  Jusqu'à {formatValue(unit, hi.v)} pour un seul calcul. Je transpire.
                </Bubble>
              </motion.div>
            )}
          </div>
          <div className={styles.cast}>
            <motion.div className={styles.stageChar} {...pop(0.55)}>
              <span className={styles.breathe} style={{ animationDelay: '-0.4s' }}>
                <MethodCharacter algo="algo1" height={sz(124)} mood="smug" seed="hero-df" />
              </span>
            </motion.div>
            <motion.div className={styles.stageChar} {...pop(0.65)}>
              <span className={styles.breathe} style={{ animationDelay: '-1.3s' }}>
                <MethodCharacter algo="algo2" height={sz(108)} seed="hero-ef" />
              </span>
            </motion.div>
            <motion.div className={styles.stageMachine} {...pop(0.35)}>
              <span className={styles.machineFlame}>
                <Flame size={sz(42)} scale={hi ? 0.6 + 0.5 * heatFromJoules(hi.j) : 0.6} />
              </span>
              <Machine heat={hi ? heatFromJoules(hi.j) : 0.3} screen={config ? `n = ${config.n}` : 'PINN'} size={sz(220)} shake={shakeKey} />
            </motion.div>
            <motion.div className={styles.stageChar} {...pop(0.6)}>
              <span className={styles.breathe} style={{ animationDelay: '-2.1s' }}>
                <MethodCharacter algo="algo3" height={sz(112)} seed="hero-pinn" />
              </span>
            </motion.div>
            <span className={styles.ground} />
          </div>
          {/* La note vise le rang lui-même : l'écart va du plus petit au plus gros. */}
          {lo && hi && orders > 0.5 && (
            <HandNote className={styles.stageNote} tone="red" arrow="up" tilt={-2} delay={1.3} play={go}>
              {formatNumber(orders, { decimals: 1 })} ordres de grandeur entre le plus sobre et le plus gourmand
            </HandNote>
          )}
        </div>
      </div>
    </header>
  );
}
