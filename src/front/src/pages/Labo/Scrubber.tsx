/**
 * Scrubber (DESIGN §7.3) : bouton lecture carré --sun à gauche ; piste papier
 * dont le FOND est le kymographe (coupe y = 0,5 en fonction de t, rampe des
 * cellules) : on voit le front avancer. Le curseur est un bouton rond à yeux,
 * comme celui de l'interrupteur. Les instants exportés sont de petits crans.
 */
import { useEffect, useRef } from 'react';
import type { FieldSeries } from '../../data';
import { formatNumber } from '../../data';
import { Picto } from '../../components';
import { getLut } from '../../lib/heat';
import { midProfile, timeBounds } from './field';
import styles from './Viewer.module.css';

interface Props {
  T: number;
  t: number;
  onT: (t: number) => void;
  onScrubStart: () => void;
  series: FieldSeries | null;
  seriesB?: FieldSeries | null;
  bounds: [number, number];
  disabled?: boolean;
  playing: boolean;
  auto: boolean;
  /** Absent en mouvement réduit (pas de lecture). */
  onPlay?: () => void;
}

const tFmt = (t: number) => formatNumber(t, { decimals: 1 });

export function Scrubber({ T, t, onT, onScrubStart, series, seriesB, bounds, disabled, playing, auto, onPlay }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const kymo = useRef<HTMLCanvasElement>(null);
  const dragging = useRef(false);

  // Kymographe : 240 colonnes (t) × size lignes (x), étiré par le CSS.
  useEffect(() => {
    const cv = kymo.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    if (!series) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      return;
    }
    const W = 240;
    const H = series.size;
    cv.width = W;
    cv.height = H;
    const img = ctx.createImageData(W, H);
    const lut = getLut('u').rgba;
    const [t0, t1] = timeBounds(series);
    for (let c = 0; c < W; c++) {
      const tc = ((c + 0.5) / W) * T;
      if (tc < t0 - 1e-9 || tc > t1 + 1e-9) continue;
      const prof = midProfile(series, tc);
      for (let r = 0; r < H; r++) {
        const v = Math.max(0, Math.min(1, prof[r]));
        const l = ((v * 255) | 0) * 4;
        const o = (r * W + c) * 4;
        img.data[o] = lut[l];
        img.data[o + 1] = lut[l + 1];
        img.data[o + 2] = lut[l + 2];
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [series, T]);

  const fromEvent = (clientX: number) => {
    const el = track.current;
    if (!el) return t;
    const r = el.getBoundingClientRect();
    const x = Math.min(Math.max((clientX - r.left) / r.width, 0), 1);
    return Math.min(Math.max(x * T, bounds[0]), bounds[1]);
  };

  const frames = series?.frames.map((f) => f.t) ?? [];
  const framesB = seriesB?.frames.map((f) => f.t) ?? [];
  const allFrames = [...new Set([...frames, ...framesB])].sort((x, y) => x - y);

  const step = (dir: 1 | -1) => {
    const eps = 1e-6;
    const next =
      dir > 0 ? allFrames.find((f) => f > t + eps) ?? allFrames[allFrames.length - 1] : [...allFrames].reverse().find((f) => f < t - eps) ?? allFrames[0];
    if (next != null) {
      onScrubStart();
      onT(next);
    }
  };

  const pct = (v: number) => `${(v / T) * 100}%`;
  return (
    <div className={styles.scrub}>
      {onPlay && (
        <button type="button" className={styles.play} onClick={onPlay} disabled={disabled} aria-label={playing ? 'Pause' : 'Lecture'}>
          <Picto name={playing ? 'pause' : 'play'} size={24} />
        </button>
      )}
      <div className={styles.scrubCol}>
        <div
          ref={track}
          className={styles.track}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label="Instant t"
          aria-valuemin={0}
          aria-valuemax={T}
          aria-valuenow={Number(t.toFixed(2))}
          aria-valuetext={`t = ${tFmt(t)} sur ${tFmt(T)}`}
          aria-disabled={disabled || undefined}
          onPointerDown={(e) => {
            if (disabled) return;
            dragging.current = true;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            onScrubStart();
            onT(fromEvent(e.clientX));
          }}
          onPointerMove={(e) => dragging.current && onT(fromEvent(e.clientX))}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
          onKeyDown={(e) => {
            if (disabled) return;
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') step(1);
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') step(-1);
            else if (e.key === 'Home') {
              onScrubStart();
              onT(bounds[0]);
            } else if (e.key === 'End') {
              onScrubStart();
              onT(bounds[1]);
            } else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <span className={styles.trackBody} aria-hidden>
            <canvas ref={kymo} className={styles.kymo} />
            {bounds[0] > 0 && <span className={styles.trackOut} style={{ left: 0, width: pct(bounds[0]) }} />}
            {bounds[1] < T && <span className={styles.trackOut} style={{ left: pct(bounds[1]), right: 0 }} />}
          </span>
          {allFrames.map((f) => (
            <span key={f} className={styles.tick} data-b={!frames.includes(f) || undefined} style={{ left: pct(f) }} aria-hidden />
          ))}
          <span className={styles.thumb} style={{ left: pct(t) }} aria-hidden>
            <i />
            <i />
          </span>
        </div>
        <div className={styles.scale} aria-hidden>
          <span>t = 0</span>
          <span className={styles.tNow}>
            t = {tFmt(t)}
            {auto && <span className={styles.auto}>, lecture auto</span>}
          </span>
          <span>T = {tFmt(T)}</span>
        </div>
      </div>
    </div>
  );
}
