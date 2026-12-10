/**
 * États de données v2 (DESIGN §8). Jamais d'écran blanc, jamais de spinner.
 *
 *   <AsyncGate state={useFields()} missing={<EmptyState algo="algo2">…</EmptyState>}>
 *     {(fields) => <Viewer fields={fields} />}
 *   </AsyncGate>
 *
 *   <ThinkingSkeleton height={240} algo="algo1" />   axes en tirets + personnage « je calcule… »
 *   <EmptyState algo="algo2">Les mesures des éléments finis ne sont pas encore arrivées.</EmptyState>
 *   <DataErrorScreen error={err} onRetry={retry} />  plein écran (AppShell) : machine en surchauffe / éteinte
 *   <InlineError error={err} />                      dans une section
 */
import type { ReactNode } from 'react';
import type { AsyncState } from '../../data/load';
import { ContractError, DATA_BASES, MissingFileError } from '../../data/load';
import type { AlgoId } from '../../data/types';
import { MethodCharacter } from '../Method';
import { Machine } from '../Machine';
import { Bubble, Button, Sticker, TextLink } from '../Controls';
import styles from './DataState.module.css';

export function ThinkingSkeleton({ height = 220, label = 'je calcule…', algo = 'algo1' }: { height?: number | string; label?: string; algo?: AlgoId }) {
  return (
    <div className={styles.skeleton} style={{ height }} role="status" aria-label={label}>
      <span className={styles.axisX} aria-hidden />
      <span className={styles.axisY} aria-hidden />
      <div className={styles.thinker} aria-hidden>
        <Bubble tail="bottom-left" className={styles.thinkBubble}>
          {label}
        </Bubble>
        <MethodCharacter algo={algo} pose="think" height={96} />
      </div>
    </div>
  );
}

/** @deprecated v1 — alias de ThinkingSkeleton. */
export function LoadingSweep({ height = 200, label = 'je calcule…' }: { height?: number | string; label?: string }) {
  return <ThinkingSkeleton height={height} label={label} />;
}

export function EmptyState({ children, algo }: { children: ReactNode; algo?: AlgoId }) {
  return (
    <div className={styles.empty} role="note">
      {algo && <MethodCharacter algo={algo} pose="sit" mood="flat" height={90} />}
      <Bubble tail={algo ? 'left' : 'none'} className={styles.emptyBubble}>
        {children}
      </Bubble>
    </div>
  );
}

function errorDetails(error: Error) {
  if (error instanceof ContractError) {
    return { kind: 'contract' as const, title: 'Le fichier de données ne respecte pas le contrat.', file: error.file, issues: error.issues };
  }
  if (error instanceof MissingFileError) {
    return { kind: 'missing' as const, title: `Données introuvables à ${error.url}`, file: error.url, issues: [] as string[] };
  }
  return { kind: 'other' as const, title: 'Erreur inattendue au chargement des données.', file: '', issues: [error.message] };
}

export function InlineError({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const d = errorDetails(error);
  return (
    <Sticker className={styles.inline} radius={18} shadow={2} tilt={-0.5}>
      <div role="alert">
        <p className={styles.inlineTitle}>{d.title}</p>
        {d.issues.length > 0 && (
          <ul className={styles.issues}>
            {d.issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
        {onRetry && (
          <TextLink onClick={onRetry} className={styles.retry}>
            Réessayer
          </TextLink>
        )}
      </div>
    </Sticker>
  );
}

export function DataErrorScreen({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const d = errorDetails(error);
  const useMock = () => {
    const u = new URL(window.location.href);
    u.searchParams.set('data', 'mock');
    window.location.assign(u.toString());
  };
  return (
    <main className={`u-field-tissue u-grain ${styles.screen}`} role="alert">
      <div className={`u-wrap ${styles.screenGrid}`}>
        <Machine heat={d.kind === 'missing' ? 0 : 1} off={d.kind === 'missing'} size={240} screen={d.kind === 'missing' ? undefined : 'contrat ?'} />
        <div className={styles.screenText}>
          <h1>{d.title}</h1>
          {d.issues.length > 0 && (
            <Sticker className={styles.issuesCard} radius={18} shadow={2}>
              {d.file && <p className={styles.file}>{d.file}</p>}
              <ul className={styles.issues}>
                {d.issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </Sticker>
          )}
          <p>
            Le format attendu est décrit dans <code>src/front/docs/DATA_CONTRACT.md</code>. Pour vérifier un fichier :{' '}
            <code>python src/front/integration/export_results.py check results.json</code> (voir <code>integration/README.md</code>).
          </p>
          <div className={styles.actions}>
            <Button onClick={onRetry}>Réessayer</Button>
            <TextLink onClick={useMock}>Afficher les données fictives ({DATA_BASES.mock})</TextLink>
          </div>
        </div>
      </div>
    </main>
  );
}

export interface AsyncGateProps<T> {
  state: AsyncState<T>;
  children: (data: T) => ReactNode;
  /** Fichier optionnel absent : section masquée par défaut (null). */
  missing?: ReactNode;
  loading?: ReactNode;
  error?: (e: Error) => ReactNode;
}

export function AsyncGate<T>({ state, children, missing = null, loading, error }: AsyncGateProps<T>) {
  switch (state.status) {
    case 'ready':
      return <>{children(state.data)}</>;
    case 'missing':
      return <>{missing}</>;
    case 'error':
      return <>{error ? error(state.error) : <InlineError error={state.error} />}</>;
    default:
      return <>{loading ?? <ThinkingSkeleton />}</>;
  }
}
