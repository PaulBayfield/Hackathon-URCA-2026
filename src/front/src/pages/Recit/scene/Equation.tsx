/**
 * L'équation de Fisher-KPP en KaTeX, posée sur un autocollant papier. Le
 * terme actif est surligné au marqueur --sun (DESIGN §5.1) : les termes sont
 * enveloppés dans \htmlClass, le surligneur est un ::before qui se déploie.
 */
import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import styles from './Scene.module.css';

export type Term = 'diff' | 'react' | 'all';

const TEX = String.raw`\frac{\partial u}{\partial t} \;=\; \htmlClass{eq-diff}{D\,\Delta u} \;+\; \htmlClass{eq-react}{\rho\,u\,(1-u)}`;

export function Equation({ active }: { active: Term }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(TEX, {
        displayMode: true,
        throwOnError: false,
        output: 'html',
        trust: (ctx) => ctx.command === '\\htmlClass',
        strict: false,
      });
    } catch {
      return '';
    }
  }, []);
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
