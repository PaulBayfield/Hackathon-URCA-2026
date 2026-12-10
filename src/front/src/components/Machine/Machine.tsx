/**
 * La machine (DESIGN §4.3) : l'ordinateur qui mesure. Tout son état découle
 * de la chaleur h ∈ [0,1] : couleur du corps, bouche, joues, vitesse du
 * ventilateur, vapeur (h > 0,55), sueur (h > 0,8), thermomètre.
 *
 *   <Machine heat={heatFromJoules(J)} screen="t = 2,3 / 4" progress={0.57} size={230} />
 *   <Machine heat={h} shake={n} />          // secoue (450 ms) quand `shake` change
 *   <Machine heat={1} />                    // surchauffe (écran d'erreur)
 *   <Machine heat={0} off />                // éteinte : écran vide, yeux fermés (404 réseau)
 *   <Machine tone="codecarbon" … />         // personnage-instrument : corps plein --sun
 *   <Machine tone="joule" … />              // personnage-instrument : corps papier creux
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { machineColor } from '../../lib/heat';
import { useReducedMotionPref } from '../../lib/motionPreference';
import styles from './Machine.module.css';

const INK = '#241A33';

export interface MachineProps {
  heat: number;
  /** Texte de l'écran (Bricolage 800 : zéros sans barre, ≥ 14 px réels). */
  screen?: ReactNode;
  /** Barre de progression de l'écran (--heat), 0–1. */
  progress?: number;
  /** Largeur en px (hauteur = 1,05 × largeur). */
  size?: number;
  /** Change cette valeur pour déclencher une secousse. */
  shake?: unknown;
  off?: boolean;
  tone?: 'heat' | 'codecarbon' | 'joule';
  /** Oscillation douce (bob 3,2 s). */
  bob?: boolean;
  className?: string;
  /** Label accessible ; sinon décoratif (aria-hidden). */
  title?: string;
}

