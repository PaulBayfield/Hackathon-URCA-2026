/**
 * Famille de contrôles v2 (DESIGN §5.8, §6) : un seul vocabulaire physique.
 *
 *   <Button to="/arene#course">Voir qui chauffe le plus</Button>   principal (--sun, flamme) : UN par vue
 *   <Button variant="sticker" onClick={…}>Réglages</Button>          autocollant papier (secondaire encadré)
 *   <TextLink to="#mesure">Comment on mesure ?</TextLink>           action secondaire (soulignée rouge)
 *   <Switch checked={tool === 'jouleProfiler'} onChange={…}
 *           offLabel="CodeCarbon" onLabel="Joule Profiler" label="Outil de mesure" />
 *   <Key pressed={n === 32} onClick={…} sub="1 089 points">32</Key>
 *   <Key size="mini" pressed={…} unavailable>—</Key>               indisponible : tirets, pas d'ombre
 *   <StickerTabs items={[{ id, label, picto }]} value={id} onChange={setId} label="Vue" />
 *   <Sticker tilt={-1} radius={22} shadow={3}>…</Sticker>         objet encadré (fiche, porte, équation)
 *   <Bubble tail="bottom-left">« Je recalcule tout… »</Bubble>    bulle de dialogue (Shantell)
 */
import type { ButtonHTMLAttributes, CSSProperties, ElementType, ReactNode } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { springPop } from '../../lib/motion';
import { Flame } from '../Flame';
import { Picto, type PictoName } from '../Picto';
import styles from './Controls.module.css';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

/* ---- Bouton ------------------------------------------------------------- */

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode;
  /** Lien interne (react-router). */
  to?: string;
  /** Lien externe / téléchargement. */
  href?: string;
  download?: boolean | string;
  /** 'primary' : --sun + flamme ; 'sticker' : papier. */
  variant?: 'primary' | 'sticker';
  /** Flamme animée à gauche (défaut : oui pour primary). */
  flame?: boolean;
  /** Picto dessiné à gauche (au lieu de la flamme). */
  picto?: PictoName;
  pressed?: boolean;
}

export function Button({ children, to, href, download, variant = 'primary', flame, picto, pressed, className, ...rest }: ButtonProps) {
  const showFlame = flame ?? (variant === 'primary' && !picto);
  const inner = (
    <>
      {showFlame && <Flame size={22} className={styles.btnFlame} />}
      {picto && <Picto name={picto} size={24} />}
      <span>{children}</span>
    </>
  );
  const cls = cx(styles.btn, className);
  if (to)
    return (
      <Link to={to} className={cls} data-variant={variant}>
        {inner}
      </Link>
    );
  if (href)
    return (
      <a href={href} download={download} className={cls} data-variant={variant}>
        {inner}
      </a>
    );
  return (
    <button type="button" className={cls} data-variant={variant} aria-pressed={pressed} {...rest}>
      {inner}
    </button>
  );
}

export function TextLink({ to, href, onClick, children, className }: { to?: string; href?: string; onClick?: () => void; children: ReactNode; className?: string }) {
  if (to)
    return (
      <Link to={to} className={cx('u-link', className)}>
        {children}
      </Link>
    );
  if (href)
    return (
      <a href={href} className={cx('u-link', className)}>
        {children}
      </a>
    );
  return (
    <button type="button" className={cx('u-link', className)} onClick={onClick}>
      {children}
    </button>
  );
}

/* ---- Interrupteur ------------------------------------------------------- */

export interface SwitchProps {
  /** false = option de gauche (`offLabel`), true = option de droite (`onLabel`). */
  checked: boolean;
  onChange: (checked: boolean) => void;
  offLabel: ReactNode;
  onLabel: ReactNode;
  /** Nom accessible du groupe (« Outil de mesure »). */
  label: string;
  disabled?: boolean;
  className?: string;
}

