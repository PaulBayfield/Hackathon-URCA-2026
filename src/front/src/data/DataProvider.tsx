/**
 * Fournisseur de données + hooks typés.
 *
 *   <DataProvider>  charge results.json une fois au démarrage (AppShell l'enveloppe).
 *
 *   useResultsState()  → { state: AsyncState<ResultsFile>, source, retry }
 *   useResults()       → ResultsFile (garanti : les pages ne sont rendues qu'une
 *                        fois results.json prêt ; sinon l'AppShell affiche
 *                        chargement / erreur)
 *   useDataSource()    → DataSource | null
 *   useFields()        → AsyncState<FieldsFile>       (optionnel, chargé à la demande)
 *   useTraining()      → AsyncState<TrainingFile>     (optionnel)
 *   useEquivalents()   → AsyncState<EquivalentsFile>  (optionnel)
 *
 * Un fichier optionnel absent donne { status: 'missing' } : masquer la section.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  annexUrl,
  clearDataCache,
  loadAnnex,
  loadResults,
  MissingFileError,
  type AnnexKind,
  type AsyncState,
  type DataSource,
} from './load';
import type { EquivalentsFile, FieldsFile, ResultsFile, TrainingFile } from './types';
import { checkConsistency } from './selectors';

interface DataCtx {
  state: AsyncState<ResultsFile>;
  source: DataSource | null;
  retry: () => void;
}

const DataContext = createContext<DataCtx | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AsyncState<ResultsFile>>({ status: 'loading' });
  const [source, setSource] = useState<DataSource | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: 'loading' });
    loadResults(ctrl.signal)
      .then(({ results, source }) => {
        if (ctrl.signal.aborted) return;
        for (const w of checkConsistency(results)) console.warn('[données]', w);
        setSource(source);
        setState({ status: 'ready', data: results });
      })
      .catch((error: Error) => {
        if (ctrl.signal.aborted || error.name === 'AbortError') return;
        setState({ status: 'error', error });
      });
    return () => ctrl.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    clearDataCache();
    setAttempt((a) => a + 1);
  }, []);

  const value = useMemo(() => ({ state, source, retry }), [state, source, retry]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

function useDataCtx(): DataCtx {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useResults* doit être utilisé sous <DataProvider>.');
  return ctx;
}

export function useResultsState(): DataCtx {
  return useDataCtx();
}

/** results.json validé. À utiliser dans les pages (rendues seulement quand prêt). */
export function useResults(): ResultsFile {
  const { state } = useDataCtx();
  if (state.status !== 'ready') {
    throw new Error('useResults() appelé avant le chargement de results.json (utiliser useResultsState()).');
  }
  return state.data;
}

export function useDataSource(): DataSource | null {
  return useDataCtx().source;
}

function useAnnex<T>(kind: AnnexKind): AsyncState<T> {
  const { state, source } = useDataCtx();
  const url = state.status === 'ready' && source ? annexUrl(state.data, source, kind) : null;
  const [annex, setAnnex] = useState<{ url: string | null; state: AsyncState<T> }>({
    url: null,
    state: { status: 'loading' },
  });

  useEffect(() => {
    if (state.status !== 'ready') return;
    if (!url) {
      setAnnex({ url, state: { status: 'missing' } });
      return;
    }
    let alive = true;
    setAnnex({ url, state: { status: 'loading' } });
    (loadAnnex(kind, url) as Promise<T>)
      .then((data) => alive && setAnnex({ url, state: { status: 'ready', data } }))
      .catch((error: Error) => {
        if (!alive) return;
        setAnnex({ url, state: error instanceof MissingFileError ? { status: 'missing' } : { status: 'error', error } });
      });
    return () => {
      alive = false;
    };
  }, [kind, url, state.status]);

  if (state.status === 'error') return { status: 'error', error: state.error };
  if (state.status !== 'ready' || annex.url !== url) return { status: 'loading' };
  return annex.state;
}

export const useFields = () => useAnnex<FieldsFile>('fields');
export const useTraining = () => useAnnex<TrainingFile>('training');
export const useEquivalents = () => useAnnex<EquivalentsFile>('equivalents');
