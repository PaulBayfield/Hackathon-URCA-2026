/**
 * #instruments — « CodeCarbon contre Joule Profiler » (DESIGN v2 §7.2 §6.4),
 * aplat ciel. Deux personnages-instruments (machine pleine --sun, machine
 * papier creuse), un nuage log-log où chaque run est un mini-badge de méthode,
 * la diagonale y = x tracée en tirets, bandes ±10 % / ±25 % en papier.
 * Les badges partent de la diagonale et glissent vers leur vraie valeur.
 */
import { useMemo, useRef, useState } from 'react';
import { motion, useInView } from 'motion/react';
import { scaleLinear, scaleLog } from 'd3-scale';
import { AnimatedNumber, Bubble, ChartTooltip, HandNote, InstrumentMark, Machine, MethodBadge } from '../../../components';
import {
  comparableRuns,
  formatConfig,
  formatDuration,
  formatNumber,
  formatPower,
  instrumentRatio,
  median,
  type Run,
} from '../../../data';
import { d, easeOut, springSoft } from '../../../lib/motion';
import { useReducedMotionPref } from '../../../lib/motionPreference';
import { useArena } from '../state';
import { decadeDomain, decadeTicks, formatTick, formatValue, hash01, useSize, valueOf, shortLabel } from '../lib';
import { Section } from '../Section';
import styles from './Instruments.module.css';

