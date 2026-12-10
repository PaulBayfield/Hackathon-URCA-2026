/**
 * Une section de l'Arène = UN aplat (DESIGN v2 §3.2) qui se termine par un
 * bord ondulé rempli de l'aplat suivant. Pas de numéro, pas de surtitre :
 * un h2 Bricolage, un chapeau, et le contenu posé sur l'aplat.
 */
import type { CSSProperties, ReactNode } from 'react';
import { Reveal, WaveEdge, type FieldName } from '../../components';
import styles from './Arene.module.css';

export type Field = 'paper' | 'sun' | 'sky';

export function Section({
  id,
  field,
  next,
  wave = 0,
  title,
  lede,
  aside,
  children,
  padTop,
  className,
}: {
  id: string;
  field: Field;
  /** Aplat de la section suivante (bord ondulé) ; null quand c'est le même aplat ou la dernière section. */
  next: FieldName | null;
  wave?: 0 | 1 | 2 | 3;
  title: ReactNode;
  lede?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  /** Padding haut (px) : jamais le même partout (§3.5). */
  padTop?: number;
  className?: string;
}) {
  const grain = field !== 'paper' ? ' u-grain' : '';
  return (
    <section
      id={id}
      className={`u-field-${field}${grain} ${styles.section} ${className ?? ''}`}
      data-next={next ?? undefined}
      style={padTop ? ({ ['--pad-top' as string]: `${padTop}px` } as CSSProperties) : undefined}
      aria-labelledby={`${id}-title`}
    >
      <div className="u-wrap">
        <header className={styles.sectionHead} data-aside={aside ? true : undefined}>
          <div className={styles.sectionTitle}>
            <Reveal as="h2" id={`${id}-title`}>
              {title}
            </Reveal>
            {lede && <p className={styles.sectionLede}>{lede}</p>}
          </div>
          {aside && <div className={styles.sectionAside}>{aside}</div>}
        </header>
        {children}
      </div>
      {next && <WaveEdge to={next} variant={wave} />}
    </section>
  );
}
