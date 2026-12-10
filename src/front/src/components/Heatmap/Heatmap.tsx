/**
 * Visionneuse de champ continue (canvas 2D), v2 : rampe u des cellules
 * (lib/heat), bord u = 0,5 à l'encre 3 px, cadre papier. Pour le rendu « en
 * cellules » de la v2 (Labo, vignettes), préférer <CellField>. Les valeurs live
 * vont en PUCES sous la figure, jamais dans les coins : `overlays` est rendu
 * comme une rangée de puces sous le champ.
 *
 *   <Heatmap data={frame.data} size={series.size} vmax={1} iso={0.5} ariaLabel="Densité tumorale à t = 4" />
 *   <Heatmap … colormap="error" />    carte |u − u_ref| (rampe froide)
 */
import { useEffect, useRef, type ReactNode } from 'react';
import type { ColormapName } from '../../lib/heat';
import { drawField, fieldMax } from './renderField';
import styles from './Heatmap.module.css';

export interface HeatmapProps {
  data: ArrayLike<number> | null | undefined;
  /** Points par côté (data.length = size²). */
  size: number;
  vmin?: number;
  /** Échelle haute ; 'auto' = max de la frame. Défaut 1 (u ∈ [0,1]). */
  vmax?: number | 'auto';
  colormap?: ColormapName;
  smooth?: boolean;
  iso?: number | number[];
  /** Valeurs live : rendues en puces SOUS le champ (plus de coins). */
  overlays?: Partial<Record<'tl' | 'tr' | 'bl' | 'br', ReactNode>>;
  /** Chargement réel : cadre en tirets (pas de balayage). */
  loading?: boolean;
  ariaLabel: string;
  className?: string;
  /** Contenu superposé libre (grille de discrétisation, poignée A|B…). */
  children?: ReactNode;
}

export function Heatmap({
  data,
  size,
  vmin = 0,
  vmax = 1,
  colormap = 'u',
  smooth = true,
  iso,
  overlays,
  loading = false,
  ariaLabel,
  className,
  children,
}: HeatmapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const draw = useRef<() => void>(() => {});

  draw.current = () => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(box.clientWidth * dpr));
    if (canvas.width !== w || canvas.height !== w) {
      canvas.width = w;
      canvas.height = w;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!data || data.length < size * size) {
      ctx.fillStyle = '#FFF1D6';
      ctx.fillRect(0, 0, w, w);
      return;
    }
    const hi = vmax === 'auto' ? Math.max(fieldMax(data), vmin + 1e-9) : vmax;
    drawField(ctx, data, size, { vmin, vmax: hi, colormap, smooth, iso });
  };

  useEffect(() => {
    draw.current();
  }, [data, size, vmin, vmax, colormap, smooth, iso]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => draw.current());
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  const chips = overlays ? (Object.values(overlays).filter((v) => v != null) as ReactNode[]) : [];
  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
      <div ref={boxRef} className={styles.box} data-loading={loading || undefined}>
        <canvas ref={canvasRef} className={styles.canvas} role="img" aria-label={ariaLabel} />
        {children}
      </div>
      {chips.length > 0 && (
        <div className={styles.chips}>
          {chips.map((c, k) => (
            <span key={k} className="u-chip">
              {c}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
