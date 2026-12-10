/**
 * §5.5 « Un calcul faux ne compte pas » (aplat mint).
 * Une vignette-patch par série publiée (champ à t = T, cellules carrées)
 * défile vers un portillon : un poteau d'encre avec la pancarte « 5 % ».
 * Au passage, chacune reçoit son tampon. Une recalée se hachure et tombe
 * dans la rangée « Recalés ». L'erreur n'est jamais une position.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useMotionValue, useMotionValueEvent, useScroll, useTransform, type MotionValue } from 'motion/react';
import { CellField, HandNote, MethodBadge, Reveal, Stamp, WaveEdge, stampOf } from '../../components';
import {
  excludedRuns,
  findRunById,
  formatPercent,
  isValid,
  pinnCounterpart,
  problemSize,
  seriesKey,
  sortRuns,
  useFields,
  type FieldsFile,
  type ResultsFile,
  type Run,
} from '../../data';
import { ALGO_META, runShortLabel, variantLabel } from '../../lib/algos';
import styles from './Gate.module.css';

interface Item {
  run: Run;
  data: number[] | null;
  size: number;
  valid: boolean;
}

function buildItems(results: ResultsFile, fields: FieldsFile | null): Item[] {
  const T = results.problem.T;
  const ok = (r: Run) => r.validation.valid && isValid(r);
  if (fields) {
    // Une vignette par série (algo, variante, itérations PINN). Le PINN montre son
    // ÉVALUATION (elle produit le champ). Les séries alternent les grilles exportées
    // (32, 64, 128…) : chaque vignette est dessinée à la grille de SON run.
    const cands = new Map<string, Item[]>();
    for (const s of fields.series) {
      let run = findRunById(results, s.runId);
      if (run?.phase === 'train') run = pinnCounterpart(results, run) ?? run;
      if (!run) continue;
      const frame = s.frames.find((f) => Math.abs(f.t - T) < 1e-6) ?? null;
      if (!frame) continue;
      const key = seriesKey(run);
      const list = cands.get(key) ?? [];
      list.push({ run, data: frame.data, size: s.size, valid: ok(run) });
      cands.set(key, list);
    }
    if (cands.size) {
      const size = (r: Run) => problemSize(r) ?? 0;
      const firsts = [...cands.values()].map((l) => l.slice().sort((a, b) => size(b.run) - size(a.run))[0]);
      const order = sortRuns(firsts.map((i) => i.run)).map((r) => seriesKey(r));
      const keys = [...cands.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
      const grids = [...new Set(results.runs.map((r) => r.params.n).filter((n): n is number => n != null))].sort((a, b) => b - a);
      return keys.map((key, j) => {
        const list = cands.get(key)!.slice().sort((a, b) => size(b.run) - size(a.run));
        const want = grids.length ? grids[j % grids.length] : null;
        return list.find((it) => it.run.params.n === want) ?? list[0];
      });
    }
  }
  const bySeries = new Map<string, Run>();
  for (const r of sortRuns(results.runs)) if (r.phase !== 'infer') bySeries.set(seriesKey(r), r);
  return [...bySeries.values()].map((run) => ({ run, data: null, size: 0, valid: ok(run) }));
}

export function Gate({ results, reduced }: { results: ResultsFile; reduced: boolean }) {
  const fieldsState = useFields();
  const fields = fieldsState.status === 'ready' ? fieldsState.data : null;
  const items = useMemo(() => buildItems(results, fields), [results, fields]);
  const excluded = useMemo(() => excludedRuns(results), [results]);
  const maxErr = useMemo(
    () => Math.max(0, ...results.runs.filter((r) => !r.validation.isReference && r.validation.valid).map((r) => r.validation.errorL2Rel)),
    [results],
  );
  const thr = results.problem.validityThreshold;

  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(900);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // La file avance pendant que la section entre à l'écran, puis reste en place.
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start 0.8', 'start 0.05'] });
  const still = useMotionValue(1);
  const p = reduced ? still : scrollYProgress;
  const k = items.length;
  const tau = useTransform(p, (v) => Math.min(1, Math.max(0, (v - 0.02) / 0.9)) * (k + 1.2));
  const [crossed, setCrossed] = useState(reduced ? k : 0);
  useMotionValueEvent(tau, 'change', (v) => setCrossed(Math.min(k, Math.floor(v))));
  useEffect(() => {
    if (reduced) setCrossed(k);
  }, [reduced, k]);

  const nValid = items.filter((i) => i.valid).length;
  const nInvalid = k - nValid;
  const narrow = W < 640;
  const gateX = W * (narrow ? 0.2 : 0.26);
  const gap = narrow ? 10 : 18;
  const lead = narrow ? 18 : 44;
  const zone = W - gateX - lead;
  const s = narrow ? 104 : Math.max(84, Math.min(124, zone / Math.max(1, nValid, nInvalid) - gap));
  const cols = Math.max(1, Math.floor((zone + gap) / (s + gap)));
  const capH = narrow ? 72 : 66;
  const pitchY = s + capH;
  const validRows = Math.max(1, Math.ceil(nValid / cols));
  const exclY = validRows * pitchY + 64;
  const height = exclY + (nInvalid ? Math.ceil(nInvalid / cols) * pitchY + 40 : 0);

  let vi = 0;
  let xi = 0;
  const slots = items.map((it) => {
    const j = it.valid ? nValid - 1 - vi++ : nInvalid - 1 - xi++;
    const base = it.valid ? 30 : exclY + 30;
    return { col: j % cols, y: base + Math.floor(j / cols) * pitchY, fall: !it.valid };
  });

  return (
    <section ref={sectionRef} className={`${styles.gate} u-field-mint u-grain u-section`} data-reduced={reduced || undefined} aria-labelledby="gate-title">
      <div className={styles.sticky}>
        <div className={`u-wrap ${styles.inner}`}>
          <header className={styles.head}>
            <Reveal as="h2" className={styles.title}>
              <span id="gate-title">Un calcul faux ne compte pas</span>
            </Reveal>
            <p className={`u-lede ${styles.lede}`}>
              À t{' '}=
              {' '}
              {results.problem.T}, on compare chaque calcul à la référence. Sous {formatPercent(thr, 2)} d’erreur, il entre dans
              la comparaison d’énergie. Au-dessus (un réseau pas assez entraîné, par exemple), il en sort. L’erreur ne sert qu’à ça.
            </p>
            {excluded.length === 0 && (
              <p className={styles.allPass}>Toutes les configurations passent le contrôle (max : {formatPercent(maxErr)}).</p>
            )}
          </header>

          <div ref={stageRef} className={styles.stage} style={{ height }}>
            <div className={styles.post} style={{ left: gateX }} aria-hidden>
              <span className={styles.sign}>
                {formatPercent(thr, 2)}
              </span>
            </div>
            <span className={styles.rowLabel} style={{ left: gateX + lead, top: -6 }}>
              {narrow ? 'Validés' : 'Validés : ils entrent dans la comparaison'}
            </span>
            {nInvalid > 0 && (
              <span className={`${styles.rowLabel} ${styles.rowLabelFail}`} style={{ left: gateX + lead, top: exclY - 6 }}>
                Recalés
              </span>
            )}
            {nInvalid > 0 && !narrow && (
              <HandNote tone="red" arrow="right" tilt={-3} className={styles.fallNote} style={{ left: Math.max(0, gateX - 262), top: exclY + 30 + s * 0.2 }} play={crossed >= k}>
                trop d’erreur : on ne compte pas son énergie
              </HandNote>
            )}
            {items.map((it, i) => (
              <Thumb
                key={it.run.id}
                item={it}
                i={i}
                tau={tau}
                slot={slots[i]}
                layout={{ gateX, gap, s, lead }}
                crossed={crossed > i}
                results={results}
                reduced={reduced}
              />
            ))}
          </div>

          {excluded.length > 0 && (
            <ul className={styles.excluded} aria-label="Runs exclus des comparaisons d'énergie">
              {excludedLines(results, excluded).map((l) => (
                <li key={l.key}>{l.text}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <WaveEdge to="sky" variant={2} />
    </section>
  );
}

/**
 * Une ligne par réseau ou par série recalée (entraînement et évaluation du même
 * PINN fusionnés) : « PINN 3×32 sous-entraîné (500 itérations) : 15 % d'erreur,
 * entraînement et évaluation exclus. »
 */
