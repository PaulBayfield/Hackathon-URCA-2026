/**
 * Infobulles.
 *
 *  <Tooltip content="Médiane de 5 répétitions, repos soustrait">
 *    <span>3,3 mWh</span>
 *  </Tooltip>
 *    → survol / focus clavier, rendu en portail (position fixe, ne déborde pas).
 *
 *  <ChartTooltip x={px} y={py} visible={!!hover}>…</ChartTooltip>
 *    → pour les graphiques : positionné en absolu dans un parent `position: relative`.
 */
import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { transition } from '../../lib/motion';
import styles from './Tooltip.module.css';

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom';
  /** Rendu inline-block (défaut) ou block. */
  block?: boolean;
  className?: string;
}

export function Tooltip({ content, children, side = 'top', block = false, className }: TooltipProps) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; side: 'top' | 'bottom' }>({ left: 0, top: 0, side });

  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open || !anchor.current || !bubble.current) return;
    const a = anchor.current.getBoundingClientRect();
    const b = bubble.current.getBoundingClientRect();
    const margin = 8;
    let s = side;
    if (s === 'top' && a.top - b.height - margin < 0) s = 'bottom';
    if (s === 'bottom' && a.bottom + b.height + margin > window.innerHeight) s = 'top';
    const left = Math.min(Math.max(margin, a.left + a.width / 2 - b.width / 2), window.innerWidth - b.width - margin);
    const top = s === 'top' ? a.top - b.height - margin : a.bottom + margin;
    setPos({ left, top, side: s });
  }, [open, side, content]);

  return (
    <span
      ref={anchor}
      className={[block ? styles.anchorBlock : styles.anchor, className].filter(Boolean).join(' ')}
      onPointerEnter={show}
      onPointerLeave={hide}
      onFocus={show}
      onBlur={hide}
      aria-describedby={open ? id : undefined}
    >
      {children}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={bubble}
                id={id}
                role="tooltip"
                className={styles.bubble}
                style={{ left: pos.left, top: pos.top }}
                initial={{ opacity: 0, y: pos.side === 'top' ? 4 : -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={transition.fade}
              >
                {content}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </span>
  );
}

export interface ChartTooltipProps {
  /** Position en px dans le parent (position: relative). */
  x: number;
  y: number;
  visible: boolean;
  children: ReactNode;
  /** Côté préféré par rapport au point. */
  align?: 'above' | 'right';
}

export function ChartTooltip({ x, y, visible, children, align = 'above' }: ChartTooltipProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className={`${styles.bubble} ${styles.chart}`}
          data-align={align}
          style={{ left: x, top: y }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={transition.fade}
          role="status"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
