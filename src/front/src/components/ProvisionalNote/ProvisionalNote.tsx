/**
 * Note autocollante « Chiffres provisoires » (DESIGN §6), remplace MockBanner.
 * Affichée tant que results.meta.isMock : --sun, 3 px, +2°, scotch dessiné,
 * Shantell 700. Non masquable ; compacte en mobile (« provisoire »).
 * Montée par l'AppShell uniquement.
 */
import { useDataSource, useResultsState } from '../../data/DataProvider';
import styles from './ProvisionalNote.module.css';

export function ProvisionalNote() {
  const { state } = useResultsState();
  const source = useDataSource();
  if (state.status !== 'ready' || !state.data.meta.isMock) return null;
  const fallback = source?.origin === 'mock-fallback';
  const full = fallback ? 'Chiffres provisoires : aucune mesure dans /data pour l’instant' : 'Chiffres provisoires : en attente des vraies mesures';
  return (
    <aside className={styles.note} role="note" aria-label={full} title={state.data.meta.notes}>
      <span className={styles.tape} aria-hidden />
      <span className={styles.full} aria-hidden>
        {full}
      </span>
      <span className={styles.short} aria-hidden>
        provisoire
      </span>
    </aside>
  );
}
