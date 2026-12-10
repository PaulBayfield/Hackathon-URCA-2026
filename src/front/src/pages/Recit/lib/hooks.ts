import { useEffect, useMemo, useState, type RefObject } from 'react';
import Lenis from 'lenis';
import { anyEnergyJ, configSpace, energyJ, findRun, isComparable, referenceRun, speedup, type ResultsFile, type Run, type Tool } from '../../../data';
import { subscribeTicker } from '../../../lib/ticker';
import type { SimParams } from '../sim/fkpp';

/** true tant que l'élément est (à peu près) visible. */
export function useInViewport(ref: RefObject<Element | null>, rootMargin = '0px'): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin]);
  return inView;
}

/** Paramètres du problème (results.problem) pour le solveur du navigateur. */
export function useProblem(results: ResultsFile) {
  return useMemo(() => {
    const p = results.problem;
    const ref = referenceRun(results);
    const nt = p.reference.nt || 400;
    const N = Math.min(129, (p.reference.n || 128) + 1);
    const base: SimParams = { D: p.D, rho: p.rho, T: p.T, sigma: p.sigma, A: p.A, cx: 0.5, cy: 0.5, nt };
    const refJ = ref ? anyEnergyJ(ref) : null;
    /** Énergie mesurée d'un pas du run de référence (J) : E(ref) / nt. */
    const perStepJ = refJ != null ? refJ / nt : null;
    return { base, N, nt, ref, refJ, perStepJ };
  }, [results]);
}

export interface Duel {
  naive: Run;
  lu: Run;
  n: number;
  nt: number;
  tool: Tool;
  ratio: number;
  /** Tous les rapports naïf / LU mesurés (une valeur par configuration). */
  ratios: number[];
}

/**
 * Le duel naïf / LU de l'algo 1 à la plus grande configuration commune :
 * sert au « 25 fois » du héros et aux deux machines de §5.4. Calculé, jamais écrit.
 */
export function useDuel(results: ResultsFile): Duel | null {
  return useMemo(() => {
    const space = configSpace(results);
    const pairs: Array<{ naive: Run; lu: Run; n: number; nt: number }> = [];
    for (const c of space.available) {
      const naive = findRun(results, { algo: 'algo1', variant: 'naive', n: c.n, nt: c.nt });
      const lu = findRun(results, { algo: 'algo1', variant: 'lu', n: c.n, nt: c.nt });
      if (naive && lu && isComparable(naive) && isComparable(lu)) pairs.push({ naive, lu, n: c.n, nt: c.nt });
    }
    if (!pairs.length) return null;
    const size = (p: { n: number; nt: number }) => (p.n + 1) ** 2 * p.nt;
    pairs.sort((a, b) => size(b) - size(a));
    const pick = pairs[0];
    const tool: Tool = energyJ(pick.naive, 'codecarbon') != null && energyJ(pick.lu, 'codecarbon') != null ? 'codecarbon' : 'jouleProfiler';
    const ratio = speedup(pick.naive, pick.lu, tool);
    if (ratio == null || !Number.isFinite(ratio)) return null;
    const ratios = pairs.map((p) => speedup(p.naive, p.lu, tool)).filter((x): x is number => x != null && Number.isFinite(x));
    return { ...pick, tool, ratio, ratios };
  }, [results]);
}

/** Lissage du scroll (lenis), désactivé en reduced-motion. Lié à la boucle rAF unique. */
export function useLenis(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let lenis: Lenis | null = null;
    try {
      lenis = new Lenis({ autoRaf: false, lerp: 0.12, smoothWheel: true });
    } catch {
      return;
    }
    const unsub = subscribeTicker((_dt, now) => lenis?.raf(now * 1000));
    return () => {
      unsub();
      lenis?.destroy();
    };
  }, [enabled]);
}

/** Largeur ≤ breakpoint (mise en page empilée). */
export function useNarrow(q = '(max-width: 900px)'): boolean {
  const [narrow, setNarrow] = useState(() => {
    try {
      return window.matchMedia(q).matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia(q);
    } catch {
      return;
    }
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return narrow;
}

/**
 * Étape active d'un récit scrollé : l'élément `[data-step]` dont le centre
 * est le plus proche de la ligne de lecture (42 % de la hauteur, 72 % en
 * mobile, sous la scène collante). Calcul au scroll (rAF), pour qu'un saut
 * (ancre, clavier) ne puisse pas « enjamber » une étape.
 */
export function useActiveStep<T extends string>(root: RefObject<HTMLElement | null>, fallback: T, line = 0.42, lineNarrow = 0.72): T {
  const [step, setStep] = useState<T>(fallback);
  const narrow = useNarrow();
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const steps = Array.from(el.querySelectorAll<HTMLElement>('[data-step]'));
    let raf = 0;
    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      const y = vh * (narrow ? lineNarrow : line);
      let best: T | null = null;
      let bestD = Infinity;
      for (const s of steps) {
        const r = s.getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh) continue;
        const dist = r.top <= y && r.bottom >= y ? 0 : Math.min(Math.abs(r.top - y), Math.abs(r.bottom - y));
        if (dist < bestD) {
          bestD = dist;
          best = s.dataset.step as T;
        }
      }
      if (best) setStep(best);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [root, narrow, line, lineNarrow]);
  return step;
}

/** Échantillonneur bilinéaire de u (FkppSim, j = 0 en bas) pour CellCrowd (y vers le bas). */
export function crowdSampler(get: () => { u: Float32Array; N: number }) {
  return (x: number, y: number) => {
    const { u, N } = get();
    const M = N - 1;
    const fx = Math.min(M - 1e-4, Math.max(0, x * M));
    const fy = Math.min(M - 1e-4, Math.max(0, (1 - y) * M));
    const i = fx | 0;
    const j = fy | 0;
    const a = fx - i;
    const b = fy - j;
    const k = j * N + i;
    return (u[k] * (1 - a) + u[k + 1] * a) * (1 - b) + (u[k + N] * (1 - a) + u[k + N + 1] * a) * b;
  };
}
