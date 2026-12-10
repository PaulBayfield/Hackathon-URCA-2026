/**
 * Barres horizontales sur échelle log, groupées par méthode (DESIGN v2 §7.2,
 * docs/concept/shots/1440-compare.png). Version de départ pleine, version
 * optimisée (et évaluation PINN) en hachures. Flamme au bout de chaque barre
 * (taille = position log), valeur qui roule à droite, trait en I pour
 * l'étendue des 5 répétitions, une note manuscrite CALCULÉE par enseignement.
 * Les barres sont des <rect> SVG dont la largeur s'anime (1,1 s, décalage 140 ms
 * à la première entrée) ; flammes, libellés et notes suivent par transform.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, useInView } from 'motion/react';
import { useNavigate } from 'react-router';
import { Flame, HandNote, MethodBadge, Stamp, Tooltip, flameScale } from '../../../components';
import {
  TOOL_LABEL,
  formatConfig,
  formatDuration,
  formatPower,
  meanPowerW,
  seriesKey,
  type AlgoId,
  type Run,
} from '../../../data';
import { ALGO_META, ALGO_ORDER, PHASE_LABEL, VARIANT_ORDER, runLabel, variantLabel } from '../../../lib/algos';
import { d, easeOut, springSoft, stagger } from '../../../lib/motion';
import { useReducedMotionPref } from '../../../lib/motionPreference';
import { useArena } from '../state';
import { decadeTicks, formatExact, formatTick, logFrac, rangeOf, useMedia, useSize, valueOf } from '../lib';
import { HatchPattern, RollNumber } from '../parts';
import styles from './Bars.module.css';

const SUB: Record<AlgoId, string> = {
  algo1: 'grille, Crank-Nicolson',
  algo2: 'triangles P1',
  algo3: 'PINN, ScimBa',
};

export interface BarNote {
  /** Run dont la barre porte la note. */
  runId: string;
  text: ReactNode;
}

export interface BarsProps {
  runs: Run[];
  domain: [number, number];
  notes?: BarNote[];
  compact?: boolean;
  ariaLabel: string;
}

/** Ordre stable : méthode, variante (départ puis optimisée), PINN entraînement puis évaluation. */
function rowOrder(a: Run, b: Run) {
  return (
    ALGO_ORDER.indexOf(a.algo) - ALGO_ORDER.indexOf(b.algo) ||
    VARIANT_ORDER.indexOf(a.variant) - VARIANT_ORDER.indexOf(b.variant) ||
    (a.phase === 'train' ? 0 : 1) - (b.phase === 'train' ? 0 : 1)
  );
}

export function isLite(results: ReturnType<typeof useArena>['results'], run: Run): boolean {
  if (run.algo === 'algo3') return run.phase === 'infer';
  const role = results.algorithms.find((a) => a.id === run.algo)?.variants.find((v) => v.id === run.variant)?.role;
  return role === 'optimized';
}

export function barLabel(results: ReturnType<typeof useArena>['results'], run: Run): string {
  const v = variantLabel(results, run.algo, run.variant);
  return run.algo === 'algo3' ? `${v}, ${PHASE_LABEL[run.phase].replace(/ 129 × 129$/, '').toLowerCase()}` : v;
}

