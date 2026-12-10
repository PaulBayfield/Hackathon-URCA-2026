import { useEffect, useState } from 'react';

/** matchMedia réactif (tolérant si indisponible). */
export function useMediaQuery(query: string): boolean {
  const get = () => {
    try {
      return window.matchMedia(query).matches;
    } catch {
      return false;
    }
  };
  const [match, setMatch] = useState(get);
  useEffect(() => {
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia(query);
    } catch {
      return;
    }
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** true quand l'élément est (au moins en partie) visible. */
export function useVisible(ref: React.RefObject<Element | null>, threshold = 0.2): boolean {
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVis(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => setVis(e.isIntersecting), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold]);
  return vis;
}

/** Largeur rendue d'un élément (ResizeObserver), pour des SVG à l'échelle 1:1. */
export function useWidth(ref: React.RefObject<Element | null>, fallback: number): number {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      const v = Math.round(e.contentRect.width);
      if (v > 0) setW(v);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}
