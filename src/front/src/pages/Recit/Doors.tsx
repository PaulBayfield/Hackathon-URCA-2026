/**
 * §5.6 « Deux portes » (aplat sky, dernière section : pas de vague, le pied
 * de page pose la sienne). Porte Arène : aplat sun, mini-barres d'énergie
 * (échelle log) avec leurs flammes. Porte Labo : papier, mini-patch qui
 * rejoue u(t) de la référence. Au survol : la porte se soulève, l'aperçu
 * accélère ×2, le personnage qui dépasse fait coucou.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { scaleLog } from 'd3-scale';
import { CellCrowd, Flame, MethodCharacter, Picto, Reveal, flameScale } from '../../components';
import {
  anyEnergyJ,
  configSpace,
  findRun,
  formatEnergy,
  formatNumber,
  isComparable,
  referenceField,
  referenceRun,
  useFields,
  type FieldSeries,
  type ResultsFile,
  type Run,
} from '../../data';
import { ALGO_META, runShortLabel } from '../../lib/algos';
import { fieldSampler } from '../../lib/fkppMini';
import { easeOut } from '../../lib/motion';
import styles from './Doors.module.css';

type Door = 'arene' | 'labo';

export function Doors({ results, reduced }: { results: ResultsFile; reduced: boolean }) {
  const [hover, setHover] = useState<Door | null>(null);
  const ref = referenceRun(results);
  const on = (d: Door) => ({
    onPointerEnter: () => setHover(d),
    onPointerLeave: () => setHover(null),
    onFocus: () => setHover(d),
    onBlur: () => setHover(null),
  });

  return (
    <section className={`${styles.doors} u-field-sky u-grain`} aria-labelledby="doors-title">
      <div className="u-wrap">
        <Reveal as="h2" className={styles.title}>
          <span id="doors-title">Deux portes. Choisis la tienne.</span>
        </Reveal>
        <div className={styles.grid}>
          <Link to="/arene" className={styles.door} data-tone="sun" data-hover={hover === 'arene' || undefined} {...on('arene')}>
            <span className={styles.peek} data-side="right" aria-hidden>
              <MethodCharacter algo="algo1" height={96} seed="door-arene" working={!reduced} />
            </span>
            <span className={styles.doorHead}>
              <Picto name="cup" size={34} />
              <span className={styles.doorTitle}>L’arène</span>
            </span>
            <span className={styles.doorText}>Toutes les méthodes, toutes les grilles, en course. Plus la flamme est grosse, plus la facture l’est.</span>
            <EnergyBars results={results} fast={hover === 'arene'} reduced={reduced} />
            <span className={styles.cta}>
              Entrer dans l’arène <Picto name="arrow" size={22} />
            </span>
          </Link>

          <Link
            to={ref ? `/labo?run=${encodeURIComponent(ref.id)}` : '/labo'}
            className={styles.door}
            data-tone="paper"
            data-hover={hover === 'labo' || undefined}
            {...on('labo')}
          >
            <span className={styles.peek} data-side="left" aria-hidden>
              <MethodCharacter algo="algo3" height={88} seed="door-labo" working={!reduced} />
            </span>
            <span className={styles.doorHead}>
              <Picto name="flask" size={34} />
              <span className={styles.doorTitle}>Le labo</span>
            </span>
            <span className={styles.doorText}>Ouvre un calcul, affine la grille, regarde la machine chauffer. Tous les chiffres d’un run.</span>
            <MiniPatch fast={hover === 'labo'} reduced={reduced} />
            <span className={styles.cta}>
              Ouvrir le labo <Picto name="arrow" size={22} />
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ---- Aperçu Arène --------------------------------------------------------- */

function useDoorRuns(results: ResultsFile): Run[] {
  return useMemo(() => {
    const c = configSpace(results).largest;
    const out: Run[] = [];
    if (c) {
      for (const [algo, variant] of [
        ['algo1', 'naive'],
        ['algo1', 'lu'],
        ['algo2', 'consistent'],
        ['algo2', 'lumped'],
      ] as const) {
        const r = findRun(results, { algo, variant, n: c.n, nt: c.nt });
        if (r && isComparable(r)) out.push(r);
      }
    }
    const pinn = results.runs.find((r) => r.algo === 'algo3' && r.phase === 'train' && isComparable(r));
    if (pinn) out.push(pinn);
    return out;
  }, [results]);
}

