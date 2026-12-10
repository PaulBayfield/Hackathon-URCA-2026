/**
 * Visionneuse (DESIGN §7.3 « Visionneuse ») : le vrai champ u(x, y, t) dessiné
 * en cellules sur la grille du run (CellField), bord u = 0,5 à l'encre ; carte
 * d'erreur à T (rampe froide) ; profil y = 0,5. Volet A | B en comparaison.
 * Les valeurs vivantes sont en puces SOUS le patch, jamais dans les coins.
 * Scrubber-kymographe, lecture en boucle, autolecture après 8 s d'inactivité.
 */
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { animate, motion } from 'motion/react';
import {
  formatInt,
  formatNumber,
  formatPercent,
  formatSci,
  radiusAbove,
  referenceField,
  type AsyncState,
  type FieldsFile,
  type ResultsFile,
  type Run,
} from '../../data';
import {
  CellCrowd,
  CellField,
  CellPatch,
  EmptyState,
  FieldLegend,
  HandNote,
  InlineError,
  Key,
  MethodCharacter,
  Stamp,
  StickerTabs,
  fieldMax,
} from '../../components';
import { ALGO_META, runShortLabel } from '../../lib/algos';
import { easeIO, easeOut } from '../../lib/motion';
import { useReducedMotionPref } from '../../lib/motionPreference';
import { subscribeTicker } from '../../lib/ticker';
import { fieldSampler } from '../../lib/fkppMini';
import { errorMapAtT, isApprox, midProfile, resolveField, sampleAt, timeBounds, type ResolvedField } from './field';
import { useVisible } from './hooks';
import { Scrubber } from './Scrubber';
import type { ViewTab } from './state';
import styles from './Viewer.module.css';

interface Props {
  results: ResultsFile;
  fields: AsyncState<FieldsFile>;
  a: Run;
  b: Run | null;
  view: ViewTab;
  onView: (v: ViewTab) => void;
  /** Change à chaque appui de touche : rejoue l'ondulation des cellules. */
  ripple: unknown;
  /** « Erreur à T » sans carte : bascule A sur une grille dont la carte existe. */
  onTryGrid?: (n: number) => void;
}

const LOOP_S = 6;
const IDLE_MS = 8000;
const HOLD_S = 2;
const CROWD_ACROSS = 28;
const ZERO = () => 0;
const tFmt = (t: number) => formatNumber(t, { decimals: 1 });

/** Cellules par côté affichées pour un run : sa grille, ou les points de contrôle (PINN). */
export function gridN(results: ResultsFile, r: Run): number {
  return Math.min(128, r.params.n ?? results.problem.reference.controlPoints - 1);
}

export function Viewer(props: Props) {
  const { fields } = props;
  if (fields.status === 'missing')
    return (
      <div className={styles.viewer}>
        <EmptyState algo={props.a.algo}>Les champs u(x, y, t) ne sont pas encore exportés. La fiche et les mesures restent là.</EmptyState>
      </div>
    );
  if (fields.status === 'error')
    return (
      <div className={styles.viewer}>
        <InlineError error={fields.error} />
      </div>
    );
  return <ViewerReady {...props} fieldsFile={fields.status === 'ready' ? fields.data : null} />;
}