export function Instruments() {
  const { results, unit } = useArena();
  const runs = useMemo(() => comparableRuns(results, 'codecarbon').filter((r) => instrumentRatio(r) != null), [results]);
  const ratios = runs.map((r) => instrumentRatio(r)!);
  const med = median(ratios);
  const pc = results.protocol;
  const shortRuns = runs.filter((r) => r.durationS.median < 0.1);
  const longRuns = runs.filter((r) => r.durationS.median >= 1);
  const medShort = median(shortRuns.map((r) => instrumentRatio(r)!));
  const medLong = median(longRuns.map((r) => instrumentRatio(r)!));
  const rapl = pc.jouleProfiler.raplDomains.map((x) => x.replace(/-\d+$/, '').toLowerCase()).join(', ');

  return (
    <Section
      id="instruments"
      field="sky"
      next="paper"
      wave={3}
      padTop={80}
      title="CodeCarbon contre Joule Profiler"
      lede={
        <>
          Même machine, mêmes calculs, deux façons de compter. Chaque badge est un run validé : à droite ce que lit Joule Profiler,
          en hauteur ce qu'estime CodeCarbon. Sur la diagonale, ils sont d'accord.
        </>
      }
    >
      {runs.length === 0 ? (
        <p className={styles.none}>Aucun run n'a été mesuré par les deux instruments : la comparaison attend les mesures.</p>
      ) : (
        <div className={styles.layout}>
          <figure className={styles.fig}>
            <Scatter runs={runs} />
            <figcaption className={styles.caption}>
              {runs.length} runs validés, échelles log. Glisser pour zoomer, double-clic pour revenir.
              {unit === 'co2' && " En CO₂, le nuage est le même : l'intensité carbone n'est qu'un facteur d'échelle."}
            </figcaption>
          </figure>
          <div className={styles.side}>
            <div className={styles.duel} aria-hidden>
              <div className={styles.duelist}>
                <Bubble tail="bottom-left" className={styles.duelBubble}>
                  Je relève la puissance toutes les {pc.codecarbon.measurePowerSecs} s{pc.codecarbon.trackingMode === 'machine' ? ', pour toute la machine' : ''}.
                </Bubble>
                <Machine heat={0.5} tone="codecarbon" size={128} screen="CC" />
              </div>
              <div className={styles.duelist} data-right>
                <Bubble tail="bottom-right" className={styles.duelBubble}>
                  Moi, je lis RAPL entre deux jetons du script.
                </Bubble>
                <Machine heat={0.5} tone="joule" size={128} screen="JP" />
              </div>
            </div>
            <div className={styles.verdict}>
              <p className={styles.big}>
                <span className={styles.bigLead}>
                  <InstrumentMark tool="codecarbon" size={18} /> CodeCarbon ={' '}
                </span>
                <AnimatedNumber value={med} log={false} from={1} format={(v) => formatNumber(v, { decimals: 2 })} className="u-num-xl" />
                <span className={styles.bigUnit}>
                  {' '}× <InstrumentMark tool="jouleProfiler" size={18} /> Joule
                </span>
              </p>
              <p className={styles.small}>Rapport médian sur {runs.length} runs.</p>
            </div>
            <Strip runs={runs} median={med} />
            {Number.isFinite(medShort) && Number.isFinite(medLong) && (
              <div className={styles.stripNotes}>
                <HandNote tilt={-2} className={styles.stripNote}>
                  calculs de moins de 100 ms : ×{formatNumber(medShort, { decimals: 2 })}
                </HandNote>
                <HandNote tilt={2} tone="red" className={styles.stripNote}>
                  plus d’une seconde : ×{formatNumber(medLong, { decimals: 2 })}
                </HandNote>
              </div>
            )}
            <div className={styles.text}>
              <p>
                <strong>CodeCarbon</strong> relève la puissance toutes les {pc.codecarbon.measurePowerSecs} s et ajoute une RAM
                modélisée d'après sa taille, pas mesurée. <strong>Joule Profiler</strong> lit les compteurs RAPL ({rapl}) entre deux
                jetons imprimés par le script : il ne compte que la boucle de calcul.
              </p>
              <p>
                Un calcul de quelques millisecondes tient dans bien moins d'une seconde : l'échantillonnage pèse plus lourd, d'où
                l'écart plus grand pour les petits runs. On boucle donc chaque calcul ({loopRange(runs)} exécutions par mesure), puis
                on divise. Les deux mesures sont nettes : le repos, mesuré à part, est soustrait.
              </p>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

function loopRange(runs: Run[]): string {
  const l = runs.map((r) => r.loopCount);
  const a = Math.min(...l);
  const b = Math.max(...l);
  return a === b ? `${a}` : `de ${a.toLocaleString('fr-FR')} à ${b.toLocaleString('fr-FR')}`;
}

function Scatter({ runs }: { runs: Run[] }) {
  const { results, unit, config, hover, setHover } = useArena();
  const [wrap, { width }] = useSize<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const inView = useInView(svgRef, { once: true, amount: 0.35 });
  const reduced = useReducedMotionPref();
  const [zoom, setZoom] = useState<{ x: [number, number]; y: [number, number] } | null>(null);
  const [brush, setBrush] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  const W = Math.max(width, 260);
  const H = Math.min(W * 0.92, 560);
  const narrow = W < 520;
  const m = { l: 70, r: 16, t: 40, b: 48 };
  const pts = runs.map((r) => ({ r, x: valueOf(results, r, 'jouleProfiler', unit)!, y: valueOf(results, r, 'codecarbon', unit)! }));
  const all = pts.flatMap((p) => [p.x, p.y]);
  const full = decadeDomain(Math.min(...all), Math.max(...all), unit);
  const xd = zoom?.x ?? full;
  const yd = zoom?.y ?? full;
  const x = scaleLog().domain(xd).range([m.l, W - m.r]);
  const y = scaleLog().domain(yd).range([H - m.b, m.t]);
  const ticks = decadeTicks(full, unit).filter((t, i) => t >= xd[0] * 0.999 && t <= xd[1] * 1.001 && (!narrow || i % 2 === 0));
  const yticks = decadeTicks(full, unit).filter((t, i) => t >= yd[0] * 0.999 && t <= yd[1] * 1.001 && (!narrow || i % 2 === 0));
  const show = inView || reduced;
  const band = (f: number) => {
    const a = full[0] / 10;
    const b = full[1] * 10;
    return `M${x(a)},${y(a * f)} L${x(b)},${y(b * f)} L${x(b)},${y(b / f)} L${x(a)},${y(a / f)} Z`;
  };
  const hovered = pts.find((p) => p.r.id === hover);
  const bs = narrow ? 18 : 22;

  const local = (e: React.PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  };
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const { px, py } = local(e);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setBrush({ x0: px, y0: py, x1: px, y1: py });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!brush) return;
    const { px, py } = local(e);
    setBrush({ ...brush, x1: px, y1: py });
  };
  const onUp = () => {
    if (brush && Math.abs(brush.x1 - brush.x0) > 12 && Math.abs(brush.y1 - brush.y0) > 12) {
      const xs = [x.invert(Math.min(brush.x0, brush.x1)), x.invert(Math.max(brush.x0, brush.x1))] as [number, number];
      const ys = [y.invert(Math.max(brush.y0, brush.y1)), y.invert(Math.min(brush.y0, brush.y1))] as [number, number];
      setZoom({ x: xs, y: ys });
    }
    setBrush(null);
  };

  return (
    <div ref={wrap} className={styles.scatterWrap}>
      <svg
        ref={svgRef}
        width={W}
        height={H}
        className={styles.svg}
        role="img"
        aria-label={`Nuage log-log : énergie Joule Profiler en abscisse, CodeCarbon en ordonnée, ${pts.length} runs validés. Au-dessus de la diagonale, CodeCarbon compte plus que RAPL.`}
        onDoubleClick={() => setZoom(null)}
      >
        <defs>
          <clipPath id="inst-clip">
            <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} />
          </clipPath>
        </defs>
        <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} rx={14} className={styles.plot} />
        {ticks.map((t) => (
          <g key={`x${t}`}>
            <line x1={x(t)} x2={x(t)} y1={m.t} y2={H - m.b} className={styles.grid} />
            <text x={x(t)} y={H - m.b + 22} textAnchor="middle" className={styles.tick}>
              {formatTick(unit, t)}
            </text>
          </g>
        ))}
        {yticks.map((t) => (
          <g key={`y${t}`}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} className={styles.grid} />
            <text x={m.l - 10} y={y(t)} dy="0.32em" textAnchor="end" className={styles.tick}>
              {formatTick(unit, t)}
            </text>
          </g>
        ))}
        <text x={W - m.r} y={H - 4} textAnchor="end" className={styles.axisLabel}>
          Joule Profiler (marque creuse) →
        </text>
        <text x={m.l} y={m.t - 14} textAnchor="start" className={styles.axisLabel}>
          ↑ CodeCarbon (marque pleine)
        </text>
        <g clipPath="url(#inst-clip)">
          <path d={band(1.25)} className={styles.band} data-k="25" />
          <path d={band(1.1)} className={styles.band} data-k="10" />
          <motion.line
            x1={x(full[0] / 10)}
            y1={y(full[0] / 10)}
            x2={x(full[1] * 10)}
            y2={y(full[1] * 10)}
            className={styles.diag}
            initial={{ pathLength: reduced ? 1 : 0 }}
            animate={{ pathLength: show ? 1 : 0 }}
            transition={{ duration: d.draw, ease: easeOut, delay: 0.1 }}
          />
          <rect
            x={m.l}
            y={m.t}
            width={W - m.l - m.r}
            height={H - m.t - m.b}
            fill="transparent"
            style={{ cursor: 'crosshair' }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
          />
          {pts.map((p, i) => {
            const cur = config && p.r.params.n === config.n && p.r.params.nt === config.nt;
            const on = hover === p.r.id;
            return (
              <motion.g
                key={p.r.id}
                className={styles.pt}
                data-dim={(hover && !on) || undefined}
                initial={false}
                animate={{ x: x(p.x), y: show ? y(p.y) : y(p.x) }}
                transition={show && !zoom ? { ...springSoft, delay: reduced ? 0 : 0.5 + Math.min(i, 30) * 0.03 } : { duration: d.data, ease: easeOut }}
                onPointerEnter={() => setHover(p.r.id)}
                onPointerLeave={() => setHover(null)}
              >
                {cur && <circle r={bs * 0.85} className={styles.cur} />}
                <g transform={`translate(${-(on ? bs * 1.3 : bs) / 2} ${-(on ? bs * 1.3 : bs) / 2})`}>
                  <MethodBadge algo={p.r.algo} size={on ? bs * 1.3 : bs} still seed={`pt-${p.r.id}`} />
                </g>
              </motion.g>
            );
          })}
        </g>
        {brush && (
          <rect
            x={Math.min(brush.x0, brush.x1)}
            y={Math.min(brush.y0, brush.y1)}
            width={Math.abs(brush.x1 - brush.x0)}
            height={Math.abs(brush.y1 - brush.y0)}
            className={styles.brush}
          />
        )}
      </svg>
      {!zoom && (
        <HandNote className={styles.annot} tone="red" tilt={-3} arrow="down-right" decorative>
          {narrow ? 'au-dessus : CodeCarbon compte plus' : 'au-dessus de la diagonale : CodeCarbon compte plus que RAPL'}
        </HandNote>
      )}
      {zoom && (
        <button type="button" className={`u-link ${styles.reset}`} onClick={() => setZoom(null)}>
          Revenir à la vue entière
        </button>
      )}
      <ChartTooltip x={hovered ? x(hovered.x) : 0} y={hovered ? y(hovered.y) - 10 : 0} visible={!!hovered && !brush}>
        {hovered && (
          <span className={styles.tip}>
            <strong>{shortLabel(results, hovered.r)}</strong>
            {hovered.r.params.n != null && <span>{formatConfig(hovered.r.params.n, hovered.r.params.nt)}</span>}
            <span>
              CodeCarbon {formatValue(unit, hovered.y)}, Joule {formatValue(unit, hovered.x)}
            </span>
            <span>
              rapport ×{formatNumber(instrumentRatio(hovered.r)!, { decimals: 2 })}, {formatDuration(hovered.r.durationS.median)},{' '}
              {formatPower(hovered.r.energy.codecarbon?.meanPowerW ?? 0)}
            </span>
          </span>
        )}
      </ChartTooltip>
    </div>
  );
}