function EnergyBars({ results, fast, reduced }: { results: ResultsFile; fast: boolean; reduced: boolean }) {
  const runs = useDoorRuns(results);
  const es = runs.map((r) => anyEnergyJ(r) ?? 0).filter((e) => e > 0);
  if (!runs.length || !es.length) return <span className={styles.empty}>Les mesures d’énergie ne sont pas encore arrivées.</span>;
  const lo = Math.min(...es);
  const hi = Math.max(...es);
  const x = scaleLog()
    .domain([lo / 4, hi])
    .range([0.08, 1])
    .clamp(true);
  return (
    <span
      className={styles.bars}
      role="img"
      aria-label={`Énergie par calcul, échelle logarithmique : ${runs.map((r) => `${runShortLabel(results, r)} ${formatEnergy(anyEnergyJ(r) ?? 0)}`).join(' ; ')}.`}
    >
      {runs.map((r, i) => {
        const e = anyEnergyJ(r) ?? lo;
        const p = x(e);
        const meta = ALGO_META[r.algo];
        const optimized = r.variant === 'lu' || r.variant === 'lumped';
        return (
          <span key={r.id} className={styles.barRow}>
            <span className={styles.barLabel}>{runShortLabel(results, r)}</span>
            <span className={styles.barTrack}>
              <motion.span
                className={`${styles.bar} ${optimized ? 'u-stripes' : ''}`}
                style={{ ['--c' as string]: meta.color, background: optimized ? undefined : meta.color, width: `${p * 100}%` }}
                initial={reduced ? false : { scaleX: 0.06 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.6 }}
                transition={{ duration: 1.1, ease: easeOut, delay: i * 0.14 }}
              />
              <motion.span
                className={styles.flame}
                style={{ left: `${p * 100}%` }}
                initial={reduced ? false : { opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true, amount: 0.6 }}
                transition={{ duration: 0.3, delay: 0.9 + i * 0.14 }}
              >
                <Flame size={26} scale={flameScale(p)} fast={fast} />
              </motion.span>
            </span>
          </span>
        );
      })}
      <span className={styles.scaleNote}>échelle log : chaque cran multiplie par 10</span>
    </span>
  );
}

/* ---- Aperçu Labo ---------------------------------------------------------- */

function MiniPatch({ fast, reduced }: { fast: boolean; reduced: boolean }) {
  const fields = useFields();
  if (fields.status !== 'ready') {
    return <span className={styles.empty}>{fields.status === 'loading' ? 'Les champs arrivent…' : 'Les champs u(x, y, t) ne sont pas encore publiés.'}</span>;
  }
  const s = referenceField(fields.data) ?? fields.data.series.find((x) => x.frames.length > 1);
  if (!s || !s.frames.length) return <span className={styles.empty}>Les champs u(x, y, t) ne sont pas encore publiés.</span>;
  return <MiniCrowd series={s} fast={fast} reduced={reduced} />;
}

function MiniCrowd({ series, fast, reduced }: { series: FieldSeries; fast: boolean; reduced: boolean }) {
  const frames = series.frames;
  const t0 = frames[0].t;
  const t1 = frames[frames.length - 1].t;
  const buf = useMemo(() => new Float32Array(series.size * series.size), [series]);
  const state = useRef({ t: reduced ? t1 : t0, hold: 0 });
  const fastRef = useRef(fast);
  fastRef.current = fast;
  const tRef = useRef<HTMLSpanElement>(null);

  const fill = useCallback(
    (t: number) => {
      let k = 0;
      while (k < frames.length - 2 && frames[k + 1].t < t) k++;
      const a = frames[k];
      const z = frames[Math.min(k + 1, frames.length - 1)];
      const u = z.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (z.t - a.t))) : 0;
      for (let q = 0; q < buf.length; q++) buf[q] = a.data[q] * (1 - u) + z.data[q] * u;
      if (tRef.current) tRef.current.textContent = `t = ${formatNumber(t, { decimals: 1 })}`;
    },
    [frames, buf],
  );
  const sampler = useMemo(() => {
    fill(state.current.t);
    return fieldSampler(buf, series.size);
  }, [buf, series.size, fill]);

  const onFrame = useCallback(
    (dt: number) => {
      const st = state.current;
      const speed = fastRef.current ? 2 : 1;
      if (st.t >= t1) {
        st.hold += dt * speed;
        if (st.hold > 1.2) {
          st.hold = 0;
          st.t = t0;
        }
      } else st.t = Math.min(t1, st.t + ((t1 - t0) / 6) * dt * speed);
      fill(st.t);
    },
    [t0, t1, fill],
  );

  return (
    <span className={styles.mini}>
      <span className={styles.miniPatch}>
        <CellCrowd sample={sampler} onFrame={onFrame} still={reduced} pitch={19} ariaLabel={`${series.label} : la tumeur rejouée de t = ${formatNumber(t0)} à ${formatNumber(t1)}.`} />
      </span>
      <span className={styles.miniMeta}>
        <span className="u-chip">
          <span ref={tRef}>t = {formatNumber(reduced ? t1 : t0, { decimals: 1 })}</span>
        </span>
        <span className={styles.miniLabel}>{series.label}</span>
      </span>
    </span>
  );
}
