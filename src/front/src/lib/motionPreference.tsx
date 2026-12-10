/**
 * Préférence d'animation : système (prefers-reduced-motion) + bascule manuelle
 * du footer (« Animations : réduites / complètes », localStorage).
 *
 *   const reduced = useReducedMotionPref();   // boolean effectif
 *   const { preference, setPreference } = useMotionPreference();
 *
 * Le provider pose aussi <MotionConfig reducedMotion> et l'attribut
 * html[data-motion="reduced|full"] lu par global.css.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { readJSON, writeJSON } from './storage';

export type MotionPreference = 'system' | 'reduced' | 'full';

interface Ctx {
  preference: MotionPreference;
  setPreference: (p: MotionPreference) => void;
  /** Valeur effective : true = animations réduites. */
  reduced: boolean;
}

const MotionPrefContext = createContext<Ctx>({ preference: 'system', setPreference: () => {}, reduced: false });

const KEY = 'dc:motion';

function systemReduced(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function MotionPreferenceProvider({ children }: { children: ReactNode }) {
  const [preference, setPref] = useState<MotionPreference>(() => readJSON('local', KEY, 'system'));
  const [sys, setSys] = useState<boolean>(systemReduced);

  useEffect(() => {
    let mq: MediaQueryList | null = null;
    try {
      mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch {
      return;
    }
    const on = () => setSys(mq!.matches);
    mq.addEventListener('change', on);
    return () => mq!.removeEventListener('change', on);
  }, []);

  const reduced = preference === 'reduced' || (preference === 'system' && sys);

  useEffect(() => {
    const el = document.documentElement;
    if (preference === 'system') el.removeAttribute('data-motion');
    else el.setAttribute('data-motion', preference);
  }, [preference]);

  const setPreference = useCallback((p: MotionPreference) => {
    setPref(p);
    writeJSON('local', KEY, p);
  }, []);

  const value = useMemo(() => ({ preference, setPreference, reduced }), [preference, setPreference, reduced]);

  return (
    <MotionPrefContext.Provider value={value}>
      <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>{children}</MotionConfig>
    </MotionPrefContext.Provider>
  );
}

export function useMotionPreference(): Ctx {
  return useContext(MotionPrefContext);
}

/** true si les animations doivent être réduites (système OU choix manuel). */
export function useReducedMotionPref(): boolean {
  return useContext(MotionPrefContext).reduced;
}