export function Bars({ runs, domain, notes = [], compact = false, ariaLabel }: BarsProps) {
  const { unit } = useArena();
  const root = useRef<HTMLDivElement>(null);
  const [trackRef, { width: W }] = useSize<HTMLDivElement>();
  const inView = useInView(root, { once: true, amount: 0.2 });
  const reduced = useReducedMotionPref();
  const shown = inView || reduced;
  // Décalage de 140 ms à la première entrée seulement, 0 ensuite (§5.7).
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!inView) return;
    const t = window.setTimeout(() => setSettled(true), 1800);
    return () => window.clearTimeout(t);
  }, [inView]);

  const groups = useMemo(() => {
    const sorted = runs.slice().sort(rowOrder);
    const out: { algo: AlgoId; runs: Run[] }[] = [];
    for (const r of sorted) {
      const g = out.find((x) => x.algo === r.algo);
      if (g) g.runs.push(r);
      else out.push({ algo: r.algo, runs: [r] });
    }
    return out;
  }, [runs]);

  const ticks = decadeTicks(domain, unit);
  const { results, tool } = useArena();
  // Une note tient après la flamme si la barre laisse ~300 px ; sinon elle passe sous le nom de la méthode.
  const narrow = useMedia('(max-width: 600px)');
  const fits = (runId: string) => {
    if (narrow) return false;
    const r = runs.find((x) => x.id === runId);
    const v = r ? valueOf(results, r, tool, unit) : null;
    if (!r || v == null || W <= 0) return false;
    const w = Math.max(14, logFrac(v, domain) * W);
    const labelPx = barLabel(results, r).length * 8.4 + 30;
    return w + 64 + (w < labelPx + 26 ? labelPx : 0) + 250 <= W;
  };
  let index = 0;

  return (
    <div ref={root} className={styles.chart} data-compact={compact || undefined} role="img" aria-label={ariaLabel}>
      <div className={styles.axis} aria-hidden>
        <span />
        <div ref={trackRef} className={styles.ticks}>
          {ticks.map((t, i) => (W > 0 && W < 520 && i % 2 === 1 && i !== ticks.length - 1 ? null :
            <span key={t} style={{ left: `${logFrac(t, domain) * 100}%` }} data-first={i === 0 || undefined} data-last={i === ticks.length - 1 || undefined}>
              {formatTick(unit, t)}
            </span>
          ))}
        </div>
        <span />
      </div>
      {groups.map((g) => (
        <motion.div layout="position" transition={springSoft} key={g.algo} className={styles.group} style={{ ['--c' as string]: ALGO_META[g.algo].colorVar }}>
          <div className={styles.glabel} style={{ gridRow: `span ${g.runs.length}` }}>
            <MethodBadge algo={g.algo} size={compact ? 30 : 58} still={compact} seed={`bars-${g.algo}`} />
            {!compact && (
              <span>
                <b>{ALGO_META[g.algo].name}</b>
                <small>{SUB[g.algo]}</small>
              </span>
            )}
            {!compact &&
              notes
                .filter((n) => g.runs.some((r) => r.id === n.runId) && !fits(n.runId))
                .map((n) => (
                  <motion.span
                    key={n.runId}
                    className={styles.gnote}
                    initial={false}
                    animate={{ opacity: shown ? 1 : 0 }}
                    transition={{ duration: d.small, delay: shown && !settled ? 1.4 : 0 }}
                  >
                    <HandNote tone="red" arrow="down-right" tilt={-3} play={shown} delay={1.4} decorative>
                      {n.text}
                    </HandNote>
                  </motion.span>
                ))}
          </div>
          {g.runs.map((run) => {
            const i = index++;
            return (
              <Row
                key={seriesKey(run) + run.phase}
                run={run}
                domain={domain}
                ticks={ticks}
                W={W}
                shown={shown}
                delay={settled || reduced ? 0 : Math.min(i, 8) * stagger.bars}
                compact={compact}
                note={compact || !fits(run.id) ? undefined : notes.find((n) => n.runId === run.id)?.text}
              />
            );
          })}
        </motion.div>
      ))}
    </div>
  );
}

