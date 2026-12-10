/**
 * Une seule boucle requestAnimationFrame pour tout le site (DESIGN §8.2).
 * Les abonnés reçoivent (dt en s, temps total en s). La boucle s'arrête
 * quand il n'y a plus d'abonné ou que l'onglet est masqué.
 *
 *   useEffect(() => subscribeTicker((dt) => { ... }), []);
 */
export type TickFn = (dt: number, now: number) => void;

const subs = new Set<TickFn>();
let raf = 0;
let last = 0;

function frame(ts: number) {
  const now = ts / 1000;
  const dt = last ? Math.min(now - last, 0.1) : 0; // plafonné : pas de saut après une pause
  last = now;
  for (const fn of subs) {
    try {
      fn(dt, now);
    } catch (e) {
      console.error('[ticker]', e);
    }
  }
  raf = subs.size && !document.hidden ? requestAnimationFrame(frame) : 0;
  if (!raf) last = 0;
}

function start() {
  if (!raf && subs.size && !document.hidden) raf = requestAnimationFrame(frame);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    } else start();
  });
}

export function subscribeTicker(fn: TickFn): () => void {
  subs.add(fn);
  start();
  return () => {
    subs.delete(fn);
  };
}