function excludedLines(results: ResultsFile, runs: Run[]): { key: string; text: string }[] {
  const groups = new Map<string, Run[]>();
  for (const r of runs) {
    const key = `${r.algo}-${r.variant}-${r.params.pinn?.iterations ?? ''}-${r.params.n ?? ''}-${r.params.nt ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()].map(([key, rs]) => {
    const r = rs[0];
    const who = capTop(results, r);
    const head = (r.validation.reason ?? '').split(' : ')[0].trim();
    const short = ALGO_META[r.algo].short;
    const lead = head ? (head.startsWith(short + ' ') ? `${who} ${head.slice(short.length + 1)}` : `${who}, ${head}`) : who;
    const phases = new Set(rs.map((x) => x.phase));
    const tail = r.algo === 'algo3' && phases.has('train') && phases.has('infer') ? 'entraînement et évaluation exclus' : 'exclu de la comparaison';
    return { key, text: `${lead} : ${formatPercent(Math.max(...rs.map((x) => x.validation.errorL2Rel)))} d’erreur, ${tail}.` };
  });
}

const SHORT_VARIANT: Record<string, string> = { naive: 'naïf', lu: 'LU', consistent: 'consistante', lumped: 'lumpée' };

/** Ligne 1 de la légende : méthode + variante, court. */
function capTop(results: ResultsFile, run: Run): string {
  if (run.algo === 'algo3') return `PINN ${variantLabel(results, run.algo, run.variant).replace(/^Réseau\s*/i, '')}`;
  return `${ALGO_META[run.algo].short} ${SHORT_VARIANT[run.variant] ?? variantLabel(results, run.algo, run.variant)}`;
}
/** Ligne 2 : l'erreur (ou « la référence »). */
function capErr(run: Run): string {
  return run.validation.isReference ? 'la référence' : `erreur ${formatPercent(run.validation.errorL2Rel)}`;
}
/** Puce sur l'image : la grille du run, ou les itérations du PINN. */
function capChip(run: Run): string | null {
  if (run.params.pinn) return `${run.params.pinn.iterations} it.`;
  return run.params.n != null ? `n ${run.params.n}` : null;
}

function Thumb({
  item,
  i,
  tau,
  slot,
  layout,
  crossed,
  results,
  reduced,
}: {
  item: Item;
  i: number;
  tau: MotionValue<number>;
  slot: { col: number; y: number; fall: boolean };
  layout: { gateX: number; gap: number; s: number; lead: number };
  crossed: boolean;
  results: ResultsFile;
  reduced: boolean;
}) {
  const { gateX, gap, s, lead } = layout;
  const pitch = s + gap;
  const slotX = gateX + lead + slot.col * pitch;
  const easeO = (u: number) => 1 - Math.pow(1 - u, 3);
  const back = (u: number) => 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);
  const x = useTransform(tau, (t) => {
    const d = t - (i + 1);
    if (d < 0) return gateX - s / 2 + d * pitch;
    const u = easeO(Math.min(1, d / 0.85));
    return gateX - s / 2 + (slotX - (gateX - s / 2)) * u;
  });
  const y = useTransform(tau, (t) => {
    const d = t - (i + 1);
    if (d < 0) return 30;
    const u = Math.min(1, d / 0.85);
    const e = slot.fall ? back(u) : easeO(u);
    return 30 + (slot.y - 30) * e;
  });
  const rotate = useTransform(tau, (t) => {
    if (!slot.fall) return 0;
    const d = t - (i + 1);
    if (d < 0) return 0;
    return -9 * Math.min(1, d / 0.85);
  });
  const opacity = useTransform(tau, (t) => Math.max(0, Math.min(1, 1 + (t - (i + 1)) / 2.4)));
  // La vignette est dessinée à la grille du run (plafonnée à la résolution exportée).
  const own = item.run.params.n ?? item.size - 1;
  const n = item.size > 1 ? Math.max(8, Math.min(own, item.size - 1)) : 32;
  const chip = capChip(item.run);
  return (
    <motion.figure
      className={styles.thumb}
      data-valid={item.valid || undefined}
      data-crossed={crossed || undefined}
      style={{ x, y, rotate, opacity, width: s }}
    >
      <div className={styles.img}>
        {item.data ? (
          <CellField data={item.data} size={item.size} n={n} breathe={false} eyes={false} ariaLabel={`u à t = T, ${runShortLabel(results, item.run)}`} />
        ) : (
          <div className={styles.tile} />
        )}
        {/* Le même champ pour tous (c'est le but) : c'est la méthode qui distingue les vignettes. */}
        <span className={styles.who} aria-hidden>
          <MethodBadge algo={item.run.algo} size={Math.round(s * 0.46)} still={reduced} mood={item.valid ? undefined : 'wavy'} seed={`gate-${item.run.id}`} />
        </span>
        <span className={styles.hatch} aria-hidden />
        <span className={styles.stampSlot}>{crossed && (
            <Stamp run={item.run} size="sm" drop={reduced ? undefined : 1}>
              {stampOf(item.run).state === 'ok' ? 'validé' : stampOf(item.run).state === 'ref' ? 'référence' : 'recalé'}
            </Stamp>
          )}</span>
        {chip && <span className={styles.nChip}>{chip}</span>}
      </div>
      <figcaption className={styles.cap}>
        <span className={styles.capName} style={{ color: ALGO_META[item.run.algo].deepVar }}>
          {capTop(results, item.run)}
        </span>
        <span className={styles.capErr}>{capErr(item.run)}</span>
      </figcaption>
    </motion.figure>
  );
}
