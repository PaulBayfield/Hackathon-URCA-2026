/**
 * #course — « La course » (DESIGN v2 §7.2 §6.2), aplat soleil : le moment
 * orchestré de l'Arène. Trois courses en onglets-autocollants : DF naïf
 * contre LU, EF consistante contre lumpée, PINN petit contre grand réseau
 * (entraînement). Sous la course : l'écart selon la config, en sparkline d'encre.
 */
import { useMemo, useState } from 'react';
import { EmptyState, StickerTabs } from '../../../components';
import {
  configKey,
  findRun,
  formatConfig,
  formatInt,
  formatRatio,
  isComparable,
  problemSize,
  speedup,
  type AlgoId,
  type Config,
  type ResultsFile,
  type Run,
  type VariantId,
} from '../../../data';
import { ALGO_META, variantLabel } from '../../../lib/algos';
import { Race } from '../export';
import { useArena } from '../state';
import { useSize } from '../lib';
import { Section } from '../Section';
import styles from './Course.module.css';

interface RaceDef {
  id: string;
  algo: AlgoId;
  a: VariantId;
  b: VariantId;
  tab: string;
}

const RACES: RaceDef[] = [
  { id: 'df', algo: 'algo1', a: 'naive', b: 'lu', tab: 'Naïf contre LU' },
  { id: 'ef', algo: 'algo2', a: 'consistent', b: 'lumped', tab: 'Consistante contre lumpée' },
  { id: 'pinn', algo: 'algo3', a: 'large', b: 'small', tab: 'Grand contre petit réseau' },
];

/** Run d'entraînement PINN d'une variante : le valide le plus entraîné, sinon le dernier. */
function pinnTrain(results: ResultsFile, variant: VariantId): Run | undefined {
  const all = results.runs
    .filter((r) => r.algo === 'algo3' && r.variant === variant && r.phase === 'train')
    .sort((x, y) => (y.params.pinn?.iterations ?? 0) - (x.params.pinn?.iterations ?? 0));
  return all.find((r) => isComparable(r)) ?? all[0];
}

function lanesFor(results: ResultsFile, def: RaceDef, cfg: Config | null) {
  const get = (v: VariantId) =>
    def.algo === 'algo3' ? pinnTrain(results, v) : cfg ? findRun(results, { algo: def.algo, variant: v, n: cfg.n, nt: cfg.nt }) : undefined;
  const a = get(def.a);
  const b = get(def.b);
  if (!a || !b) return null;
  const sub = (r: Run) => {
    if (r.algo === 'algo3' && r.params.pinn) {
      const p = r.params.pinn;
      return `${p.hiddenLayers.length} couches de ${p.hiddenLayers[0]} neurones, ${formatInt(p.parameters)} paramètres, ${formatInt(p.iterations)} itérations d'entraînement`;
    }
    return results.algorithms.find((x) => x.id === r.algo)?.variants.find((v) => v.id === r.variant)?.description;
  };
  return [a, b].map((run) => ({ run, sub: sub(run) }));
}

