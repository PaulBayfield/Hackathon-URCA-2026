/**
 * Sélecteur de configuration (DESIGN §6) : grille 3 × 3 de MINI-TOUCHES.
 * Lignes n = 32/64/128, colonnes nt = 100/200/400. Disponible : papier ;
 * choisie : --sun, enfoncée ; indisponible : tirets, « — », infobulle « pas mesuré ».
 * En mode couples, raccourci « Les 3 couples » (= onAll). Aucune branche par mode.
 *
 *   const space = useMemo(() => configSpace(results), [results]);
 *   <ConfigPicker space={space} value={cfg} onChange={setCfg} />
 *   <ConfigPicker space={space} value={null} all onChange={…} onAll={…} />   // touche « Toutes »
 */
import { Fragment } from 'react';
import { configKey, type Config, type ConfigSpace } from '../../data/selectors';
import { Key } from '../Controls';
import styles from './ConfigPicker.module.css';

export interface ConfigPickerProps {
  space: ConfigSpace;
  value: Config | null;
  onChange: (c: Config) => void;
  /** Affiche la touche « Toutes » (« Les 3 couples » en mode couples) ; `all` = active. */
  onAll?: () => void;
  all?: boolean;
  disabled?: boolean;
  /** Note si désactivé (ex. « le PINN ne dépend pas de la grille »). */
  disabledReason?: string;
  /** @deprecated v1 (pastille partagée) — sans effet. */
  id?: string;
}

const fmt = new Intl.NumberFormat('fr-FR');

export function ConfigPicker({ space, value, onChange, onAll, all = false, disabled = false, disabledReason }: ConfigPickerProps) {
  const { grids, timeSteps } = space;
  return (
    <div className={styles.root} data-disabled={disabled || undefined}>
      <div className={styles.grid} role="radiogroup" aria-label="Configuration (n, nt)" style={{ gridTemplateColumns: `auto repeat(${timeSteps.length}, 48px)` }}>
        <span className={styles.corner}>n \ nt</span>
        {timeSteps.map((nt) => (
          <span key={nt} className={styles.head}>
            {fmt.format(nt)}
          </span>
        ))}
        {grids.map((n) => (
          <Fragment key={n}>
            <span className={styles.head}>{n}</span>
            {timeSteps.map((nt) => {
              const ok = space.has(n, nt);
              const sel = !all && value?.n === n && value?.nt === nt;
              return (
                <Key
                  key={configKey({ n, nt })}
                  size="mini"
                  role="radio"
                  aria-checked={sel}
                  aria-pressed={undefined}
                  pressed={sel}
                  unavailable={!ok}
                  disabled={disabled}
                  aria-label={ok ? `n ${n}, nt ${nt}` : `n ${n}, nt ${nt} : pas mesuré`}
                  title={ok ? `n = ${n}, nt = ${nt}` : 'pas mesuré'}
                  onClick={() => onChange({ n, nt })}
                >
                  {ok ? '' : '—'}
                </Key>
              );
            })}
          </Fragment>
        ))}
      </div>
      {onAll && (
        <Key size="md" pressed={all} disabled={disabled} onClick={onAll} className={styles.all}>
          {space.mode === 'pairs' ? 'Les 3 couples' : 'Toutes'}
        </Key>
      )}
      {disabled && disabledReason && <span className="u-hand">{disabledReason}</span>}
    </div>
  );
}
