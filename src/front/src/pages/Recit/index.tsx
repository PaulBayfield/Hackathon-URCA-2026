/**
 * Page « Récit » (`/`) — l'explorable pour le jury (DESIGN v2 §7.1).
 * Aplats : tissue (héros + équation) → sun (trois méthodes) → paper
 * (mesurer, ×N) → mint (contrôle) → sky (deux portes) → pied de page ink.
 */
import 'lenis/dist/lenis.css';
import { useResults } from '../../data';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { Hero } from './Hero';
import { EquationScene } from './scene/EquationScene';
import { CastScene } from './scene/CastScene';
import { Measure } from './Measure';
import { Duel } from './Duel';
import { Gate } from './Gate';
import { Doors } from './Doors';
import { useLenis } from './lib/hooks';
import styles from './Recit.module.css';

export default function RecitPage() {
  const results = useResults();
  const reduced = useReducedMotionPref();
  useLenis(!reduced);

  return (
    <div className={styles.page}>
      <Hero results={results} reduced={reduced} />
      <EquationScene results={results} reduced={reduced} />
      <CastScene results={results} reduced={reduced} />
      <Measure results={results} reduced={reduced} />
      <Duel results={results} reduced={reduced} />
      <Gate results={results} reduced={reduced} />
      <Doors results={results} reduced={reduced} />
    </div>
  );
}
