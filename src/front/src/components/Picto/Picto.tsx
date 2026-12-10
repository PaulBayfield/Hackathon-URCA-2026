/**
 * Pictos dessinés maison (DESIGN §4.5, §4.6) : trait d'encre 2,6 px, bouts
 * ronds, remplissages en aplats. Aucune bibliothèque d'icônes, aucun émoji.
 *
 *   <Picto name="book" size={26} />      livre (récit), coupe (arène), fiole (labo)
 *   <Picto name="dice" />                relancer · play / pause · chevron · phone · bulb · car · arrow
 */
import type { CSSProperties } from 'react';

export type PictoName = 'book' | 'cup' | 'flask' | 'chevron' | 'play' | 'pause' | 'dice' | 'phone' | 'bulb' | 'car' | 'arrow' | 'gear';

const INK = '#241A33';

export interface PictoProps {
  name: PictoName;
  size?: number;
  /** Rotation (chevron, flèche) en degrés. */
  rotate?: number;
  className?: string;
  style?: CSSProperties;
  title?: string;
}

export function Picto({ name, size = 26, rotate, className, style, title }: PictoProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      stroke={INK}
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ ...style, ...(rotate ? { transform: `rotate(${rotate}deg)` } : null) }}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {PATHS[name]}
    </svg>
  );
}

const PATHS: Record<PictoName, React.ReactNode> = {
  book: <path d="M5 7h9c2 0 2 1 2 3v16c0-2-1-3-3-3H5zM27 7h-9c-2 0-2 1-2 3v16c0-2 1-3 3-3h8z" fill="#FFB8C5" />,
  cup: (
    <>
      <path d="M10 5h12v7a6 6 0 0 1-12 0z" fill="#FFD23F" />
      <path d="M10 8H5c0 4 2 6 5 6M22 8h5c0 4-2 6-5 6M16 18v5M11 27h10l-1-4h-8z" />
    </>
  ),
  flask: (
    <>
      <path d="M12 4h8M13 4v8L6 25c-1 2 0 3 2 3h16c2 0 3-1 2-3l-7-13V4" />
      <path d="M9 20h14l3 5c0 2-1 3-2 3H8c-1 0-2-1-1-3z" fill="#BFE2FF" />
    </>
  ),
  chevron: <path d="M10 12l6 7 6-7" />,
  play: <path d="M11 7l14 9-14 9z" fill={INK} />,
  pause: (
    <>
      <rect x="9" y="7" width="5" height="18" rx="1.5" fill={INK} />
      <rect x="18" y="7" width="5" height="18" rx="1.5" fill={INK} />
    </>
  ),
  dice: (
    <>
      <rect x="5" y="5" width="22" height="22" rx="6" fill="#FFF9F2" />
      <circle cx="11" cy="11" r="1.6" fill={INK} />
      <circle cx="21" cy="21" r="1.6" fill={INK} />
      <circle cx="16" cy="16" r="1.6" fill={INK} />
      <circle cx="21" cy="11" r="1.6" fill={INK} />
      <circle cx="11" cy="21" r="1.6" fill={INK} />
    </>
  ),
  phone: (
    <>
      <rect x="9" y="3" width="14" height="26" rx="4" fill="#FFF9F2" />
      <path d="M14 7h4" />
    </>
  ),
  bulb: (
    <>
      <path d="M16 4a8 8 0 0 0-5 14c1 1 1 2 1 4h8c0-2 0-3 1-4a8 8 0 0 0-5-14z" fill="#FFD23F" />
      <path d="M12 26h8M13 29h6" />
    </>
  ),
  car: (
    <>
      <path d="M4 21v-4l3-6c1-1 2-2 3-2h12c1 0 2 1 3 2l3 6v4z" fill="#BFE2FF" />
      <circle cx="10" cy="22" r="3" fill="#FFF9F2" />
      <circle cx="22" cy="22" r="3" fill="#FFF9F2" />
    </>
  ),
  arrow: <path d="M6 18c6-8 14-10 20-8M26 10l-6-4M26 10l-5 5" />,
  gear: (
    <>
      <circle cx="16" cy="16" r="5" fill="#FFD23F" />
      <path d="M16 3v5M16 24v5M3 16h5M24 16h5M7 7l3.5 3.5M21.5 21.5 25 25M7 25l3.5-3.5M21.5 10.5 25 7" />
    </>
  ),
};
