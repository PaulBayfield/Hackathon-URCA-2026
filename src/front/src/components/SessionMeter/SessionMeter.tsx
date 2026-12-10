/**
 * Compteur de session v2 (DESIGN §6) : il a QUITTÉ la nav. Une phrase dans le
 * pied de page + une mini-machine (48 px) dont la chaleur suit le total. Clic :
 * bulle d'explication avec les 5 derniers apports. Le store (meterStore.tsx)
 * ne change pas : les pages appellent toujours useSessionMeter().add(…).
 * Monté par le Footer uniquement.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { energyParts, formatEnergy, formatKWhSci, NBSP } from '../../data/format';
import { heatFromJoules } from '../../lib/heat';
import { transition } from '../../lib/motion';
import { AnimatedNumber } from '../AnimatedNumber/AnimatedNumber';
import { Machine } from '../Machine';
import { useSessionMeter } from './meterStore';
import styles from './SessionMeter.module.css';

const fixed3 = new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 3 });
const fmtMeter = (v: number) => {
  if (!(v > 0)) return `0${NBSP}µWh`;
  const p = energyParts(v, 3);
  return `${fixed3.format(p.value)}${NBSP}${p.unit}`;
};

export function SessionLine() {
  const meter = useSessionMeter();
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const total = meter.totalJ;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className={styles.root}>
      <button type="button" className={styles.line} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <span className={styles.plate} aria-hidden>
          <Machine heat={heatFromJoules(total)} size={48} bob={false} />
        </span>
        <span>
          {total > 0 ? (
            <>
              Tout ce que tu as vu tourner ici aurait coûté{' '}
              <AnimatedNumber value={total} format={fmtMeter} startOnView={false} className={styles.value} /> à notre machine.
            </>
          ) : (
            <>Rien n’a encore tourné ici. Lance une simulation, la machine du bas comptera ce qu’elle aurait dépensé.</>
          )}
        </span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={id}
            role="dialog"
            aria-label="Compteur de session"
            className={styles.bubble}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={transition.enter}
          >
            <p>
              Ce compteur additionne l’énergie mesurée sur notre machine pour chaque calcul que tu as vu tourner. Il ne
              mesure pas ton ordinateur.
            </p>
            {total > 0 && (
              <p className={styles.total}>
                {formatEnergy(total)} <small>({formatKWhSci(total)})</small>
              </p>
            )}
            {meter.entries.length > 0 && (
              <ol className={styles.list}>
                {meter.recent(5).map((e) => (
                  <li key={e.key}>
                    <span>
                      {e.label}
                      {e.count > 1 ? ` ×${e.count}` : ''}
                    </span>
                    <span className="u-num">+{formatEnergy(e.joules)}</span>
                  </li>
                ))}
              </ol>
            )}
            <button type="button" className="u-link" onClick={meter.reset}>
              Remettre à zéro
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** @deprecated v1 — le compteur n'est plus dans la nav. Alias de SessionLine. */
export const SessionMeter = SessionLine;
