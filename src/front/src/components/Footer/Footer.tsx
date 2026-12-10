/**
 * Pied de page (DESIGN §6) : le seul aplat sombre (--ink). Logo URCA blanc,
 * crédit, équipe, liens (--sun), date des données en Atkinson, bascule des
 * animations, compteur de session (phrase + mini-machine). Monté par l'AppShell.
 */
import { Link } from 'react-router';
import { useDataSource, useResultsState } from '../../data/DataProvider';
import { formatDate } from '../../data/format';
import { useMotionPreference } from '../../lib/motionPreference';
import { LINKS, REPO_URL, TEAM } from '../../content/team';
import { WaveEdge } from '../WaveEdge';
import { SessionLine } from '../SessionMeter';
import styles from './Footer.module.css';

export function Footer() {
  const { state } = useResultsState();
  const source = useDataSource();
  const { reduced, setPreference } = useMotionPreference();
  const results = state.status === 'ready' ? state.data : null;

  return (
    <footer className={styles.footer}>
      <WaveEdge to="ink" variant={3} position="top" />
      <div className={`u-wrap ${styles.grid}`}>
        <div className={styles.brand}>
          <img src="/assets/URCA_white.png" alt="Université de Reims Champagne-Ardenne" className={styles.logo} width={150} />
          <p>Fait à Reims pendant le hackathon URCA 2026, avec CodeCarbon, Joule Profiler et ScimBa.</p>
          {TEAM.length > 0 && <p className={styles.team}>{TEAM.join(', ')}</p>}
        </div>
        <SessionLine />
        <ul className={styles.links}>
          <li>
            <Link to="/">Revenir à la tumeur</Link>
          </li>
          {LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} target="_blank" rel="noreferrer">
                {l.label}
              </a>
            </li>
          ))}
          <li>
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              Le dépôt Git
            </a>
          </li>
        </ul>
      </div>
      <div className={`u-wrap ${styles.meta}`}>
        <span>
          {results
            ? `Données ${results.meta.isMock ? 'provisoires' : 'mesurées'} du ${formatDate(results.meta.generatedAt)} (${source?.file ?? 'results.json'}, version ${results.schemaVersion}).`
            : 'Données en attente.'}
        </span>
        <button type="button" className={styles.toggle} onClick={() => setPreference(reduced ? 'full' : 'reduced')}>
          Animations : {reduced ? 'réduites' : 'complètes'}
        </button>
      </div>
    </footer>
  );
}