export function Course() {
  const { results, space, config, tool, unit } = useArena();
  const [raceId, setRaceId] = useState(RACES[0].id);
  const def = RACES.find((r) => r.id === raceId)!;
  const lanes = useMemo(() => lanesFor(results, def, config), [results, def, config]);
  const name = ALGO_META[def.algo].name;

  return (
    <Section
      id="course"
      field="sun"
      next="paper"
      wave={1}
      padTop={84}
      className={styles.section}
      title="La course"
      lede={
        <>
          Chaque coureur avance au rythme de son vrai temps de calcul, et la flamme dans son dos grossit avec l'énergie
          dépensée. Avant le départ, à toi de parier.
        </>
      }
      aside={
        <StickerTabs
          label="Choisir la course"
          items={RACES.map((r) => ({ id: r.id, label: r.tab }))}
          value={raceId}
          onChange={setRaceId}
          size="sm"
          className={styles.tabs}
        />
      }
    >
      <p className={styles.context}>
        {name}
        {def.algo !== 'algo3' && config ? `, ${formatConfig(config.n, config.nt)}` : def.algo === 'algo3' ? ', entraînement (indépendant de la grille)' : ''}
      </p>
      {lanes ? (
        <Race
          key={def.id}
          results={results}
          lanes={lanes}
          tool={tool}
          unit={unit}
          caption={def.algo !== 'algo3' && config ? formatConfig(config.n, config.nt) : undefined}
          resetKey={`${lanes.map((l) => l.run.id).join('|')}-${tool}-${unit}`}
        />
      ) : (
        <EmptyState algo={def.algo}>
          Les mesures de {variantLabel(results, def.algo, def.a).toLowerCase()} et {variantLabel(results, def.algo, def.b).toLowerCase()} ne
          sont pas encore arrivées.
        </EmptyState>
      )}
      {def.algo !== 'algo3' && space.available.length > 1 && <RatioSpark def={def} current={config} />}
    </Section>
  );
}

/** L'écart grandit-il avec la taille ? Une sparkline d'encre et les rapports en puces. */
function RatioSpark({ def, current }: { def: RaceDef; current: Config | null }) {
  const { results, space, tool } = useArena();
  const [ref, { width }] = useSize<HTMLDivElement>();
  const pts = useMemo(
    () =>
      space.available
        .map((c) => {
          const a = findRun(results, { algo: def.algo, variant: def.a, n: c.n, nt: c.nt });
          const b = findRun(results, { algo: def.algo, variant: def.b, n: c.n, nt: c.nt });
          const ok = a && b && isComparable(a, tool) && isComparable(b, tool);
          return { c, r: ok ? speedup(a, b, tool) : null, size: a ? problemSize(a) ?? 0 : 0 };
        })
        .filter((p): p is { c: Config; r: number; size: number } => p.r != null)
        .sort((x, y) => x.size - y.size),
    [results, space.available, def, tool],
  );
  if (pts.length < 2) return null;
  const W = Math.max(width, 160);
  const H = 64;
  const lo = Math.min(...pts.map((p) => p.r));
  const hi = Math.max(...pts.map((p) => p.r));
  const x = (i: number) => 10 + (i / (pts.length - 1)) * (W - 20);
  const y = (r: number) => H - 12 - ((r - lo) / (hi - lo || 1)) * (H - 24);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.r).toFixed(1)}`).join('');
  const first = pts[0];
  const last = pts[pts.length - 1];
  return (
    <div className={styles.spark}>
      <div className={styles.sparkHead}>
        <h3>L'écart selon la taille du calcul</h3>
        <p>
          De la plus petite config à la plus grande, l'avantage passe de {formatRatio(first.r)} à {formatRatio(last.r)}.
        </p>
      </div>
      <div ref={ref} className={styles.sparkSvg}>
        <svg width={W} height={H} role="img" aria-label={`Rapports ${pts.map((p) => formatRatio(p.r)).join(', ')}, de la plus petite configuration à la plus grande`}>
          <path d={d} fill="none" stroke="#241A33" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          {pts.map((p, i) => {
            const on = current && configKey(current) === configKey(p.c);
            return <circle key={configKey(p.c)} cx={x(i)} cy={y(p.r)} r={on ? 7 : 4.5} fill={on ? '#FFF9F2' : '#241A33'} stroke="#241A33" strokeWidth={3} />;
          })}
        </svg>
      </div>
      <ul className={styles.sparkVals}>
        {pts.map((p) => (
          <li key={configKey(p.c)} className="u-chip" data-on={(current && configKey(current) === configKey(p.c)) || undefined} title={formatConfig(p.c.n, p.c.nt)}>
            <span className={styles.sparkCfg}>{formatConfig(p.c.n, p.c.nt)}</span> {formatRatio(p.r)}
          </li>
        ))}
      </ul>
    </div>
  );
}