export function Switch({ checked, onChange, offLabel, onLabel, label, disabled = false, className }: SwitchProps) {
  return (
    <div className={cx(styles.switch, className)} role="group" aria-label={label} data-disabled={disabled || undefined}>
      <button type="button" className={styles.swLabel} aria-pressed={!checked} disabled={disabled} onClick={() => onChange(false)}>
        {offLabel}
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={styles.track}
        data-on={checked || undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className={styles.knob} aria-hidden />
      </button>
      <button type="button" className={styles.swLabel} aria-pressed={checked} disabled={disabled} onClick={() => onChange(true)}>
        {onLabel}
      </button>
    </div>
  );
}

/* ---- Touche ------------------------------------------------------------- */

export interface KeyProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode;
  /** Ligne sous le chiffre (« 1 089 points »). */
  sub?: ReactNode;
  pressed?: boolean;
  /** 'lg' 118×112 (96 en mobile) · 'md' 84×76 · 'mini' 48×44. */
  size?: 'lg' | 'md' | 'mini';
  /** Non mesuré : contour en tirets, pas d'ombre. */
  unavailable?: boolean;
}

export function Key({ children, sub, pressed = false, size = 'lg', unavailable = false, className, disabled, ...rest }: KeyProps) {
  return (
    <button
      type="button"
      className={cx(styles.key, className)}
      data-size={size}
      aria-pressed={pressed}
      data-pressed={pressed || undefined}
      data-unavailable={unavailable || undefined}
      disabled={disabled || unavailable}
      {...rest}
    >
      <b>{children}</b>
      {sub != null && <small>{sub}</small>}
    </button>
  );
}

/* ---- Onglets-autocollants ----------------------------------------------- */

export interface StickerTabItem<T extends string> {
  id: T;
  label: ReactNode;
  picto?: PictoName;
}

export interface StickerTabsProps<T extends string> {
  items: StickerTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  size?: 'md' | 'sm';
  className?: string;
}

export function StickerTabs<T extends string>({ items, value, onChange, label, size = 'md', className }: StickerTabsProps<T>) {
  return (
    <div className={cx(styles.tabs, className)} role="tablist" aria-label={label} data-size={size}>
      {items.map((it) => {
        const on = it.id === value;
        return (
          <motion.button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={on}
            className={styles.tab}
            data-on={on || undefined}
            onClick={() => onChange(it.id)}
            animate={{ rotate: on ? -3 : 0, y: on ? -2 : 0 }}
            transition={springPop}
          >
            {it.picto && <Picto name={it.picto} size={size === 'sm' ? 20 : 26} />}
            <span>{it.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

/* ---- Autocollant et bulle ----------------------------------------------- */

export interface StickerProps {
  children: ReactNode;
  as?: ElementType;
  /** Inclinaison en degrés (choisie à la main, peu d'éléments, jamais sur des données). */
  tilt?: number;
  radius?: number | string;
  /** Niveau d'ombre dure 1–4. */
  shadow?: 1 | 2 | 3 | 4;
  /** Aplat de fond (token sans --). Défaut : paper. */
  tone?: 'paper' | 'sun' | 'mint' | 'sky' | 'tissue' | 'white';
  className?: string;
  style?: CSSProperties;
  id?: string;
}

export function Sticker({ children, as: Tag = 'div', tilt = 0, radius = 22, shadow = 3, tone = 'paper', className, style, id }: StickerProps) {
  return (
    <Tag
      id={id}
      className={cx(styles.sticker, className)}
      style={{
        ...style,
        borderRadius: radius,
        boxShadow: `var(--shadow-${shadow})`,
        background: `var(--${tone})`,
        ...(tilt ? { transform: `rotate(${tilt}deg)` } : null),
      }}
    >
      {children}
    </Tag>
  );
}

export interface BubbleProps {
  children: ReactNode;
  /** Position de la queue en losange. */
  tail?: 'bottom-left' | 'bottom-right' | 'left' | 'top-left' | 'none';
  tilt?: number;
  className?: string;
  style?: CSSProperties;
}

export function Bubble({ children, tail = 'bottom-left', tilt = 0, className, style }: BubbleProps) {
  return (
    <div className={cx(styles.bubble, className)} data-tail={tail} style={{ ...style, ...(tilt ? { transform: `rotate(${tilt}deg)` } : null) }}>
      {children}
    </div>
  );
}
