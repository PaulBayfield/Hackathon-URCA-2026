/**
 * État partagé de l'Arène : réglages de la barre de contrôle (config,
 * instrument CodeCarbon | Joule Profiler, unité) synchronisés avec l'URL, et survol croisé
 * #instruments ↔ #tableau.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { configKey, configSpace, useResults, type Config, type ConfigSpace, type ResultsFile } from '../../data';
import type { ToolChoice, Unit } from './lib';

export interface ArenaState {
  results: ResultsFile;
  space: ConfigSpace;
  /** Config sélectionnée (jamais null si au moins une config existe). */
  config: Config | null;
  /** Mode « Toutes » (small multiples). */
  all: boolean;
  tool: ToolChoice;
  unit: Unit;
  setConfig: (c: Config) => void;
  setAll: () => void;
  setTool: (t: ToolChoice) => void;
  setUnit: (u: Unit) => void;
  hover: string | null;
  setHover: (id: string | null) => void;
}

const Ctx = createContext<ArenaState | null>(null);

// « both » (v1) est encore accepté dans les vieux liens : il retombe sur CodeCarbon.
const TOOL_PARAM: Record<string, ToolChoice> = { cc: 'codecarbon', jp: 'jouleProfiler' };

export function ArenaProvider({ children }: { children: ReactNode }) {
  const results = useResults();
  const space = useMemo(() => configSpace(results), [results]);
  const [params, setParams] = useSearchParams();
  const [hover, setHover] = useState<string | null>(null);

  const cfgParam = params.get('cfg');
  const all = cfgParam === 'all' && space.available.length > 1;
  const config = useMemo<Config | null>(() => {
    const m = cfgParam && /^(\d+)x(\d+)$/.exec(cfgParam);
    if (m && space.has(+m[1], +m[2])) return { n: +m[1], nt: +m[2] };
    return space.largest;
  }, [cfgParam, space]);
  const tool = TOOL_PARAM[params.get('outil') ?? ''] ?? 'codecarbon';
  const unit: Unit = params.get('unite') === 'co2' ? 'co2' : 'energy';

  const patch = useCallback(
    (key: string, value: string | null) =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          if (value == null) next.delete(key);
          else next.set(key, value);
          return next;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams],
  );

  const value = useMemo<ArenaState>(
    () => ({
      results,
      space,
      config,
      all,
      tool,
      unit,
      setConfig: (c) => patch('cfg', configKey(c)),
      setAll: () => patch('cfg', all ? (space.largest ? configKey(space.largest) : null) : 'all'),
      setTool: (t) => patch('outil', t === 'jouleProfiler' ? 'jp' : null),
      setUnit: (u) => patch('unite', u === 'energy' ? null : 'co2'),
      hover,
      setHover,
    }),
    [results, space, config, all, tool, unit, patch, hover],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useArena(): ArenaState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useArena hors de ArenaProvider');
  return v;
}
