/**
 * Compatibilité v1 : AlgoGlyph → MethodBadge, AlgoChip → puce papier avec badge.
 * @deprecated à remplacer par <MethodBadge> dans les pages restylées.
 */
import { motion } from 'motion/react';
import type { AlgoId } from '../../data/types';
import { ALGO_META } from '../../lib/algos';
import { springSoft } from '../../lib/motion';
import { MethodBadge } from './Method';
import styles from './Method.module.css';

export interface AlgoGlyphProps {
  algo: AlgoId;
  size?: number;
  animated?: boolean;
  /** @deprecated sans effet */
  color?: string;
  title?: string;
}

/** @deprecated v1 — utiliser <MethodBadge algo size />. */
export function AlgoGlyph({ algo, size = 16, animated = false, title }: AlgoGlyphProps) {
  return <MethodBadge algo={algo} size={Math.max(size, 18)} still={!animated} title={title} />;
}

export interface AlgoChipProps {
  algo: AlgoId;
  label?: string;
  layoutId?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/** Puce papier : badge + nom. `layoutId` partagé entre routes (Arène → Labo). */
export function AlgoChip({ algo, label, layoutId, size = 'sm', className }: AlgoChipProps) {
  return (
    <motion.span layoutId={layoutId} transition={springSoft} className={['u-chip', styles.chip, className].filter(Boolean).join(' ')} data-size={size}>
      <MethodBadge algo={algo} size={size === 'md' ? 30 : 24} still />
      <span>{label ?? ALGO_META[algo].name}</span>
    </motion.span>
  );
}
