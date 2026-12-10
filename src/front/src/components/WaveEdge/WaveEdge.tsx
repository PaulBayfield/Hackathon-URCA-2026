/**
 * Bord ondulé SVG (DESIGN §3.5) : le SEUL séparateur entre sections. Posé en
 * bas d'une section `position: relative`, rempli de l'aplat suivant.
 * Quatre chemins (copiés de docs/concept/index.html .edge) pour que deux bords
 * voisins ne se ressemblent pas.
 *
 *   <section className="u-field-tissue u-section"> … <WaveEdge to="sun" variant={0} /></section>
 *   <WaveEdge to="ink" variant={3} position="top" />     // posé AU-DESSUS du parent, rempli de SA couleur
 *                                                         // (pied de page, feuille du bas)
 */
export type FieldName = 'paper' | 'tissue' | 'sun' | 'sky' | 'mint' | 'ink';

const PATHS = [
  'M0 30C120 0 240 60 360 30S600 0 720 30 960 60 1080 30 1320 0 1440 30V60H0z',
  'M0 34C160 60 300 4 480 26S800 60 980 30 1300 6 1440 28V60H0z',
  'M0 26C200 4 340 56 560 34S900 2 1100 30 1340 50 1440 24V60H0z',
  'M0 22C140 50 330 8 520 30S860 56 1040 24 1320 8 1440 34V60H0z',
] as const;

export interface WaveEdgeProps {
  /** Aplat de la section SUIVANTE (token sans `--`) ou couleur CSS. */
  to: FieldName | (string & {});
  variant?: 0 | 1 | 2 | 3;
  /** 'bottom' (défaut) : collé en bas du parent ; 'top' : posé juste au-dessus du parent. */
  position?: 'bottom' | 'top';
  className?: string;
}

const FIELDS = new Set(['paper', 'tissue', 'sun', 'sky', 'mint', 'ink']);

export function WaveEdge({ to, variant = 0, position = 'bottom', className }: WaveEdgeProps) {
  const fill = FIELDS.has(to) ? `var(--${to})` : to;
  const top = position === 'top';
  return (
    <svg
      className={className}
      viewBox="0 0 1440 60"
      preserveAspectRatio="none"
      aria-hidden
      style={{
        display: 'block',
        position: 'absolute',
        left: 0,
        width: '100%',
        height: 'var(--edge-h)',
        pointerEvents: 'none',
        ...(top ? { bottom: 'calc(100% - 1px)' } : { bottom: -1 }),
      }}
    >
      <path d={PATHS[variant]} fill={fill} />
    </svg>
  );
}