function Row({
  run,
  domain,
  ticks,
  W,
  shown,
  delay,
  compact,
  note,
}: {
  run: Run;
  domain: [number, number];
  ticks: number[];
  W: number;
  shown: boolean;
  delay: number;
  compact: boolean;
  note?: ReactNode;
}) {
  const { results, tool, unit, hover, setHover } = useArena();
  const navigate = useNavigate();
  const v = valueOf(results, run, tool, unit);
  const meta = ALGO_META[run.algo];
  const lite = isLite(results, run);
  const frac = v != null ? logFrac(v, domain) : 0;
  // ≤ 600 px et petits multiples : le libellé passe sur sa propre ligne, au-dessus de la barre.
  const stacked = useMedia('(max-width: 600px)') || compact;
  const H = compact ? 22 : stacked ? 34 : 42;
  const w = shown && v != null ? Math.max(14, frac * W) : 0;
  const label = barLabel(results, run);
  // Libellé dans la barre (blanc DF, encre EF, puce papier sur hachures) ; dehors si la barre est courte ou PINN pleine.
  const labelPx = label.length * 8.4 + 30;
  const outside = !stacked && w < labelPx + 26;
  const chip = lite || meta.labelOnFill == null;
  const range = rangeOf(results, run, tool, unit);
  const tr = { duration: d.data, ease: easeOut, delay };
  const hl = hover === run.id;
  const open = () => navigate(`/labo?run=${encodeURIComponent(run.id)}`);
  const pid = `hatch-${run.algo}`;
  const noteX = w + 64 + (outside ? labelPx : 0);
  const dim = (hover && !hl) || undefined;

  return (
    <>
      <Tooltip block content={<RowTip run={run} />} className={styles.rowWrap}>
        {stacked && (
          <span className={styles.labTop} data-dim={dim}>
            {label}
          </span>
        )}
        <div
          className={styles.row}
          style={{ height: H }}
          data-hl={hl || undefined}
          data-dim={(hover && !hl) || undefined}
          role="link"
          tabIndex={0}
          aria-label={`${runLabel(results, run)} : ${v != null ? formatExact(unit, v) : 'non mesuré'}. Ouvrir dans le Labo.`}
          onClick={open}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())}
          onPointerEnter={() => setHover(run.id)}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(run.id)}
          onBlur={() => setHover(null)}
        >
          {ticks.map((t) => (
            <span key={t} className={styles.gl} style={{ left: `${logFrac(t, domain) * 100}%` }} aria-hidden />
          ))}
          <svg className={styles.svg} width={Math.max(W, 1)} height={H + 4} aria-hidden>
            <defs>{lite && <HatchPattern id={pid} color={meta.color} />}</defs>
            <motion.rect
              x={compact ? 3 : 4.5}
              y={compact ? 3 : 4.5}
              height={H - 3}
              rx={compact ? 7 : 12}
              fill="#241A33"
              initial={false}
              animate={{ width: Math.max(0, w - 3) }}
              transition={tr}
            />
            <motion.rect
              x={1.5}
              y={1.5}
              height={H - 3}
              rx={compact ? 7 : 12}
              fill={lite ? `url(#${pid})` : meta.color}
              stroke="#241A33"
              strokeWidth={compact ? 2.5 : 3}
              initial={false}
              animate={{ width: Math.max(0, w - 3) }}
              transition={tr}
            />
            {!compact && range && range[1] > range[0] && (
              <motion.g
                initial={false}
                animate={{ opacity: shown ? 1 : 0 }}
                transition={{ duration: d.small, delay: shown ? delay + d.data : 0 }}
                stroke="#241A33"
                strokeWidth={2.5}
                strokeLinecap="round"
              >
                <line x1={logFrac(range[0], domain) * W} x2={logFrac(range[1], domain) * W} y1={H / 2} y2={H / 2} />
                <line x1={logFrac(range[0], domain) * W} x2={logFrac(range[0], domain) * W} y1={H / 2 - 7} y2={H / 2 + 7} />
                <line x1={logFrac(range[1], domain) * W} x2={logFrac(range[1], domain) * W} y1={H / 2 - 7} y2={H / 2 + 7} />
              </motion.g>
            )}
          </svg>
          {!stacked && <motion.span
            className={styles.lab}
            data-on={outside ? 'out' : chip ? 'chip' : meta.labelOnFill === '#FFFFFF' ? 'white' : 'ink'}
            initial={false}
            animate={{ x: outside ? w + (compact ? 10 : 54) : 0, opacity: shown ? 1 : 0 }}
            transition={tr}
          >
            {label}
          </motion.span>}
          {!compact && (
            <motion.span className={styles.flame} initial={false} animate={{ x: w }} transition={tr} aria-hidden>
              <Flame size={stacked ? 34 : 44} scale={flameScale(shown ? frac : 0)} />
            </motion.span>
          )}
          {note && W > 0 && (
            <motion.span
              className={styles.note}
              initial={false}
              animate={{ x: noteX, opacity: shown ? 1 : 0 }}
              transition={{ ...tr, opacity: { duration: d.small, delay: shown ? delay + d.data * 0.8 : 0 } }}
            >
              <HandNote tone="red" arrow="left" tilt={-3} play={shown} delay={delay + d.data * 0.8} decorative>
                {note}
              </HandNote>
            </motion.span>
          )}
        </div>
      </Tooltip>
      <div className={styles.val} data-dim={dim} data-stacked={stacked || undefined} style={stacked ? { minHeight: H } : undefined}>
        {v != null && <RollNumber value={v} unit={unit} className={compact ? styles.numSm : 'u-num-big'} sig={compact ? 2 : 3} />}
      </div>
    </>
  );
}

function RowTip({ run }: { run: Run }) {
  const { results, unit } = useArena();
  const p = meanPowerW(run, 'codecarbon') ?? meanPowerW(run, 'jouleProfiler');
  return (
    <span className={styles.tip}>
      <strong>{runLabel(results, run, { withConfig: false })}</strong>
      {run.params.n != null && <span>{formatConfig(run.params.n, run.params.nt)}</span>}
      <span>Durée d'un calcul : {formatDuration(run.durationS.median)}</span>
      {(['codecarbon', 'jouleProfiler'] as const).map((t) => {
        const v = valueOf(results, run, t, unit);
        return (
          <span key={t}>
            {TOOL_LABEL[t]} : {v == null ? 'non mesuré' : formatExact(unit, v)}
          </span>
        );
      })}
      {p != null && <span>Puissance nette : {formatPower(p)}</span>}
      <span className={styles.tipStamp}>
        <Stamp run={run} size="sm" noTip />
      </span>
      <small>Médiane de {run.repetitions} essais, repos soustrait. Clic : ouvrir dans le Labo.</small>
    </span>
  );
}
