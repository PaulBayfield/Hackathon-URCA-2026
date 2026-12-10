/**
 * Les trois méthodes en personnages (DESIGN §4.1, §4.4).
 *  - DF : tuile-grille bleue, les lignes s'allument l'une après l'autre (calcul)
 *  - EF : triangle maillé vert, les arêtes pulsent par groupes (re-maillage)
 *  - PINN : blob-neurone violet à toque, les nœuds pulsent en vague (il apprend)
 *
 *   <MethodBadge algo="algo1" size={58} />                    badge mini (graphiques, légendes)
 *   <MethodBadge algo="algo2" size={20} still />              point de nuage (sans boucle)
 *   <MethodBadge algo="algo3" layoutId="run-head" />          élément partagé entre routes
 *   <MethodCharacter algo="algo1" mood="smug" pose="idle" height={280} />
 *   <MethodCharacter algo="algo3" pose="think" />             « je calcule… »
 *   <MethodCharacter algo="algo2" pose="sit" mood="flat" />   pas de données / course annulée
 *   <MethodCharacter algo="algo1" pose="run" />               course de l'Arène
 */
import type { CSSProperties } from 'react';
import { motion } from 'motion/react';
import type { AlgoId } from '../../data/types';
import { springSoft } from '../../lib/motion';
import styles from './Method.module.css';

const INK = '#241A33';
const PAPER = '#FFF9F2';
const SUN = '#FFD23F';
const COLORS: Record<AlgoId, string> = { algo1: '#2D5BFF', algo2: '#12A36A', algo3: '#C042E8' };

export type Mood = 'smile' | 'smug' | 'o' | 'flat' | 'wavy';
export type Pose = 'idle' | 'run' | 'sit' | 'think';

/** Phase de clignement propre à chaque instance (délai négatif seedé, §4.1). */
function phase(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return `${-((Math.abs(h) % 460) / 100).toFixed(2)}s`;
}

/* ---- Badge mini ---------------------------------------------------------- */

export interface MethodBadgeProps {
  algo: AlgoId;
  size?: number;
  mood?: Mood;
  /** Pas de boucle d'ambiance (nuages de points, petits multiples). */
  still?: boolean;
  /** Élément partagé entre routes (motion layoutId). */
  layoutId?: string;
  /** Seed de phase (sinon l'algo) quand plusieurs badges identiques se côtoient. */
  seed?: string;
  className?: string;
  style?: CSSProperties;
  /** Label accessible ; sinon décoratif. */
  title?: string;
}

