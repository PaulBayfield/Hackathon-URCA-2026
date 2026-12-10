/**
 * Table HTML accessible (« Voir le tableau ») : mêmes données que les barres,
 * runs valides ET exclus, tri par colonne.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { MethodBadge, Stamp } from '../../../components';
import { formatDuration, formatKWhSci, instrumentRatio, sortRuns, type Run } from '../../../data';
import { useArena } from '../state';
import { formatValue, valueOf, shortLabel } from '../lib';
import styles from './Tableau.module.css';

type Col = 'run' | 'n' | 'nt' | 'dur' | 'cc' | 'jp' | 'ratio' | 'err';

export function DataTable({ runs }: { runs: Run[] }) {
  const { results, unit } = useArena();
  const [sort, setSort] = useState<{ col: Col; dir: 1 | -1 }>({ col: 'cc', dir: -1 });

  const key = (r: Run, c: Col): number | string => {
    switch (c) {
      case 'run':
        return shortLabel(results, r);
      case 'n':
        return r.params.n ?? -1;
      case 'nt':
        return r.params.nt ?? -1;
      case 'dur':
        return r.durationS.median;
      case 'cc':
        return valueOf(results, r, 'codecarbon', unit) ?? -1;
      case 'jp':
        return valueOf(results, r, 'jouleProfiler', unit) ?? -1;
      case 'ratio':
        return instrumentRatio(r) ?? -1;
      case 'err':
        return r.validation.errorL2Rel;
    }
  };
  const sorted = useMemo(() => {
    const base = sortRuns(runs);
    return base.sort((a, b) => {
      const x = key(a, sort.col);
      const y = key(b, sort.col);
      return (typeof x === 'string' ? x.localeCompare(String(y), 'fr') : x - (y as number)) * sort.dir;
    });
  }, [runs, sort, unit]); // eslint-disable-line react-hooks/exhaustive-deps

  const th = (c: Col, label: string, num = true) => (
    <th scope="col" aria-sort={sort.col === c ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} data-num={num || undefined}>
      <button type="button" onClick={() => setSort((s) => ({ col: c, dir: s.col === c ? ((-s.dir) as 1 | -1) : num ? -1 : 1 }))}>
        {label}
        <span aria-hidden className={styles.sortMark}>{sort.col === c ? (sort.dir === 1 ? '↑' : '↓') : ''}</span>
      </button>
    </th>
  );

  return (
    <div className={styles.tableScroll}>
      <table className={styles.table}>
        <caption className="u-sr-only">Mesures par run : durée, énergie CodeCarbon et Joule Profiler, contrôle de justesse</caption>
        <thead>
          <tr>
            {th('run', 'Run', false)}
            {th('n', 'n')}
            {th('nt', 'nt')}
            {th('dur', 'Durée')}
            {th('cc', unit === 'energy' ? 'CodeCarbon' : 'CO₂ CodeCarbon')}
            {th('jp', unit === 'energy' ? 'Joule Profiler' : 'CO₂ Joule')}
            {th('ratio', 'CC / JP')}
            {th('err', 'Contrôle')}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const cc = valueOf(results, r, 'codecarbon', unit);
            const jp = valueOf(results, r, 'jouleProfiler', unit);
            const ratio = instrumentRatio(r);
            const ok = r.validation.valid && r.validation.errorL2Rel < r.validation.threshold;
            return (
              <tr key={r.id} data-excluded={!ok || undefined}>
                <th scope="row">
                  <Link to={`/labo?run=${encodeURIComponent(r.id)}`} className={styles.runLink}>
                    <MethodBadge algo={r.algo} size={24} still seed={`t-${r.id}`} />
                    {shortLabel(results, r)}
                    {r.params.pinn && <small className={styles.it}> {r.params.pinn.iterations.toLocaleString('fr-FR')} it.</small>}
                  </Link>
                </th>
                <td>{r.params.n ?? '—'}</td>
                <td>{r.params.nt ?? '—'}</td>
                <td>{formatDuration(r.durationS.median)}</td>
                <td title={r.energy.codecarbon ? formatKWhSci(r.energy.codecarbon.totalJ.median) : undefined}>
                  {cc == null ? 'non mesuré' : formatValue(unit, cc)}
                </td>
                <td title={r.energy.jouleProfiler ? formatKWhSci(r.energy.jouleProfiler.totalJ.median) : undefined}>
                  {jp == null ? 'non mesuré' : formatValue(unit, jp)}
                </td>
                <td>{ratio == null ? '—' : ratio.toLocaleString('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}</td>
                <td>
                  <Stamp run={r} size="sm" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
