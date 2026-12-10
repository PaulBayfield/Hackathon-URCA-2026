/**
 * Réglages du Labo (DESIGN §7.3 « Réglages »), en deux morceaux :
 *  - <RailMain> : les tuiles-personnages de méthode, les touches 32 / 64 / 128
 *    (signature de la page) et le commentaire manuscrit réactif ;
 *  - <RailMore> : pas de temps, variante / phase (interrupteurs), « Comparer
 *    avec… », « Si on le relançait ». En mobile, il vit dans la feuille du bas.
 * Chaque changement résout un run existant et réécrit l'URL (state.ts).
 */
import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  algosPresent,
  configSpace,
  formatInt,
  sortRuns,
  variantsOf,
  type ConfigSpace,
  type ResultsFile,
  type Run,
} from '../../data';
import { HandNote, Key, MethodBadge, Switch, TextLink, Tooltip } from '../../components';
import { ALGO_META, ALGO_ORDER, algoName, runShortLabel, variantLabel } from '../../lib/algos';
import { easeOut, springPop } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { gridPoints } from './say';
import { MULTIPLIERS, pinnIterations, suggestedPartner, type Multiplier, type Selection } from './state';
import styles from './Rail.module.css';

const fmt = new Intl.NumberFormat('fr-FR');

export const selOf = (r: Run): Selection => ({
  algo: r.algo,
  variant: r.variant,
  phase: r.phase,
  n: r.params.n,
  nt: r.params.nt,
  iterations: r.params.pinn?.iterations ?? null,
});

/** nt pour une nouvelle grille n : garde le nt courant s'il a été mesuré, sinon le plus proche. */
export function ntFor(space: ConfigSpace, n: number, current: number | null | undefined): number | null {
  const avail = space.available.filter((c) => c.n === n).map((c) => c.nt);
  if (!avail.length) return current ?? null;
  if (current != null && avail.includes(current)) return current;
  const ref = current ?? avail[avail.length - 1];
  return avail.slice().sort((x, y) => Math.abs(Math.log(x / ref)) - Math.abs(Math.log(y / ref)))[0];
}

export interface RailProps {
  results: ResultsFile;
  a: Run;
  b: Run | null;
  /** Applique une sélection à A (et, si B suit A, à B). */
  onSelect: (patch: Partial<Selection>) => void;
}

/* ---- Méthode + touches ------------------------------------------------- */