export function MethodBadge({ algo, size = 58, mood, still = false, layoutId, seed, className, style, title }: MethodBadgeProps) {
  const ph = phase(seed ?? algo + size);
  const eye = (cx: number, cy: number) => (
    <circle className={still ? undefined : 'u-blink'} style={{ animationDelay: ph }} cx={cx} cy={cy} r="3.5" fill="#fff" />
  );
  const m = mood ?? (algo === 'algo3' ? 'o' : algo === 'algo1' ? 'smile' : undefined);
  const mouthAt = (cx: number, cy: number) =>
    m === 'o' ? (
      <ellipse cx={cx} cy={cy} rx="3" ry="3.5" fill="#fff" />
    ) : m === 'flat' ? (
      <path d={`M${cx - 5} ${cy}h10`} stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    ) : m === 'wavy' ? (
      <path d={`M${cx - 7} ${cy}q2.5-3 5 0t5 0 4 0`} stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    ) : m ? (
      <path d={`M${cx - 6} ${cy - 2}q6 5 12 0`} stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
    ) : null;
  const svg = (
    <svg
      viewBox="0 0 58 58"
      width={size}
      height={size}
      className={[styles.badge, className].filter(Boolean).join(' ')}
      data-still={still || undefined}
      style={{ ...style, animationDelay: ph }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {algo === 'algo1' && (
        <>
          <rect x="6" y="6" width="46" height="46" rx="10" fill={COLORS.algo1} stroke={INK} strokeWidth="3" />
          <path d="M21 9v40M37 9v40M9 21h40M9 37h40" stroke="#fff" strokeWidth="1.5" opacity=".35" />
          {!still && <rect className={styles.sweep} x="9" y="9" width="5" height="40" rx="2.5" fill="#fff" />}
          {eye(22, 27)}
          {eye(36, 27)}
          {mouthAt(29, 39)}
        </>
      )}
      {algo === 'algo2' && (
        <>
          <path d="M29 4L54 52H4z" fill={COLORS.algo2} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path className={still ? undefined : styles.mesh} d="M29 4L19 52M29 4l10 48M13 35h32" stroke="#fff" strokeWidth="1.5" opacity=".35" fill="none" />
          {eye(23, 36)}
          {eye(35, 36)}
          {mood && mouthAt(29, 46)}
        </>
      )}
      {algo === 'algo3' && (
        <>
          <circle cx="29" cy="30" r="24" fill={COLORS.algo3} stroke={INK} strokeWidth="3" />
          <circle className={still ? undefined : styles.node} cx="12" cy="20" r="3" fill={SUN} stroke={INK} strokeWidth="1.5" />
          <circle className={still ? undefined : styles.node} style={{ animationDelay: '0.6s' }} cx="46" cy="20" r="3" fill={SUN} stroke={INK} strokeWidth="1.5" />
          {eye(22, 28)}
          {eye(36, 28)}
          {mouthAt(29, 40)}
        </>
      )}
    </svg>
  );
  if (!layoutId) return svg;
  return (
    <motion.span layoutId={layoutId} transition={springSoft} style={{ display: 'inline-flex' }}>
      {svg}
    </motion.span>
  );
}

/* ---- Personnage --------------------------------------------------------- */

export interface MethodCharacterProps {
  algo: AlgoId;
  mood?: Mood;
  pose?: Pose;
  /** Hauteur en px (largeur proportionnelle). */
  height?: number;
  /** Animation propre de la méthode (grille, maillage, nœuds). Défaut : true. */
  working?: boolean;
  seed?: string;
  className?: string;
  style?: CSSProperties;
  title?: string;
}

const VIEW: Record<AlgoId, [number, number]> = { algo1: [230, 244], algo2: [200, 222], algo3: [200, 200] };

function Face({ cx, cy, mood, think, ph }: { cx: number; cy: number; mood: Mood; think: boolean; ph: string }) {
  const dy = think ? -4 : 0;
  const dx = think ? 3 : 2;
  return (
    <>
      <g className="u-blink" style={{ animationDelay: ph }}>
        <circle cx={cx - 16} cy={cy} r="7" fill={INK} />
        <circle cx={cx - 16 + dx} cy={cy - 3 + dy} r="2.2" fill="#fff" />
      </g>
      <g className="u-blink" style={{ animationDelay: ph }}>
        <circle cx={cx + 16} cy={cy} r="7" fill={INK} />
        <circle cx={cx + 16 + dx} cy={cy - 3 + dy} r="2.2" fill="#fff" />
      </g>
      {mood === 'smug' ? (
        <path d={`M${cx - 10} ${cy + 20}q10 8 20 -2`} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      ) : mood === 'o' ? (
        <ellipse cx={cx} cy={cy + 20} rx="6" ry="7" fill={INK} />
      ) : mood === 'flat' ? (
        <path d={`M${cx - 9} ${cy + 20}h18`} stroke={INK} strokeWidth="4" strokeLinecap="round" />
      ) : mood === 'wavy' ? (
        <path d={`M${cx - 13} ${cy + 21}q3.5-6 7 0t7 0 6 0`} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      ) : (
        <path d={`M${cx - 11} ${cy + 17}q11 10 22 0`} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      )}
    </>
  );
}

function Feet({ y, xs, w, run }: { y: number; xs: [number, number]; w: number; run: boolean }) {
  return (
    <>
      <rect className={run ? styles.footA : undefined} x={xs[0]} y={y} width={w} height="10" rx="5" fill={INK} />
      <rect className={run ? styles.footB : undefined} x={xs[1]} y={y} width={w} height="10" rx="5" fill={INK} />
    </>
  );
}

export function MethodCharacter({
  algo,
  mood,
  pose = 'idle',
  height = 240,
  working = true,
  seed,
  className,
  style,
  title,
}: MethodCharacterProps) {
  const [vw, vh] = VIEW[algo];
  const ph = phase(seed ?? algo + pose);
  const think = pose === 'think';
  const run = pose === 'run';
  const sit = pose === 'sit';
  const m: Mood = mood ?? (think ? 'o' : algo === 'algo1' ? 'smug' : algo === 'algo3' ? 'o' : 'smile');
  const width = (height * vw) / vh;

  return (
    <svg
      viewBox={`0 0 ${vw} ${vh}`}
      width={width}
      height={height}
      className={[styles.char, className].filter(Boolean).join(' ')}
      data-pose={pose}
      data-working={working || undefined}
      style={{ ...style, animationDelay: ph }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <g className={styles.body}>
        {algo === 'algo1' && (
          <>
            {!sit && <Feet y={230} xs={[30, 156]} w={34} run={run} />}
            <rect x="22" y={sit ? 72 : 60} width="176" height={sit ? 168 : 172} rx="30" fill={COLORS.algo1} stroke={INK} strokeWidth="4" />
            {Array.from({ length: 5 }, (_, i) => (
              <g key={i}>
                <path className={styles.scan} style={{ animationDelay: `${i * 0.18}s` }} d={`M${40 + i * 35} ${sit ? 82 : 70}v150`} stroke="#fff" strokeWidth="3" />
                <path className={styles.scan} style={{ animationDelay: `${0.9 + i * 0.18}s` }} d={`M30 ${(sit ? 92 : 80) + i * 35}h160`} stroke="#fff" strokeWidth="3" />
              </g>
            ))}
            <rect x="58" y={sit ? 108 : 96} width="104" height="74" rx="22" fill={PAPER} stroke={INK} strokeWidth="4" />
            <Face cx={110} cy={sit ? 138 : 126} mood={m} think={think} ph={ph} />
            {!sit && (
              <>
                <path className={styles.arm} d="M196 120q24-14 18-44" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
                <circle cx="214" cy="72" r="8" fill={SUN} stroke={INK} strokeWidth="3" />
              </>
            )}
            <path d="M24 130q-18 18-6 40" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          </>
        )}
        {algo === 'algo2' && (
          <>
            {!sit && <Feet y={208} xs={[44, 126]} w={30} run={run} />}
            <path d="M100 18L188 206H12z" fill={COLORS.algo2} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
            <g fill="none" stroke="#fff" strokeWidth="2.5">
              <path className={styles.mesh} d="M100 18L78 112L56 206M100 18l22 94 22 94" />
              <path className={styles.mesh} style={{ animationDelay: '0.5s' }} d="M34 159h132M78 112h44" />
              <path className={styles.mesh} style={{ animationDelay: '1s' }} d="M78 112l-22 94M122 112l22 94M56 206l44-94 44 94" />
            </g>
            <ellipse cx="100" cy="150" rx="46" ry="34" fill={PAPER} stroke={INK} strokeWidth="4" />
            <Face cx={100} cy={144} mood={m} think={think} ph={ph} />
          </>
        )}
        {algo === 'algo3' && (
          <>
            {!sit && <Feet y={186} xs={[58, 116]} w={28} run={run} />}
            <path d="M100 30c40 0 74 22 76 70s-24 88-76 88-80-36-76-88 36-70 76-70z" fill={COLORS.algo3} stroke={INK} strokeWidth="4" />
            <g stroke="#fff" strokeWidth="2.5" opacity=".6">
              <path d="M50 70l40 30M50 70l40-20M150 66l-40 34M150 66l-40-16M90 50l20 0M90 100l20 0M50 150l40-50M150 150l-40-50" />
            </g>
            <g fill={SUN} stroke={INK} strokeWidth="3">
              {[
                [50, 70, 7],
                [90, 50, 6],
                [110, 50, 6],
                [150, 66, 7],
                [150, 150, 7],
                [50, 150, 7],
              ].map(([cx, cy, r], i) => (
                <circle key={i} className={styles.node} style={{ animationDelay: `${i * 0.25}s` }} cx={cx} cy={cy} r={r} />
              ))}
            </g>
            <circle cx="100" cy="122" r="36" fill={PAPER} stroke={INK} strokeWidth="4" />
            <Face cx={100} cy={116} mood={m} think={think} ph={ph} />
            <g className={styles.cap} transform="translate(150 20) rotate(14)">
              <path d="M-30 0h60l-30-14z" fill={INK} />
              <path d="M22 -2v18" stroke={INK} strokeWidth="3" />
              <circle cx="22" cy="18" r="4" fill={SUN} stroke={INK} strokeWidth="2" />
            </g>
          </>
        )}
      </g>
    </svg>
  );
}

/** Ombre au sol (pilule d'encre à 12 %) à poser sous un personnage. */
export function GroundShadow({ width = '100%' }: { width?: number | string }) {
  return <div className={styles.ground} style={{ width }} aria-hidden />;
}