function ViewerReady({ results, fieldsFile, a, b, view, onView, ripple, onTryGrid }: Props & { fieldsFile: FieldsFile | null }) {
  const reduced = useReducedMotionPref();
  const T = results.problem.T;
  const root = useRef<HTMLDivElement>(null);
  const visible = useVisible(root, 0.3);

  const ra = useMemo(() => (fieldsFile ? resolveField(results, fieldsFile, a) : null), [results, fieldsFile, a]);
  const rb = useMemo(() => (fieldsFile && b ? resolveField(results, fieldsFile, b) : null), [results, fieldsFile, b]);
  const ref = useMemo(() => (fieldsFile ? referenceField(fieldsFile) ?? null : null), [fieldsFile]);

  const narrow = useNarrow(600);
  const bounds = useMemo<[number, number]>(() => {
    const bs = [ra, rb].filter(Boolean).map((r) => timeBounds(r!.series));
    if (!bs.length) return [0, T];
    const lo = Math.min(...bs.map((x) => x[0]));
    const hi = Math.max(...bs.map((x) => x[1]));
    // Sur téléphone, la première image n'est jamais une tache presque vide : on démarre à t = 1.
    return [narrow ? Math.min(hi, Math.max(lo, 1)) : lo, hi];
  }, [ra, rb, T, narrow]);
  const animatable = bounds[1] - bounds[0] > 1e-6;

  /* ---- temps, lecture ---------------------------------------------------- */
  const [t, setT] = useState(T);
  const [playing, setPlaying] = useState<null | 'once' | 'loop' | 'auto'>(null);
  const tRef = useRef(t);
  tRef.current = t;
  const lastInput = useRef(performance.now());

  // Nouvelle série : la tumeur repousse une fois de t0 à T, en même temps que l'ondulation.
  const seriesKey = `${ra?.series.id}|${rb?.series.id}`;
  const grown = useRef(false);
  useEffect(() => {
    if (!ra) return;
    // Après la première pousse, un appui de touche garde l'instant courant :
    // l'ondulation des cellules puis le tracé du bord font le spectacle.
    if (grown.current) {
      setT((cur) => Math.min(Math.max(cur, bounds[0]), bounds[1]));
      return;
    }
    grown.current = true;
    if (reduced || !animatable) {
      setT(bounds[1]);
      setPlaying(null);
      return;
    }
    setT(bounds[0]);
    setPlaying('once');
    lastInput.current = performance.now();
  }, [seriesKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const hold = useRef(0);
  useEffect(() => {
    if (!playing || !visible || reduced) return;
    const speed = (bounds[1] - bounds[0]) / LOOP_S;
    // Mises à jour de t en transition : la lecture continue ne doit jamais
    // affamer les navigations du routeur (touches, onglets, changement de page).
    return subscribeTicker((dt) => {
      // pause d'environ 2 s à T, puis la tumeur repousse depuis t0
      if (hold.current > 0) {
        hold.current -= dt;
        if (hold.current > 0) return;
        tRef.current = bounds[0];
        startTransition(() => setT(bounds[0]));
        return;
      }
      let next = tRef.current + dt * speed;
      if (next >= bounds[1]) {
        tRef.current = bounds[1];
        setT(bounds[1]);
        hold.current = HOLD_S;
        // la première pousse enchaîne sur la boucle d'ambiance
        if (playing === 'once') setPlaying('auto');
        return;
      }
      tRef.current = next;
      startTransition(() => setT(next));
    });
  }, [playing, visible, reduced, bounds]);

  // Ambiance : la lecture boucle jusqu'à ce qu'on fasse glisser le temps ;
  // 8 s après le dernier geste sur le scrubber, elle reprend.
  useEffect(() => {
    if (reduced) return;
    const id = window.setInterval(() => {
      if (performance.now() - lastInput.current > IDLE_MS) setPlaying((p) => p ?? 'auto');
    }, 1000);
    return () => window.clearInterval(id);
  }, [reduced]);
  const autoAllowed = view === 'solution' && animatable && visible;
  useEffect(() => {
    if (!autoAllowed && playing === 'auto') setPlaying(null);
  }, [autoAllowed, playing]);

  // « Erreur à T » : le temps glisse jusqu'à T.
  useEffect(() => {
    if (view !== 'erreur') return;
    setPlaying(null);
    if (reduced) {
      setT(bounds[1]);
      return;
    }
    const c = animate(tRef.current, bounds[1], { duration: 0.4, ease: easeIO, onUpdate: setT });
    return () => c.stop();
  }, [view, bounds, reduced]);

  const scrubStart = useCallback(() => {
    setPlaying(null);
    hold.current = 0;
    lastInput.current = performance.now();
    if (view === 'erreur') onView('solution');
  }, [view, onView]);

  /* ---- données ------------------------------------------------------------ */
  const sa = useMemo(() => (ra ? sampleAt(ra.series, t) : null), [ra, t]);
  const sb = useMemo(() => (rb ? sampleAt(rb.series, t) : null), [rb, t]);
  // Le champ est rejoué en foule de cellules (DESIGN §4.2) : ~28 cellules par ligne,
  // visages, sourcils froncés au-dessus de 0,55, bord u = 0,5 tracé à l'encre.
  const sampA = useMemo(() => (sa && ra ? fieldSampler(sa.data, ra.series.size) : ZERO), [sa, ra]);
  const sampB = useMemo(() => (sb && rb ? fieldSampler(sb.data, rb.series.size) : ZERO), [sb, rb]);
  const ea = useMemo(() => (ra && ref ? errorMapAtT(ra.series, ref) : null), [ra, ref]);
  const eb = useMemo(() => (rb && ref ? errorMapAtT(rb.series, ref) : null), [rb, ref]);
  const errMax = Math.max(ea && !isApprox(ra?.provenance) ? ea.max : 0, eb && !isApprox(rb?.provenance) ? eb.max : 0);

  /* ---- volet A | B -------------------------------------------------------- */
  const [split, setSplit] = useState(0.5);
  const stage = useRef<HTMLDivElement>(null);
  const dragSplit = useRef(false);
  useEffect(() => setSplit(0.5), [b?.id]);
  const splitFrom = (clientX: number) => {
    const r = stage.current?.getBoundingClientRect();
    if (!r) return;
    setSplit(Math.min(Math.max((clientX - r.left) / r.width, 0), 1));
  };

  // Grille dont la carte d'erreur est exportée pour cette méthode (la plus fine).
  const tryN = useMemo(() => {
    if (!fieldsFile || a.params.n == null) return null;
    const ns = results.runs
      .filter((r) => r.algo === a.algo && r.params.n != null && r.params.n !== a.params.n)
      .filter((r) => {
        const f = resolveField(results, fieldsFile, r);
        return !!f && !isApprox(f.provenance);
      })
      .map((r) => r.params.n!);
    return ns.length ? Math.max(...ns) : null;
  }, [results, fieldsFile, a]);

  const loading = !fieldsFile;
  const compare = !!b;
  const nA = gridN(results, a);
  const nB = b ? gridN(results, b) : nA;

  const pane = (side: 'a' | 'b') => {
    const run = side === 'a' ? a : b!;
    const rf = side === 'a' ? ra : rb;
    const em = side === 'a' ? ea : eb;
    const n = side === 'a' ? nA : nB;
    if (view === 'erreur') {
      const isRef = !!run.validation.isReference;
      const fallback = !rf || isApprox(rf.provenance);
      if (isRef || fallback || !em)
        return (
          <div className={styles.paneNote}>
            {rf && (
              <div className={styles.paneDim} aria-hidden>
                <CellCrowd sample={side === 'a' ? sampA : sampB} across={narrow ? 20 : CROWD_ACROSS} iso={0.5} still />
              </div>
            )}
            {isRef ? (
              <>
                <Stamp state="ref" noTip>c’est la référence</Stamp>
                <p>Erreur nulle par construction : u_ref, c’est lui.</p>
              </>
            ) : (
              <>
                <Stamp run={run} size="sm" />
                <HandNote tone="red" size="sm" className={styles.paneHand}>
                  {run.params.n != null ? `carte pas exportée pour n = ${run.params.n}` : 'carte pas exportée pour ce run'}
                  {tryN != null ? ` : essaie ${tryN}` : ''}
                </HandNote>
                {tryN != null && onTryGrid && (
                  <Key size="md" sub="avec carte" onClick={() => onTryGrid(tryN)} aria-label={`Ouvrir la grille ${tryN}, dont la carte d’erreur est exportée`}>
                    {tryN}
                  </Key>
                )}
                <p>L’erreur publiée reste celle du tampon.</p>
              </>
            )}
          </div>
        );
      return (
        <CellField
          data={em.data}
          size={em.size}
          n={Math.min(64, em.size - 1)}
          vmax={errMax > 0 ? errMax : 1}
          colormap="error"
          iso={null}
          breathe={false}
          eyes={false}
          ripple={`${ripple}-err`}
          ariaLabel={`Écart |u − u_ref| à t = T pour ${runShortLabel(results, run)}`}
        />
      );
    }
    return (
      <CellCrowd
        sample={side === 'a' ? sampA : sampB}
        across={narrow ? 20 : CROWD_ACROSS}
        iso={0.5}
        ripple={ripple}
        frameKey={t}
        ariaLabel={`Densité tumorale u à t = ${tFmt(t)} pour ${runShortLabel(results, run)}, grille ${n} × ${n}`}
      />
    );
  };

  const mA = sa && ra ? { max: fieldMax(sa.data), r: radiusAbove(sa.data, ra.series.size, 0.5) } : null;
  const mB = sb && rb ? { max: fieldMax(sb.data), r: radiusAbove(sb.data, rb.series.size, 0.5) } : null;

  const notes = [ra, rb]
    .map((r, k) => (r?.note ? { k: k ? 'B' : 'A', note: r.note } : null))
    .filter(Boolean) as { k: string; note: string }[];

  return (
    <div
      ref={root}
      className={styles.viewer}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).closest('[role="slider"],select,button,input')) return;
        if (e.key === ' ') {
          e.preventDefault();
          setPlaying((p) => (p ? null : 'loop'));
        }
      }}
    >
      <StickerTabs<ViewTab>
        size="sm"
        label="Vue"
        value={view}
        onChange={onView}
        className={styles.tabs}
        items={[
          { id: 'solution', label: 'Solution' },
          { id: 'erreur', label: 'Erreur à T' },
          { id: 'profil', label: 'Profil' },
        ]}
      />

      <CellPatch radius={28} shadow={3} className={styles.patch}>
        <div ref={stage} className={styles.stage} data-view={view}>
          {loading ? (
            <div className={styles.thinking}>
              <MethodCharacter algo={a.algo} pose="think" height={150} />
              <span className="u-hand">je calcule…</span>
            </div>
          ) : view === 'profil' ? (
            <ProfileChart results={results} a={a} b={b} ra={ra} rb={rb} refSeries={ref} t={t} />
          ) : (
            <>
              <div className={styles.pane}>{pane('a')}</div>
              {compare && (
                <div className={styles.pane} style={{ clipPath: `inset(0 0 0 ${split * 100}%)` }}>
                  {pane('b')}
                </div>
              )}
              {compare && (
                <>
                  <span className={styles.sideChip} data-side="a" style={{ opacity: split > 0.12 ? 1 : 0 }}>
                    A
                  </span>
                  <span className={styles.sideChip} data-side="b" style={{ opacity: split < 0.88 ? 1 : 0 }}>
                    B
                  </span>
                  <div
                    className={styles.handle}
                    style={{ left: `${split * 100}%` }}
                    role="slider"
                    tabIndex={0}
                    aria-label="Volet A | B"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(split * 100)}
                    aria-valuetext={`A sur ${Math.round(split * 100)} %`}
                    onPointerDown={(e) => {
                      dragSplit.current = true;
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => dragSplit.current && splitFrom(e.clientX)}
                    onPointerUp={() => (dragSplit.current = false)}
                    onPointerCancel={() => (dragSplit.current = false)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') setSplit((s) => Math.max(0, s - 0.05));
                      else if (e.key === 'ArrowRight') setSplit((s) => Math.min(1, s + 0.05));
                      else return;
                      e.preventDefault();
                    }}
                  >
                    <span className={styles.knob} aria-hidden>
                      <svg width="34" height="20" viewBox="0 0 34 20">
                        <path d="M10 4l-6 6 6 6M24 4l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </CellPatch>

      {/* Lecture vivante : puces sous le patch */}
      {view === 'solution' && (
        <div className={styles.chips} aria-live="off">
          <span className="u-chip">t = {tFmt(t)}</span>
          {mA && (
            <span className="u-chip">
              {compare ? 'A : ' : ''}max u = {formatNumber(mA.max, { decimals: 2 })}
            </span>
          )}
          {mA && (
            <span className="u-chip">
              {compare ? 'A : ' : ''}rayon ≈ {formatNumber(mA.r, { decimals: 2 })}
            </span>
          )}
          {compare && mB && <span className="u-chip">B : rayon ≈ {formatNumber(mB.r, { decimals: 2 })}</span>}
        </div>
      )}

      {view === 'erreur' ? (
        <div className={styles.under}>
          <FieldLegend
            min={0}
            max={errMax > 0 ? errMax : 1}
            colormap="error"
            label={compare ? 'Écart à la référence à t = T (même échelle pour A et B)' : 'Écart à la référence à t = T'}
            format={(v) => (v === 0 ? '0' : formatSci(v, 1))}
          />
          <p className={styles.caption}>
            L’erreur qui décide, c’est celle publiée sur les {formatInt(results.problem.reference.controlPoints)} ×{' '}
            {formatInt(results.problem.reference.controlPoints)} points de contrôle : A {formatPercent(a.validation.errorL2Rel)}
            {b ? `, B ${formatPercent(b.validation.errorL2Rel)}` : ''}, pour un seuil de {formatPercent(results.problem.validityThreshold, 2)}.
          </p>
        </div>
      ) : (
        <div className={styles.under}>
          {view === 'solution' && (
            <p className={styles.caption}>
              {compare && nA !== nB ? `Grille ${nA} × ${nA} à gauche, ${nB} × ${nB} à droite.` : `Grille ${nA} × ${nA}.`} Une cellule dessinée regroupe plusieurs mailles. Le trait noir, c’est le bord de la tumeur
              (u = 0,5) à t = {tFmt(t)}.
            </p>
          )}
          <Scrubber
            T={T}
            t={t}
            onT={setT}
            onScrubStart={scrubStart}
            series={ra?.series ?? null}
            seriesB={rb?.series ?? null}
            bounds={bounds}
            disabled={!animatable}
            playing={!!playing}
            auto={playing === 'auto'}
            onPlay={
              reduced
                ? undefined
                : () => {
                    lastInput.current = performance.now();
                    if (playing) setPlaying(null);
                    else {
                      if (t >= bounds[1] - 1e-6) setT(bounds[0]);
                      setPlaying('loop');
                    }
                  }
            }
          />
        </div>
      )}

      {(notes.length > 0 || (ra && ra.series.frames.length < 3 && view !== 'erreur')) && (
        <ul className={styles.notes}>
          {notes.map((n) => (
            <li key={n.k}>
              {compare && <b>{n.k} : </b>}
              {n.note}
            </li>
          ))}
          {ra && ra.series.frames.length < 3 && view !== 'erreur' && (
            <li>
              {ra.series.frames.length === 1
                ? `Seul l’instant t = ${tFmt(ra.series.frames[0].t)} est exporté pour ce run.`
                : `Instants exportés : t = ${ra.series.frames.map((f) => tFmt(f.t)).join(' et ')}. Entre les deux, on interpole.`}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function useNarrow(px: number) {
  const q = `(max-width: ${px}px)`;
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

/* ---- Profil y = 0,5 ------------------------------------------------------- */

function ProfileChart({
  results,
  a,
  b,
  ra,
  rb,
  refSeries,
  t,
}: {
  results: ResultsFile;
  a: Run;
  b: Run | null;
  ra: ResolvedField | null;
  rb: ResolvedField | null;
  refSeries: ReturnType<typeof referenceField> | null;
  t: number;
}) {
  const reduced = useReducedMotionPref();
  const W = 560;
  const H = 560;
  const m = { l: 58, r: 24, t: 40, b: 56 };
  const x = (v: number) => m.l + v * (W - m.l - m.r);
  const y = (v: number) => H - m.b - v * (H - m.t - m.b);
  const path = (prof: Float32Array) => {
    const s = prof.length;
    let d = '';
    for (let i = 0; i < s; i++) d += `${i ? 'L' : 'M'}${x(i / (s - 1)).toFixed(1)} ${y(Math.max(0, prof[i])).toFixed(1)}`;
    return d;
  };
  const refP = refSeries ? midProfile(refSeries, t) : null;
  const lines = [
    ra && !isApprox(ra.provenance) ? { k: 'A', run: a, p: midProfile(ra.series, t), dash: undefined } : null,
    b && rb && !isApprox(rb.provenance) ? { k: 'B', run: b, p: midProfile(rb.series, t), dash: '10 8' } : null,
  ].filter(Boolean) as { k: string; run: Run; p: Float32Array; dash?: string }[];
  const area = refP ? `${path(refP)}L${x(1)} ${y(0)}L${x(0)} ${y(0)}Z` : '';
  return (
    <svg className={styles.profile} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Coupe de la tumeur en y = 0,5 à t = ${tFmt(t)}, comparée à la référence`}>
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} className={styles.pGrid} />
          <text x={m.l - 10} y={y(v) + 5} textAnchor="end" className={styles.pTick}>
            {formatNumber(v, { decimals: 1 })}
          </text>
        </g>
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <text key={`x${v}`} x={x(v)} y={H - m.b + 26} textAnchor="middle" className={styles.pTick}>
          {formatNumber(v, { decimals: v % 0.5 ? 2 : 1 })}
        </text>
      ))}
      <text x={m.l} y={m.t - 16} className={styles.pTitle}>
        u le long de y = 0,5
      </text>
      <text x={W - m.r} y={H - 8} textAnchor="end" className={styles.pTick}>
        x
      </text>
      {refP && <path d={area} className={styles.pArea} />}
      {refP && <path d={path(refP)} className={styles.pRef} />}
      {lines.map((l) => (
        <motion.path
          key={l.k}
          d={path(l.p)}
          fill="none"
          stroke={ALGO_META[l.run.algo].color}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={l.dash}
          initial={reduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.6, ease: easeOut }}
        />
      ))}
      <line x1={m.l} x2={W - m.r} y1={y(0.5)} y2={y(0.5)} className={styles.pIso} />
      <foreignObject x={x(0.02)} y={y(0.5) - 84} width={112} height={80}>
        <HandNote tone="red" size="sm" decorative className={styles.pNote}>
          au-dessus de ce trait : la tumeur
        </HandNote>
      </foreignObject>
      <g transform={`translate(${W - m.r - 220} ${m.t + 4})`} className={styles.pLegend}>
        <line x1={0} x2={30} y1={0} y2={0} className={styles.pRef} />
        <text x={40} y={5}>
          référence (grille {results.problem.reference.n})
        </text>
        {lines.map((l, k) => (
          <g key={l.k} transform={`translate(0 ${26 * (k + 1)})`}>
            <line x1={0} x2={30} y1={0} y2={0} stroke={ALGO_META[l.run.algo].color} strokeWidth={4} strokeLinecap="round" strokeDasharray={l.dash ? '7 6' : undefined} />
            <text x={40} y={5}>
              {b ? `${l.k} : ` : ''}
              {runShortLabel(results, l.run)}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}

