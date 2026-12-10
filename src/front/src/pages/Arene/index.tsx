/**
 * Page « Arène » (/arene), DESIGN v2 §7.2 — comparaisons d'énergie :
 * #tableau (paper) · #course (sun, le moment orchestré) · #ia (paper) ·
 * #instruments (sky) · #composants et #taille (paper).
 * Réglages dans l'URL : /arene?cfg=64x200&outil=jp&unite=co2#course
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { useShell } from '../../components';
import { ArenaProvider, useArena } from './state';
import { ControlBar } from './ControlBar';
import { Hero } from './Hero';
import { Tableau } from './tableau/Tableau';
import { Course } from './course/Course';
import { Ia } from './ia/Ia';
import { Instruments } from './instruments/Instruments';
import { Composants } from './composants/Composants';
import { Taille } from './taille/Taille';
import styles from './Arene.module.css';

function Arena() {
  const { space } = useArena();
  const { hash } = useLocation();
  const { revealed } = useShell();
  const showTaille = space.available.length > 1;

  // Ancre profonde (/arene#course) : on y va une fois la page révélée.
  useEffect(() => {
    if (!revealed || !hash) return;
    const t = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }), 650);
    return () => window.clearTimeout(t);
  }, [revealed]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={styles.page}>
      <Hero showTaille={showTaille} />
      <ControlBar />
      <Tableau />
      <Course />
      <Ia />
      <Instruments />
      <Composants last={!showTaille} />
      {showTaille && <Taille />}
    </div>
  );
}

export default function ArenePage() {
  return (
    <ArenaProvider>
      <Arena />
    </ArenaProvider>
  );
}
