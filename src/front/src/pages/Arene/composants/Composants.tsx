/**
 * #composants — « Où part l'énergie » (DESIGN v2 §7.2 §6.5), aplat papier.
 * Barres empilées à 100 % (ou absolues, échelle log) ; l'interrupteur
 * « proportion / absolu » transforme les barres. Un instrument à la fois.
 */
import { useMemo, useRef, useState } from 'react';
import { useInView } from 'motion/react';
import { HandNote, Switch } from '../../../components';
import { TOOL_LABEL, ccIsFlat, components, formatConfig, formatPercent, median, isComparable, runsForConfig, type Run } from '../../../data';
import { useReducedMotionPref } from '../../../lib/motionPreference';
import { SegSwatch, StackedBars, type StackRow, type SegTone } from '../export/StackedBars';
import { useArena } from '../state';
import { decadeDomain, formatValue, fromJ, valueOf, shortLabel } from '../lib';
import { Section } from '../Section';
import styles from './Composants.module.css';

const LABEL: Record<string, string> = {
  cpu: 'cpu',
  ram: 'ram',
  gpu: 'gpu',
  package: 'package',
  dram: 'dram',
  core: 'cœurs',
  uncore: 'uncore',
  pkgRest: 'reste du package',
};

export function Composants({ last = false }: { last?: boolean }) {
  const { results, config, all, tool, unit } = useArena();
  const [mode, setMode] = useState<'share' | 'absolute'>('share');
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.2 });
  const reduced = useReducedMotionPref();

  const runs = useMemo(() => {
    const base = config ? runsForConfig(results, config) : results.runs.filter((r) => r.algo === 'algo3');
    return base
      .filter((r) => isComparable(r, tool) && r.energy[tool])
      .sort((a, b) => (valueOf(results, b, tool, unit) ?? 0) - (valueOf(results, a, tool, unit) ?? 0));
  }, [results, config, tool, unit]);

  const ccRaw = tool === 'codecarbon' && runs.length > 0 && runs.every((r) => ccIsFlat(r));

  const rows: StackRow[] = useMemo(
    () =>
      runs.map((r) => {
        const conv = (j: number) => fromJ(results, r, j, unit);
        const label = shortLabel(results, r);
        if (ccRaw) {
          const c = r.energy.codecarbon!.components;
          const cpuNet = c.cpu?.netJ.median ?? 0;
          const cpuRaw = c.cpu?.rawJ?.median ?? cpuNet;
          const ramRaw = c.ram?.rawJ?.median ?? 0;
          const segments = [
            { id: 'cpu', label: 'cpu net', value: conv(cpuNet) },
            { id: 'cpuIdle', label: 'cpu au repos', short: 'repos', value: conv(Math.max(0, cpuRaw - cpuNet)), modeled: true, detail: <span>Consommation au repos, soustraite du net.</span> },
            { id: 'ram', label: 'ram modélisée', short: 'ram', value: conv(ramRaw), modeled: true, detail: <span>Puissance constante d'après la taille de la RAM : retirée avec le repos.</span> },
          ].filter((s) => s.value > 0);
          return { id: `${r.id}-cc-raw`, label, algo: r.algo, tool, total: segments.reduce((a, s) => a + s.value, 0), segments };
        }
        const comps = components(r, tool);
        const get = (id: string) => comps.find((c) => c.id === id);
        const segments: StackRow['segments'] = [];
        if (tool === 'jouleProfiler') {
          const pkg = get('package');
          const core = get('core');
          const uncore = get('uncore');
          const dram = get('dram');
          const psys = get('psys');
          if (pkg && (core || uncore)) {
            if (core) segments.push({ id: 'core', label: LABEL.core, value: conv(core.j) });
            if (uncore) segments.push({ id: 'uncore', label: LABEL.uncore, short: 'unc.', value: conv(uncore.j) });
            const rest = pkg.j - (core?.j ?? 0) - (uncore?.j ?? 0);
            if (rest > 0) segments.push({ id: 'pkgRest', label: LABEL.pkgRest, short: 'reste', value: conv(rest), detail: <span>Package moins cœurs et uncore : caches, contrôleurs.</span> });
          } else if (pkg) segments.push({ id: 'package', label: LABEL.package, short: 'pkg', value: conv(pkg.j) });
          if (dram) segments.push({ id: 'dram', label: LABEL.dram, value: conv(dram.j) });
          if (psys && segments[0]) segments[0] = { ...segments[0], detail: <span>psys (plateforme entière) : {formatValue(unit, conv(psys.j))}, non additionné.</span> };
        } else {
          for (const id of ['cpu', 'ram', 'gpu']) {
            const c = get(id);
            if (c) segments.push({ id, label: LABEL[id], value: conv(c.j), modeled: c.modeled, detail: c.modeled ? <span>Modélisée d'après la taille de la RAM, pas mesurée.</span> : undefined });
          }
        }
        return { id: `${r.id}-${tool}`, label, algo: r.algo, tool, total: conv(r.energy[tool]!.totalJ.median), segments };
      }),
    [runs, ccRaw, results, unit, tool],
  );

  const totals = rows.map((r) => r.total).filter((v) => v > 0);
  const domain = totals.length ? decadeDomain(Math.min(...totals), Math.max(...totals), unit) : undefined;
  const coreShare = median(
    runs
      .map((r: Run) => {
        const j = r.energy.jouleProfiler;
        return j?.components.core && j.components.package ? j.components.core.netJ.median / j.components.package.netJ.median : NaN;
      })
      .filter(Number.isFinite),
  );

  const legend: { tone: SegTone; label: string }[] = ccRaw
    ? [
        { tone: 'heat', label: 'cpu net' },
        { tone: 'idle', label: 'cpu au repos (soustrait)' },
        { tone: 'sunHatch', label: 'ram modélisée' },
      ]
    : tool === 'jouleProfiler'
      ? [
          { tone: 'heat', label: 'cœurs' },
          { tone: 'sunHatch', label: 'uncore' },
          { tone: 'soft', label: 'reste du package' },
          { tone: 'softDots', label: 'dram' },
        ]
      : [
          { tone: 'heat', label: 'cpu' },
          { tone: 'sunHatch', label: 'ram' },
          { tone: 'softDots', label: 'gpu' },
        ];

  return (
    <Section
      id="composants"
      field="paper"
      next={null}
      padTop={110}
      className={last ? undefined : styles.notLast}
      title="Où part l'énergie"
      lede={
        tool === 'jouleProfiler' ? (
          <>Joule Profiler découpe en domaines RAPL : le package (cœurs, uncore, reste) et la mémoire dram. La mesure psys, la plateforme entière, est donnée au survol et jamais additionnée.</>
        ) : (
          <>CodeCarbon découpe en cpu, ram et gpu. Sa ram est modélisée à puissance constante : elle disparaît avec la soustraction du repos.</>
        )
      }
      aside={<Switch label="Échelle des barres" checked={mode === 'absolute'} onChange={(on) => setMode(on ? 'absolute' : 'share')} offLabel="Proportion" onLabel="Absolu" />}
    >
      <div ref={ref} className={styles.body}>
        <div className={styles.head}>
          <p className={styles.context}>
            {all ? 'Ici, la plus grande config : ' : 'Ici : '}
            {config ? formatConfig(config.n, config.nt) : 'réseau de neurones'}, mesuré par {TOOL_LABEL[tool]}
            {ccRaw ? ', valeurs brutes avec le repos compris' : ''}.
          </p>
          <ul className={styles.legend} aria-label="Légende des segments">
            {legend.map((l) => (
              <li key={l.label}>
                <SegSwatch tone={l.tone} /> {l.label}
              </li>
            ))}
          </ul>
        </div>
        {rows.length ? (
          <StackedBars rows={rows} mode={mode} format={(v) => formatValue(unit, v)} domain={domain} shown={inView || reduced} />
        ) : (
          <p className={styles.none}>Aucun calcul validé pour cette configuration.</p>
        )}
        <p className={styles.foot}>
          {mode === 'absolute' ? 'Longueur : total en échelle log, segments au prorata.' : ccRaw ? 'Chaque barre = 100 % du total brut CodeCarbon.' : "Chaque barre = 100 % du total net de l'instrument."}
        </p>
        {tool === 'jouleProfiler' && Number.isFinite(coreShare) && (
          <HandNote tone="red" tilt={-2} arrow="up-left" className={styles.finding}>
            les cœurs pèsent {formatPercent(coreShare)} du package : c'est d'abord du calcul, la mémoire reste marginale
          </HandNote>
        )}
        {ccRaw && (
          <HandNote tilt={-2} arrow="up-left" className={styles.finding}>
            une fois le repos soustrait, CodeCarbon dit 100 % cpu pour chaque calcul. Bascule sur Joule Profiler pour le détail.
          </HandNote>
        )}
      </div>
    </Section>
  );
}
