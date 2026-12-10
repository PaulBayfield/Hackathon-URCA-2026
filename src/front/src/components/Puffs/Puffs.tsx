/**
 * Bouffées de vapeur (DESIGN §4.5), remplacent les braises v1. Petits cercles
 * papier à contour d'encre de 2 px, opaques, qui montent (40 px au plus) et
 * gonflent puis se dégonflent (2,2 s), 3 au plus par machine. DÉBIT ∝ PUISSANCE MESURÉE. Une seule couche (canvas posé par
 * l'AppShell), 40 bouffées au maximum, rien en mouvement réduit.
 *
 *   const ref = useRef<HTMLDivElement>(null);
 *   usePuffs(ref, { rate: emberRateFromPower(run.energy.codecarbon?.meanPowerW) });
 *
 * `rate` = bouffées / seconde. `active=false` met l'émetteur en pause.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { subscribeTicker } from '../../lib/ticker';
import { useReducedMotionPref } from '../../lib/motionPreference';
import styles from './Puffs.module.css';

interface Emitter {
  el: Element;
  rate: number;
  speed: number;
  acc: number;
}
interface Puff {
  x: number;
  y: number;
  drift: number;
  life: number;
  ttl: number;
  r: number;
  rise: number;
  em: Emitter;
}

const MAX = 40;
/** Bouffées vivantes par émetteur : au-delà, ça devient un nuage illisible. */
const PER_EMITTER = 3;
/** Montée maximale (px) : la vapeur reste collée à la machine, jamais sur le texte. */
const RISE_MAX = 40;
const emitters = new Set<Emitter>();
let wake: (() => void) | null = null;

/** Puissance (W) → bouffées/s (≈ 0,6 par watt, plafonné à 30). Inchangé depuis la v1. */
export function emberRateFromPower(watts: number | null | undefined, perWatt = 0.6): number {
  return watts && watts > 0 ? Math.min(30, watts * perWatt) : 0;
}
/** Alias v2 de emberRateFromPower. */
export const puffRateFromPower = emberRateFromPower;

export interface UsePuffsOptions {
  rate: number;
  active?: boolean;
  /** 0,5–2 : hauteur de montée relative (ex. ∝ log10 de l'énergie). */
  speed?: number;
}

export function usePuffs(ref: RefObject<Element | null>, { rate, active = true, speed = 1 }: UsePuffsOptions) {
  const reduced = useReducedMotionPref();
  const em = useRef<Emitter | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !active || !(rate > 0)) return;
    const e: Emitter = { el, rate, speed, acc: Math.random() };
    em.current = e;
    emitters.add(e);
    wake?.();
    return () => {
      emitters.delete(e);
      em.current = null;
    };
  }, [ref, reduced, active, rate > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (em.current) {
      em.current.rate = rate;
      em.current.speed = speed;
    }
  }, [rate, speed]);
}

/** @deprecated v1 — utiliser usePuffs. */
export const useEmbers = usePuffs;
/** @deprecated v1 */
export type UseEmbersOptions = UsePuffsOptions;

/** Couche unique des bouffées (montée une fois par l'AppShell). */
export function PuffsLayer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotionPref();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduced) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const puffs: Puff[] = [];
    let unsub: (() => void) | null = null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let dirty = false;
    const resize = () => {
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      dirty = false; // redimensionner efface le canvas
    };
    resize();
    window.addEventListener('resize', resize);
    let lastScroll = window.scrollY;

    const tick = (dt: number) => {
      const W = window.innerWidth;
      const H = window.innerHeight;
      // Les bouffées suivent la page quand elle défile.
      const dy = window.scrollY - lastScroll;
      lastScroll = window.scrollY;
      for (const e of emitters) {
        const r = e.el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > H || r.width === 0) continue;
        e.acc += e.rate * dt;
        let alive = 0;
        for (const p of puffs) if (p.em === e) alive++;
        while (e.acc >= 1 && puffs.length < MAX && alive < PER_EMITTER) {
          e.acc -= 1;
          alive++;
          puffs.push({
            em: e,
            x: r.left + r.width * (0.25 + Math.random() * 0.5),
            y: r.top + r.height * 0.2,
            drift: (Math.random() - 0.3) * 10,
            life: 0,
            ttl: 2.2,
            r: 4 + Math.random() * 4,
            rise: Math.min(RISE_MAX, 30 * e.speed),
          });
        }
        if (e.acc > 1) e.acc = 1;
      }
      // Rien à l'écran ni à dessiner : on ne repeint pas un canvas plein écran vide.
      if (!puffs.length && !dirty) return void stopIfIdle();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      dirty = puffs.length > 0;
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#241A33';
      ctx.fillStyle = '#FFF9F2';
      for (let k = puffs.length - 1; k >= 0; k--) {
        const p = puffs[k];
        p.life += dt;
        p.y -= dy;
        if (p.life >= p.ttl) {
          puffs.splice(k, 1);
          continue;
        }
        const t = p.life / p.ttl;
        const e = 1 - Math.pow(1 - t, 3); // ease-out
        // Pas de fondu (le gris ressemble à un sablier) : la bouffée gonfle, puis se dégonfle.
        const s = t < 0.75 ? 0.5 + 0.7 * e : 1.2 * Math.max(0, 1 - (t - 0.75) / 0.25);
        if (s <= 0.05) continue;
        ctx.beginPath();
        ctx.arc(p.x + p.drift * e, p.y - p.rise * e, p.r * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      stopIfIdle();
    };
    const stopIfIdle = () => {
      if (!puffs.length && !emitters.size && unsub) {
        unsub();
        unsub = null;
      }
    };

    const start = () => {
      if (!unsub) {
        lastScroll = window.scrollY;
        unsub = subscribeTicker(tick);
      }
    };
    wake = start;
    if (emitters.size) start();

    return () => {
      wake = null;
      unsub?.();
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [reduced]);

  return <canvas ref={canvasRef} className={styles.layer} aria-hidden />;
}