export function RailMain({ results, a, onSelect, comment }: RailProps & { comment: string }) {
  const present = useMemo(() => algosPresent(results), [results]);
  const space = useMemo(() => configSpace(results), [results]);
  const reduced = useReducedMotionPref();
  const pinn = a.algo === 'algo3';

  return (
    <div className={styles.main}>
      <div className={styles.group} role="radiogroup" aria-label="Méthode">
        <span className={styles.label}>Méthode</span>
        <div className={styles.tiles}>
          {ALGO_ORDER.map((algo) => {
            const on = algo === a.algo;
            const has = present.includes(algo);
            return (
              <motion.button
                key={algo}
                type="button"
                role="radio"
                aria-checked={on}
                className={styles.tile}
                data-on={on || undefined}
                disabled={!has}
                onClick={() => onSelect({ algo })}
                animate={{ rotate: on ? -2 : 0, y: on ? -2 : 0 }}
                transition={springPop}
                title={has ? undefined : `Les mesures des ${ALGO_META[algo].name.toLowerCase()} ne sont pas encore arrivées.`}
              >
                <MethodBadge algo={algo} size={40} still={!on} seed={`rail-${algo}`} />
                <span className={styles.tileName}>{algoName(results, algo)}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <div className={styles.group} role="radiogroup" aria-label="Grille n">
        <span className={styles.label}>Grille</span>
        <div className={styles.keys} data-off={pinn || undefined}>
          {space.grids.map((n) => {
            const measured = space.available.some((c) => c.n === n);
            const on = !pinn && a.params.n === n;
            return (
              <Key
                key={n}
                role="radio"
                aria-checked={on}
                aria-pressed={undefined}
                pressed={on}
                unavailable={!measured}
                disabled={pinn}
                sub={<>{fmt.format(gridPoints(n))}<span className={styles.ptsLong}> points</span><span className={styles.ptsShort}> pts</span></>}
                onClick={() => onSelect({ n, nt: ntFor(space, n, a.params.nt) })}
                aria-label={`Grille ${n} × ${n}, ${fmt.format(gridPoints(n))} points`}
              >
                {n}
              </Key>
            );
          })}
        </div>
        {pinn && (
          <HandNote tone="red" arrow="up-left" size="sm" className={styles.pinnNote}>
            le PINN ne dépend pas de la grille
          </HandNote>
        )}
      </div>

      <div className={styles.say} aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={comment}
            className={styles.sayText}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.32, ease: easeOut }}
          >
            {comment}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ---- Le reste des réglages --------------------------------------------- */

const MULT_LABEL: Record<Multiplier, string> = { 1: '×1', 1000: '×1 000', 1000000: '×1 000 000' };
const MULT_TITLE: Record<Multiplier, string> = { 1: 'une exécution', 1000: 'mille exécutions', 1000000: 'un million d’exécutions' };

export function RailMore({
  results,
  a,
  b,
  onSelect,
  mult,
  onMult,
  onCompare,
  onSwap,
}: RailProps & {
  mult: Multiplier;
  onMult: (m: Multiplier) => void;
  onCompare: (r: Run | null) => void;
  onSwap: () => void;
}) {
  const space = useMemo(() => configSpace(results), [results]);
  const present = useMemo(() => algosPresent(results), [results]);
  const sorted = useMemo(() => sortRuns(results.runs), [results]);
  const variants = useMemo(() => variantsOf(results, a.algo), [results, a.algo]);
  const iters = a.algo === 'algo3' ? pinnIterations(results, a.variant, a.phase) : [];
  const partner = suggestedPartner(results, a);
  const pinn = a.algo === 'algo3';

  return (
    <div className={styles.more}>
      {!pinn && a.params.n != null && (
        <div className={styles.group} role="radiogroup" aria-label="Pas de temps nt">
          <span className={styles.label}>Pas de temps</span>
          {space.mode === 'pairs' ? (
            <p className={styles.hint}>
              En mode « 3 couples », nt suit la grille : <b className="u-num">{fmt.format(a.params.nt ?? 0)}</b> pas.
            </p>
          ) : (
            <div className={styles.minis}>
              {space.timeSteps.map((nt) => {
                const ok = space.has(a.params.n!, nt);
                const on = a.params.nt === nt;
                return (
                  <Key
                    key={nt}
                    size="mini"
                    role="radio"
                    aria-checked={on}
                    aria-pressed={undefined}
                    pressed={on}
                    unavailable={!ok}
                    className={styles.wideMini}
                    title={ok ? `${nt} pas de temps` : 'pas mesuré'}
                    onClick={() => onSelect({ nt })}
                  >
                    {ok ? fmt.format(nt) : '—'}
                  </Key>
                );
              })}
            </div>
          )}
        </div>
      )}

      {variants.length === 2 && (
        <div className={styles.group}>
          <span className={styles.label}>{a.algo === 'algo2' ? 'Matrice de masse' : a.algo === 'algo3' ? 'Taille du réseau' : 'Solveur'}</span>
          <Switch
            label={a.algo === 'algo2' ? 'Matrice de masse' : a.algo === 'algo3' ? 'Taille du réseau' : 'Solveur'}
            checked={a.variant === variants[1]}
            onChange={(on) => onSelect({ variant: on ? variants[1] : variants[0] })}
            offLabel={short(variantLabel(results, a.algo, variants[0]))}
            onLabel={short(variantLabel(results, a.algo, variants[1]))}
          />
        </div>
      )}

      {pinn && (
        <div className={styles.group}>
          <span className={styles.label}>Ce qu’on mesure</span>
          <Switch
            label="Phase mesurée"
            checked={a.phase === 'infer'}
            onChange={(on) => onSelect({ phase: on ? 'infer' : 'train' })}
            offLabel="Entraînement"
            onLabel="Évaluation"
          />
          {iters.length > 1 && (
            <div className={styles.minis}>
              {iters.map((it) => (
                <Key
                  key={it}
                  size="mini"
                  pressed={a.params.pinn?.iterations === it}
                  className={styles.wideMini}
                  onClick={() => onSelect({ iterations: it })}
                  title={`${formatInt(it)} itérations d’entraînement`}
                >
                  {formatInt(it)} it.
                </Key>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={styles.group}>
        <span className={styles.label}>Comparer avec…</span>
        <label className={styles.selectWrap}>
          <span className="u-sr-only">Run B à comparer</span>
          <select
            className={styles.select}
            value={b?.id ?? ''}
            onChange={(e) => onCompare(results.runs.find((x) => x.id === e.target.value) ?? null)}
          >
            <option value="">personne, juste A</option>
            {ALGO_ORDER.filter((al) => present.includes(al)).map((al) => (
              <optgroup key={al} label={algoName(results, al)}>
                {sorted
                  .filter((r) => r.algo === al && r.id !== a.id)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {runShortLabel(results, r)}
                      {r.params.n != null ? `, grille ${r.params.n}, ${r.params.nt} pas` : `, ${formatInt(r.params.pinn?.iterations ?? 0)} it.`}
                      {r.validation.valid ? '' : ' (recalé)'}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <svg className={styles.chev} width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </label>
        <div className={styles.links}>
          {!b && partner && (
            <Tooltip content={`Ouvre la comparaison A | B avec ${runShortLabel(results, partner)}.`}>
              <TextLink onClick={() => onCompare(partner)}>Mettre {nickShort(partner, results)} à côté</TextLink>
            </Tooltip>
          )}
          {b && (
            <>
              <TextLink onClick={onSwap}>Échanger A et B</TextLink>
              <TextLink onClick={() => onCompare(null)}>Retirer B</TextLink>
            </>
          )}
        </div>
      </div>

      <div className={styles.group} role="radiogroup" aria-label="Si on le relançait">
        <span className={styles.label}>Si on le relançait</span>
        <div className={styles.minis}>
          {MULTIPLIERS.map((m) => (
            <Key
              key={m}
              size="mini"
              role="radio"
              aria-checked={mult === m}
              aria-pressed={undefined}
              pressed={mult === m}
              className={styles.wideMini}
              title={MULT_TITLE[m]}
              onClick={() => onMult(m)}
            >
              {MULT_LABEL[m]}
            </Key>
          ))}
        </div>
        <p className={styles.hint}>Multiplie la fiche, la machine et les équivalents. Pas les graphiques de mesure.</p>
      </div>
    </div>
  );
}

/** « Optimisé (LU) » → « LU » ; « Masse consistante » → « consistante ». */
function short(label: string): string {
  const m = /\(([^)]+)\)/.exec(label);
  if (m) return m[1];
  return label.replace(/^Masse\s+/i, '').replace(/^Réseau\s+/i, '');
}

function nickShort(r: Run, results: ResultsFile): string {
  const v = variantLabel(results, r.algo, r.variant);
  if (r.algo === 'algo3') return `${ALGO_META[r.algo].short} ${v.toLowerCase()}`;
  return `${ALGO_META[r.algo].short} ${short(v)}`;
}
