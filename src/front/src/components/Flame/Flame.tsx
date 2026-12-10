/**
 * Flamme d'énergie (DESIGN §4.5) : extérieur --heat, cœur --sun, contour 3 px.
 * Elle vacille en permanence (0,6 s alterné, cœur en contre-phase 0,45 s).
 * Réservée à l'ÉNERGIE. Au bout d'une barre : `scale = flameScale(t)`.
 *
 *   <Flame size={28} />                         picto (bouton principal)
 *   <Flame size={44} scale={flameScale(pos)} /> bout de barre ; transition 1,1 s
 */
import type { CSSProperties } from 'react';
import styles from './Flame.module.css';

/** Taille d'une flamme pour une position log t ∈ [0,1] de sa barre (§4.5). */
export const flameScale = (t: number) => 0.32 + 0.9 * Math.max(0, Math.min(1, t));

export interface FlameProps {
  /** Largeur en px (hauteur = 56/44 × largeur). */
  size?: number;
  /** Facteur d'échelle (origine : bas de la flamme), animé en 1,1 s. */
  scale?: number;
  /** Vacillement accéléré (survol du bouton principal). */
  fast?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function Flame({ size = 44, scale = 1, fast = false, className, style }: FlameProps) {
  return (
    <svg
      viewBox="0 0 44 56"
      width={size}
      height={(size * 56) / 44}
      className={[styles.flame, className].filter(Boolean).join(' ')}
      data-fast={fast || undefined}
      style={{ ...style, ['--s' as string]: scale }}
      aria-hidden
    >
      <g className={styles.outer}>
        <path
          d="M22 54C9 54 3 45 5 35c2-8 8-11 9-20 6 4 8 9 8 14 2-6 1-13-3-21 13 6 21 18 20 30-1 10-7 16-17 16z"
          fill="#FF7A1A"
          stroke="#241A33"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path className={styles.inner} d="M22 50c-6 0-9-4-8-9 1-4 4-6 5-10 4 3 4 6 4 9 2-2 3-5 2-8 5 4 7 8 6 12-1 4-4 6-9 6z" fill="#FFD23F" />
      </g>
    </svg>
  );
}
