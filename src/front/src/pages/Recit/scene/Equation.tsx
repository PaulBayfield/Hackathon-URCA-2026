/**
 * L'équation de Fisher-KPP en KaTeX, posée sur un autocollant papier. Le
 * terme actif est surligné au marqueur --sun (DESIGN §5.1) : les termes sont
 * enveloppés dans \htmlClass, le surligneur est un ::before qui se déploie.
 */
import 'katex/dist/katex.min.css';
import html from './fisher.tex?katex';
import styles from './Scene.module.css';

export type Term = 'diff' | 'react' | 'all';

// Formule pré-rendue au build (plugin katex-prerender) : pas de KaTeX au runtime.
export function Equation({ active }: { active: Term }) {
  return (
    <div
      className={styles.equation}
      data-term={active}
      role="math"
      aria-label="Dérivée de u par rapport au temps égale D fois laplacien de u, plus rho fois u fois un moins u"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
