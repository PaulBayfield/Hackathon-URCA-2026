/**
 * Coquille de l'application v2 (élément racine du routeur) : TopBar (dans le
 * flux, sur tissue), note « Chiffres provisoires », chargement initial, volet
 * de transition, couche de vapeur, pied de page (avec le compteur de session).
 *
 * Garantie pour les pages : elles ne sont rendues qu'une fois results.json
 * chargé et validé → useResults() est toujours sûr dans src/pages/**.
 */
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useLocation } from 'react-router';
import { useResultsState } from '../../data/DataProvider';
import { routeFor, SITE_NAME } from '../../routes';
import { BootLoader } from '../Loader';
import { TopBar } from '../TopBar';
import { AnimatedOutlet, FieldWipe } from '../PageTransition';
import { Footer } from '../Footer';
import { PuffsLayer } from '../Puffs';
import { DataErrorScreen } from '../DataState';
import { ShellContext, type NavMode } from './shellContext';
import styles from './AppShell.module.css';

/** Plancher et plafond du chargement initial (§6). */
const MIN_MS = 600;
const FONT_CAP_MS = 1400;

function useFontsReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const done = () => alive && setReady(true);
    const cap = window.setTimeout(done, FONT_CAP_MS);
    try {
      document.fonts.ready.then(done, done);
    } catch {
      done();
    }
    return () => {
      alive = false;
      window.clearTimeout(cap);
    };
  }, []);
  return ready;
}

export function AppShell() {
  const { state, retry } = useResultsState();
  const { pathname } = useLocation();
  const fonts = useFontsReady();
  const [minElapsed, setMinElapsed] = useState(false);
  const [navMode, setNavMode] = useState<NavMode>('full');

  useEffect(() => {
    const t = window.setTimeout(() => setMinElapsed(true), MIN_MS);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    document.title = routeFor(pathname)?.title ?? SITE_NAME;
  }, [pathname]);

  const settled = state.status === 'ready' || state.status === 'error';
  const revealed = settled && fonts && minElapsed;
  const shell = useMemo(() => ({ navMode, setNavMode, revealed }), [navMode, revealed]);

  return (
    <ShellContext.Provider value={shell}>
      <a href="#contenu" className={styles.skip}>
        Aller au contenu
      </a>
      <AnimatePresence>
        {!revealed && (
          <BootLoader key="loader" results={state.status === 'ready' ? state.data : null} />
        )}
      </AnimatePresence>

      {state.status === 'error' && revealed && <DataErrorScreen error={state.error} onRetry={retry} />}

      {state.status === 'ready' && (
        <>
          <TopBar />
          <main id="contenu" className={styles.main}>
            <AnimatedOutlet />
          </main>
          <Footer />
          <FieldWipe />
          <PuffsLayer />
        </>
      )}
    </ShellContext.Provider>
  );
}