function Strip({ runs, median: med }: { runs: Run[]; median: number }) {
  const { hover, setHover } = useArena();
  const [wrap, { width }] = useSize<HTMLDivElement>();
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduced = useReducedMotionPref();
  const W = Math.max(width, 200);
  const H = 104;
  const rs = runs.map((r) => instrumentRatio(r)!);
  const lo = Math.min(1, ...rs);
  const hi = Math.max(...rs);
  const pad = (hi - lo) * 0.08 || 0.05;
  const x = scaleLinear().domain([lo - pad, hi + pad]).range([12, W - 12]);
  const ticks = x.ticks(4);
  const show = inView || reduced;
  return (
    <div ref={wrap} className={styles.strip}>
      <svg ref={ref} width={W} height={H} role="img" aria-label={`Distribution du rapport CodeCarbon / Joule Profiler, médiane ${formatNumber(med, { decimals: 2 })}`}>
        <line x1={8} x2={W - 8} y1={H - 30} y2={H - 30} stroke="#241A33" strokeWidth={3} strokeLinecap="round" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={H - 36} y2={H - 24} stroke="#241A33" strokeWidth={2.5} strokeLinecap="round" />
            <text x={x(t)} y={H - 4} textAnchor="middle" className={styles.tick}>
              ×{formatNumber(t, { decimals: 2 })}
            </text>
          </g>
        ))}
        <motion.line
          x1={x(med)}
          x2={x(med)}
          y1={4}
          y2={H - 30}
          className={styles.median}
          initial={{ pathLength: reduced ? 1 : 0 }}
          animate={{ pathLength: show ? 1 : 0 }}
          transition={{ duration: d.draw, ease: easeOut, delay: reduced ? 0 : 0.9 }}
        />
        {runs.map((r, i) => {
          const j = hash01(r.id);
          const on = hover === r.id;
          const s = on ? 20 : 15;
          return (
            <motion.g
              key={r.id}
              initial={false}
              animate={{ x: x(instrumentRatio(r)!) - s / 2, y: show ? 6 + j * (H - 60) : -20, opacity: show ? (hover && !on ? 0.35 : 1) : 0 }}
              transition={{ duration: d.ui, ease: easeOut, delay: reduced || !show ? 0 : Math.min(i, 40) * 0.015 }}
              onPointerEnter={() => setHover(r.id)}
              onPointerLeave={() => setHover(null)}
            >
              <MethodBadge algo={r.algo} size={s} still seed={`st-${r.id}`} />
            </motion.g>
          );
        })}
      </svg>
    </div>
  );
}
