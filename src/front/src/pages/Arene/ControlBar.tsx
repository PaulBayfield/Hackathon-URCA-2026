/**
 * Barre de contrôle collante (DESIGN v2 §7.2) : bande papier, bordure basse
 * d'encre 3 px, ombre dure vers le bas. Mini-touches (grille, pas de temps,
 * « Toutes ») · interrupteur d'instrument · interrupteur d'unité.
 * ≤ 900 px : autocollant « Réglages » qui ouvre une feuille du bas au bord ondulé.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Button, ConfigPicker, InstrumentMark, Key, Switch, WaveEdge } from '../../components';
import { TOOL_LABEL, formatInt, type Config } from '../../data';
import { easeIO, easeOut } from '../../lib/motion';
import { useArena } from './state';
import { useMedia } from './lib';
import styles from './ControlBar.module.css';

/** Mini-touches en une ligne : grille n puis pas de temps nt (la combinaison la plus proche si l'autre n'existe pas). */
function ConfigKeys() {
  const { space, config, all, setConfig, setAll } = useArena();
  const multi = space.available.length > 1;
  const nearest = (want: Partial<Config>): Config | null => {
    const pool = space.available.filter((c) => (want.n == null || c.n === want.n) && (want.nt == null || c.nt === want.nt));
    if (!pool.length) return null;
    const ref = config ?? space.largest!;
    return pool.slice().sort((a, b) => Math.abs(Math.log(a.n / ref.n)) + Math.abs(Math.log(a.nt / ref.nt)) - (Math.abs(Math.log(b.n / ref.n)) + Math.abs(Math.log(b.nt / ref.nt))))[0];
  };
  if (!space.available.length) return <span className={styles.none}>aucun run sur grille</span>;
  return (
    <div className={styles.cfg}>
      <div className={styles.group} role="radiogroup" aria-label="Taille de grille n">
        <span className={styles.groupLabel}>Grille</span>
        {space.grids.map((n) => {
          const target = config?.n === n ? config : nearest({ n, nt: config?.nt }) ?? nearest({ n });
          return (
            <Key
              key={n}
              size="mini"
              role="radio"
              aria-checked={!all && config?.n === n}
              aria-pressed={undefined}
              pressed={!all && config?.n === n}
              unavailable={!target}
              title={target ? `${formatInt((n + 1) ** 2)} points` : 'pas mesuré'}
              onClick={() => target && setConfig(target)}
            >
              {n}
            </Key>
          );
        })}
      </div>
      <div className={styles.group} role="radiogroup" aria-label="Pas de temps nt">
        <span className={styles.groupLabel}>Pas de temps</span>
        {space.timeSteps.map((nt) => {
          const target = config?.nt === nt ? config : nearest({ n: config?.n, nt }) ?? nearest({ nt });
          return (
            <Key
              key={nt}
              size="mini"
              className={styles.wide}
              role="radio"
              aria-checked={!all && config?.nt === nt}
              aria-pressed={undefined}
              pressed={!all && config?.nt === nt}
              unavailable={!target}
              title={target ? `${nt} pas de temps` : 'pas mesuré'}
              onClick={() => target && setConfig(target)}
            >
              {nt}
            </Key>
          );
        })}
      </div>
      {multi && (
        <Key size="mini" className={styles.allKey} pressed={all} onClick={setAll} title="Petits multiples : toutes les configurations">
          {space.mode === 'pairs' ? 'Les 3 couples' : 'Toutes'}
        </Key>
      )}
    </div>
  );
}

function ToolSwitch() {
  const { tool, setTool } = useArena();
  return (
    <Switch
      label="Instrument de mesure"
      checked={tool === 'jouleProfiler'}
      onChange={(on) => setTool(on ? 'jouleProfiler' : 'codecarbon')}
      offLabel={
        <span className={styles.toolLabel}>
          <InstrumentMark tool="codecarbon" size={14} /> CodeCarbon
        </span>
      }
      onLabel={
        <span className={styles.toolLabel}>
          <InstrumentMark tool="jouleProfiler" size={14} /> Joule Profiler
        </span>
      }
    />
  );
}

function UnitSwitch() {
  const { unit, setUnit } = useArena();
  return <Switch label="Unité" checked={unit === 'co2'} onChange={(on) => setUnit(on ? 'co2' : 'energy')} offLabel="Énergie" onLabel="CO₂" />;
}

export function ControlBar() {
  const mobile = useMedia('(max-width: 900px)');
  const [open, setOpen] = useState(false);
  const { config, all, tool, unit, space, setConfig, setAll } = useArena();
  const sheetId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => closeRef.current?.focus(), 60);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
    };
  }, [open]);
  useEffect(() => {
    if (!mobile) setOpen(false);
  }, [mobile]);

  const summary =
    (all
      ? `Toutes les configs, mesurées par ${TOOL_LABEL[tool]}`
      : config
        ? `Grille ${config.n} et ${config.nt} pas, mesuré par ${TOOL_LABEL[tool]}`
        : `PINN, ${TOOL_LABEL[tool]}`) + (unit === 'energy' ? '' : ', en CO₂');

  return (
    <div className={styles.bar} role="toolbar" aria-label="Réglages de l'Arène">
      {!mobile ? (
        <div className={`u-wrap ${styles.inner}`}>
          <ConfigKeys />
          <span className={styles.sep} aria-hidden />
          <ToolSwitch />
          <span className={styles.sep} aria-hidden />
          <UnitSwitch />
        </div>
      ) : (
        <div className={`u-wrap ${styles.innerMobile}`}>
          <Button variant="sticker" picto="gear" aria-expanded={open} aria-controls={sheetId} onClick={() => setOpen(true)}>
            Réglages
          </Button>
          <span className={styles.summary}>{summary}</span>
        </div>
      )}
      {mobile &&
        createPortal(
          <AnimatePresence>
            {open && (
              <>
                <motion.div
                  key="scrim"
                  className={styles.scrim}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: easeOut }}
                  onClick={() => setOpen(false)}
                />
                <motion.div
                  key="sheet"
                  id={sheetId}
                  className={styles.sheet}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Réglages de l'Arène"
                  initial={{ y: '105%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '105%' }}
                  transition={{ duration: 0.42, ease: easeIO }}
                >
                  <WaveEdge to="paper" variant={2} position="top" />
                  <div className={styles.sheetBody}>
                  <h2 className={styles.sheetTitle}>Réglages</h2>
                  {space.available.length > 0 && (
                    <div className={styles.sheetBlock}>
                      <span className={styles.groupLabel}>Configuration (grille n, pas de temps nt)</span>
                      <ConfigPicker space={space} value={config} all={all} onChange={setConfig} onAll={space.available.length > 1 ? setAll : undefined} />
                    </div>
                  )}
                  <div className={styles.sheetBlock}>
                    <span className={styles.groupLabel}>Instrument</span>
                    <ToolSwitch />
                  </div>
                  <div className={styles.sheetBlock}>
                    <span className={styles.groupLabel}>Unité</span>
                    <UnitSwitch />
                  </div>
                  <button ref={closeRef} type="button" className={`u-link ${styles.close}`} onClick={() => setOpen(false)}>
                    Fermer
                  </button>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
