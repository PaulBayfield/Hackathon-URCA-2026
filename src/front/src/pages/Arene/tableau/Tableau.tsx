/**
 * #tableau — « Qui consomme quoi » (DESIGN v2 §7.2 §6.1), aplat papier.
 * Barres log groupées par méthode, une note manuscrite calculée par
 * enseignement, recalés à part (jamais sur l'axe), table HTML à la demande.
 */
import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EmptyState, MethodBadge, Stamp, TextLink, VariantLegend } from '../../../components';
import {
  configKey,
  excludedRuns,
  findRun,
  formatConfig,
  formatNumber,
  formatPercent,
  isComparable,
  pinnCounterpart,
  runsForConfig,
  type Config,
  type Run,
} from '../../../data';
import { easeOut } from '../../../lib/motion';
import { useArena } from '../state';
import { decadeDomain, valueOf, shortLabel } from '../lib';
import { Section } from '../Section';
import { Bars, type BarNote } from './Bars';
import { DataTable } from './DataTable';
import styles from './Tableau.module.css';

export function Tableau() {
  const { results, space, config, all, tool, unit } = useArena();
  const [showTable, setShowTable] = useState(false);

  const rowsFor = useMemo(
    () => (c: Config | null, includePinn: boolean) => {
      const base = c ? runsForConfig(results, c, { includePinn }) : results.runs.filter((r) => r.algo === 'algo3');
      return base.filter((r) => isComparable(r, tool) && (valueOf(results, r, tool, unit) ?? 0) > 0);
    },
    [results, tool, unit],
  );

  const rows = useMemo(() => rowsFor(config, true), [rowsFor, config]);
  const multiples = useMemo(() => (all ? space.available.map((c) => ({ c, runs: rowsFor(c, false) })) : []), [all, space.available, rowsFor]);

  const domainRuns = all ? multiples.flatMap((m) => m.runs) : rows;
  const domain = useMemo<[number, number]>(() => {
    let lo = Infinity;
    let hi = 0;
    for (const r of domainRuns) {
      const v = valueOf(results, r, tool, unit);
      if (v == null || !(v > 0)) continue;
      const s = r.energy[tool]!.totalJ;
      const k = v / s.median;
      lo = Math.min(lo, v, s.min * k);
      hi = Math.max(hi, v, s.max * k);
    }
    return Number.isFinite(lo) ? decadeDomain(lo, hi, unit) : unit === 'energy' ? [3.6, 3600] : [1e-6, 1e-3];
  }, [domainRuns, tool, results, unit]);

  // Une note manuscrite par enseignement, chaque nombre calculé sur les barres affichées.
  const notes = useMemo<BarNote[]>(() => {
    const out: BarNote[] = [];
    const v = (r: Run | undefined) => (r ? valueOf(results, r, tool, unit) : null);
    const has = (r: Run | undefined): r is Run => !!r && rows.includes(r);
    if (config) {
      const nv = findRun(results, { algo: 'algo1', variant: 'naive', n: config.n, nt: config.nt });
      const lu = findRun(results, { algo: 'algo1', variant: 'lu', n: config.n, nt: config.nt });
      if (has(nv) && has(lu)) out.push({ runId: lu.id, text: <>÷&nbsp;{formatNumber(v(nv)! / v(lu)!, { sig: 2 })} avec la LU&nbsp;!</> });
      const cs = findRun(results, { algo: 'algo2', variant: 'consistent', n: config.n, nt: config.nt });
      const lp = findRun(results, { algo: 'algo2', variant: 'lumped', n: config.n, nt: config.nt });
      if (has(cs) && has(lp)) out.push({ runId: lp.id, text: <>÷&nbsp;{formatNumber(v(cs)! / v(lp)!, { sig: 2 })} en masse lumpée</> });
    }
    const train = rows.find((r) => r.algo === 'algo3' && r.phase === 'train');
    const infer = train && pinnCounterpart(results, train);
    if (train && has(infer))
      out.push({
        runId: infer.id,
        text: (
          <>
            {formatNumber(v(train)! / v(infer)!, { sig: 3 })} fois moins
            <br />
            une fois entraîné
          </>
        ),
      });
    return out;
  }, [rows, config, results, tool, unit]);

  const excluded = useMemo(
    () => excludedRuns(results).filter((r) => r.algo === 'algo3' || all || (config && r.params.n === config.n && r.params.nt === config.nt)),
    [results, all, config],
  );
  const tableRuns = all ? results.runs : config ? runsForConfig(results, config) : results.runs;
  const aria =
    `Énergie d'un calcul par méthode${config && !all ? ` à ${formatConfig(config.n, config.nt)}` : ''}, échelle log. ` +
    rows.map((r) => `${shortLabel(results, r)} ${formatNumber(valueOf(results, r, tool, unit)!, { sig: 3 })}`).join(', ') +
    '.';

  return (
    <Section
      id="tableau"
      field="paper"
      next="sun"
      wave={0}
      padTop={72}
      title="Qui consomme quoi"
      lede={
        <>
          Une barre par version de chaque méthode, sur une échelle log : chaque graduation multiplie par 10. Seuls les calculs qui
          passent le contrôle (erreur sous {formatPercent(results.problem.validityThreshold, 2)}) ont droit à une barre.
        </>
      }
      aside={<VariantLegend extra={<span className={styles.legendNote}>trait en I : écart entre les {results.protocol.repetitions} essais</span>} />}
    >
      {all ? (
        <div className={styles.multiples}>
          {multiples.map(({ c, runs }) => (
            <figure key={configKey(c)} className={styles.multiple}>
              <figcaption>{formatConfig(c.n, c.nt)}</figcaption>
              {runs.length ? (
                <Bars compact runs={runs} domain={domain} ariaLabel={`Énergie des solveurs à ${formatConfig(c.n, c.nt)}`} />
              ) : (
                <p className={styles.none}>Aucun calcul validé.</p>
              )}
            </figure>
          ))}
          <p className={styles.allNote}>
            Même axe pour les {multiples.length} vignettes. Le réseau de neurones ne dépend pas de la grille : il n'apparaît que
            dans la vue d'une seule configuration.
          </p>
        </div>
      ) : rows.length ? (
        <Bars runs={rows} domain={domain} notes={notes} ariaLabel={aria} />
      ) : (
        <EmptyState algo="algo1">Aucun calcul validé n'a été mesuré pour cette configuration.</EmptyState>
      )}

      <Excluded runs={excluded} />

      <div className={styles.tableToggle}>
        <TextLink onClick={() => setShowTable((s) => !s)}>{showTable ? 'Ranger le tableau' : 'Voir le tableau des mesures'}</TextLink>
        <span className={styles.tableHint}>mêmes chiffres, triables par colonne, {tableRuns.length} runs</span>
      </div>
      <AnimatePresence initial={false}>
        {showTable && (
          <motion.div
            key="table"
            className={styles.tableWrap}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: easeOut }}
          >
            <DataTable runs={tableRuns} />
          </motion.div>
        )}
      </AnimatePresence>
    </Section>
  );
}

function Excluded({ runs }: { runs: Run[] }) {
  const { results } = useArena();
  if (!runs.length) return null;
  return (
    <div className={styles.excluded}>
      <h3>Recalés du comparatif</h3>
      <p className={styles.excludedLede}>Un calcul faux ne gagne rien : il est retiré de tous les axes d'énergie.</p>
      <ul>
        {runs.map((r) => (
          <li key={r.id} className={styles.excludedItem}>
            <MethodBadge algo={r.algo} size={40} mood="flat" seed={`ex-${r.id}`} />
            <span className={styles.excludedName}>
              {shortLabel(results, r)}
              {r.params.pinn && <small>{r.params.pinn.iterations.toLocaleString('fr-FR')} itérations</small>}
            </span>
            <Stamp run={r} size="sm" />
          </li>
        ))}
      </ul>
    </div>
  );
}
