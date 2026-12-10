/**
 * Barre du haut (DESIGN §6, §4.7) : pleine largeur sur --tissue, 84 px, PAS
 * flottante, pas de pilule, pas de pastille de statut. Elle défile avec la
 * page. Plaque URCA blanche (−2°) + wordmark à gauche, 3 onglets-autocollants
 * à droite (actif : --sun, −3°, ressort). ≤ 900 px : onglets en 3 colonnes.
 * Montée par l'AppShell uniquement.
 */
import { ProvisionalNote } from '../ProvisionalNote';
import { NavLink, useLocation } from 'react-router';
import { motion } from 'motion/react';
import { ROUTES, routeFor, SITE_NAME } from '../../routes';
import { springPop } from '../../lib/motion';
import { Picto } from '../Picto';
import styles from './TopBar.module.css';

export function TopBar() {
  const { pathname } = useLocation();
  const active = routeFor(pathname)?.path;
  return (
    <header className={`${styles.bar} u-grain`}>
      <div className={`u-wrap ${styles.inner}`}>
        <NavLink to="/" className={styles.logo} aria-label={`${SITE_NAME}, accueil`}>
          <span className={styles.plate}>
            <img src="/assets/URCA_original.png" alt="Université de Reims Champagne-Ardenne" height={38} />
          </span>
          <span className={styles.words}>
            <b>{SITE_NAME}</b>
            <small>Hackathon URCA 2026</small>
          </span>
        </NavLink>
        {/* Note « chiffres provisoires » rangée DANS la barre : elle ne couvre plus rien. */}
        <ProvisionalNote />
        <nav className={styles.tabs} aria-label="Pages">
          {ROUTES.map((r) => {
            const on = active === r.path;
            return (
              <motion.span
                key={r.path}
                className={styles.tabWrap}
                initial={false}
                animate={{ rotate: on ? -3 : 0, y: on ? -2 : 0 }}
                transition={springPop}
              >
                <NavLink to={r.path} end={r.path === '/'} className={styles.tab} data-on={on || undefined} aria-current={on ? 'page' : undefined}>
                  <Picto name={r.picto} size={26} className={styles.picto} />
                  {r.label}
                </NavLink>
              </motion.span>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
