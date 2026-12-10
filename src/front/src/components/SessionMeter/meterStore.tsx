/**
 * Store du « compteur de chaleur » (DESIGN §4.2) : l'énergie qu'AURAIT
 * consommée notre machine de mesure pour tout ce que la page a simulé ou
 * affiché depuis l'arrivée du visiteur. Persisté en sessionStorage.
 *
 *   const add = useMeterAdd();   // stable ; useSessionMeter() pour lire le total
 *   add('run:algo1-lu-n128-nt400', 'DF LU 128/400 ouvert', joules, { once: true });
 *   add('sim:recit', 'Simulation du Récit', joulesParPas);   // s'accumule
 *
 * Les ajouts à haute fréquence (pas de simulation) sont tamponnés et
 * publiés au plus toutes les 250 ms.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { readJSON, writeJSON } from '../../lib/storage';

export interface MeterEntry {
  key: string;
  label: string;
  joules: number;
  /** Nombre d'apports cumulés sous cette clé. */
  count: number;
  /** Date du dernier apport (ms). */
  at: number;
}

interface MeterState {
  totalJ: number;
  entries: MeterEntry[];
}

export interface SessionMeterApi extends MeterState {
  /** Ajoute `joules` sous `key`. `once` : ignoré si la clé existe déjà (un run vu une fois). */
  add: (key: string, label: string, joules: number, opts?: { once?: boolean }) => void;
  /** Les apports les plus récents (popover : 5 derniers). */
  recent: (k?: number) => MeterEntry[];
  reset: () => void;
}

const KEY = 'dc:session-meter';
const FLUSH_MS = 250;

const Ctx = createContext<SessionMeterApi | null>(null);
/**
 * `add` seul, stable : les pages qui ne font qu'alimenter le compteur ne se
 * re-rendent pas à chaque publication (toutes les 250 ms pendant une simulation).
 */
const AddCtx = createContext<SessionMeterApi['add'] | null>(null);

export function SessionMeterProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MeterState>(() => readJSON('session', KEY, { totalJ: 0, entries: [] }));
  const pending = useRef(new Map<string, { label: string; joules: number; count: number; once: boolean }>());
  const timer = useRef<number | null>(null);
  const known = useRef(new Set(state.entries.map((e) => e.key)));

  const flush = useCallback(() => {
    timer.current = null;
    if (!pending.current.size) return;
    const batch = pending.current;
    pending.current = new Map();
    setState((prev) => {
      const map = new Map(prev.entries.map((e) => [e.key, e]));
      let total = prev.totalJ;
      const now = Date.now();
      for (const [key, p] of batch) {
        const cur = map.get(key);
        if (cur && p.once) continue;
        total += p.joules;
        map.set(key, cur
          ? { ...cur, joules: cur.joules + p.joules, count: cur.count + p.count, at: now }
          : { key, label: p.label, joules: p.joules, count: p.count, at: now });
      }
      const next = { totalJ: total, entries: [...map.values()].sort((a, b) => b.at - a.at).slice(0, 50) };
      writeJSON('session', KEY, next);
      return next;
    });
  }, []);

  const add = useCallback<SessionMeterApi['add']>(
    (key, label, joules, opts) => {
      if (!(joules > 0) || !Number.isFinite(joules)) return;
      const once = !!opts?.once;
      if (once && known.current.has(key)) return;
      known.current.add(key);
      const p = pending.current.get(key);
      if (p) {
        if (once) return;
        p.joules += joules;
        p.count += 1;
      } else pending.current.set(key, { label, joules, count: 1, once });
      if (timer.current == null) timer.current = window.setTimeout(flush, FLUSH_MS);
    },
    [flush],
  );

  useEffect(() => () => { if (timer.current != null) window.clearTimeout(timer.current); }, []);

  const reset = useCallback(() => {
    pending.current.clear();
    known.current.clear();
    const empty = { totalJ: 0, entries: [] };
    writeJSON('session', KEY, empty);
    setState(empty);
  }, []);

  const recent = useCallback((k = 5) => state.entries.slice(0, k), [state.entries]);

  const api = useMemo(() => ({ ...state, add, recent, reset }), [state, add, recent, reset]);
  return (
    <AddCtx.Provider value={add}>
      <Ctx.Provider value={api}>{children}</Ctx.Provider>
    </AddCtx.Provider>
  );
}

/** `meter.add` stable, sans abonnement au total (préférer pour alimenter le compteur). */
export function useMeterAdd(): SessionMeterApi['add'] {
  const add = useContext(AddCtx);
  if (!add) throw new Error('useMeterAdd doit être utilisé sous <SessionMeterProvider>.');
  return add;
}

export function useSessionMeter(): SessionMeterApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSessionMeter doit être utilisé sous <SessionMeterProvider>.');
  return c;
}