export function Machine({ heat, screen, progress, size = 200, shake, off = false, tone = 'heat', bob = true, className, title }: MachineProps) {
  const h = Math.max(0, Math.min(1, heat));
  const wrap = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionPref();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced || !wrap.current?.animate) return;
    wrap.current.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-4px) rotate(-1.5deg)', offset: 0.2 },
        { transform: 'translateX(4px) rotate(1.5deg)', offset: 0.4 },
        { transform: 'translateX(-3px)', offset: 0.6 },
        { transform: 'translateX(2px)', offset: 0.8 },
        { transform: 'translateX(0)' },
      ],
      { duration: 450, easing: 'cubic-bezier(.65,0,.35,1)' },
    );
  }, [shake]); // eslint-disable-line react-hooks/exhaustive-deps

  const body = tone === 'codecarbon' ? '#FFD23F' : tone === 'joule' ? '#FFF9F2' : machineColor(h);
  const mouth = off ? 'M90 168h20' : h < 0.35 ? 'M88 166q12 10 24 0' : h < 0.7 ? 'M88 168h24' : 'M84 170q6-7 10 0t10 0 10 0';
  const blush = off ? 0 : Math.max(0, Math.min(0.6, (h - 0.4) * 1.4));
  const thermoH = 4 + 60 * h;
  const p = progress == null ? null : Math.max(0, Math.min(1, progress));
  // Texte d'écran jamais sous 14 px réels : on grossit la police dans le viewBox,
  // et si l'écran est trop petit, le texte sort sous la machine (étiquette papier).
  const screenUnits = Math.max(16, (14 * 200) / size);
  const screenLen = typeof screen === 'string' ? screen.length : 6;
  const screenFits = screenUnits <= 26 && screenLen * 0.56 * screenUnits <= 116;

  return (
    <div
      ref={wrap}
      className={[styles.wrap, className].filter(Boolean).join(' ')}
      style={{ width: size, ['--fan' as string]: `${(2.2 - 1.9 * h).toFixed(2)}s` }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <svg
        viewBox="0 0 200 210"
        className={styles.svg}
        data-bob={bob || undefined}
        data-steam={(!off && h > 0.55) || undefined}
        data-sweat={(!off && h > 0.8) || undefined}
        data-off={off || undefined}
      >
        <g>
          <circle className={styles.puff} cx="72" cy="40" r="11" fill="#fff" stroke={INK} strokeWidth="3" />
          <circle className={styles.puff} cx="102" cy="36" r="15" fill="#fff" stroke={INK} strokeWidth="3" />
          <circle className={styles.puff} cx="132" cy="40" r="10" fill="#fff" stroke={INK} strokeWidth="3" />
        </g>
        <rect x="66" y="186" width="22" height="14" rx="4" fill={INK} />
        <rect x="118" y="186" width="22" height="14" rx="4" fill={INK} />
        <rect className={styles.body} x="24" y="44" width="152" height="146" rx="26" fill={body} stroke={INK} strokeWidth="4" />
        {tone === 'joule' && <rect x="32" y="52" width="136" height="130" rx="20" fill="none" stroke={INK} strokeWidth="2" strokeDasharray="6 6" opacity=".35" />}
        <rect x="40" y="58" width="120" height="62" rx="12" fill={off ? '#E9E1D8' : '#FFF9F2'} stroke={INK} strokeWidth="4" />
        {!off && screen != null && screenFits && (
          <text
            x="100"
            y={p == null ? 89 + screenUnits * 0.36 : 76 + screenUnits * 0.4}
            textAnchor="middle"
            fontFamily="'Bricolage Grotesque Variable', 'Arial Black', sans-serif"
            fontWeight="800"
            fontSize={screenUnits.toFixed(1)}
            fill={INK}
            style={{ fontVariantNumeric: 'tabular-nums', fontVariationSettings: "'wdth' 85" }}
          >
            {screen}
          </text>
        )}
        {!off && p != null && (
          <>
            <rect x="52" y="94" width="96" height="14" rx="7" fill="#fff" stroke={INK} strokeWidth="2.5" />
            <rect className={styles.bar} x="54" y="96" width={92 * p} height="10" rx="5" fill="#FF7A1A" />
          </>
        )}
        {off ? (
          <>
            <path d="M69 147h14M117 147h14" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          </>
        ) : (
          <>
            <g className="u-blink">
              <circle cx="76" cy="146" r="7" fill={INK} />
              <circle cx="78" cy="143" r="2.2" fill="#fff" />
            </g>
            <g className="u-blink">
              <circle cx="124" cy="146" r="7" fill={INK} />
              <circle cx="126" cy="143" r="2.2" fill="#fff" />
            </g>
          </>
        )}
        <path d={mouth} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="58" cy="164" rx="8" ry="5" fill="#F03E4C" opacity={blush} />
        <ellipse cx="142" cy="164" rx="8" ry="5" fill="#F03E4C" opacity={blush} />
        <path className={styles.sweat} d="M168 70c6 8 8 13 4 17s-10 0-8-6z" fill="#7CC2FF" stroke={INK} strokeWidth="2.5" />
        <g transform="translate(178 118)">
          <circle r="17" fill="#FFF9F2" stroke={INK} strokeWidth="3.5" />
          <g className={styles.fan}>
            <path d="M0 0C-4-8-2-13 3-13S6-5 0 0M0 0C8-4 13-2 13 3S5 6 0 0M0 0C4 8 2 13-3 13S-6 5 0 0M0 0C-8 4-13 2-13-3S-5-6 0 0" fill={INK} />
          </g>
        </g>
        <g transform="translate(6 70)">
          <rect x="0" y="0" width="14" height="70" rx="7" fill="#fff" stroke={INK} strokeWidth="3" />
          <rect className={styles.thermo} x="3" y={67 - thermoH} width="8" height={thermoH} rx="4" fill="#F03E4C" />
          <circle cx="7" cy="76" r="10" fill="#F03E4C" stroke={INK} strokeWidth="3" />
        </g>
      </svg>
      {!off && screen != null && !screenFits && <span className={styles.screenOut}>{screen}</span>}
    </div>
  );
}
