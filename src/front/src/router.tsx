/**
 * Routes (DESIGN §1) : une route = un dossier src/pages/<Name>/index.tsx,
 * chargé en lazy (un chunk par page). Ne pas ajouter de route sans accord
 * (3 pages max).
 */
import { createBrowserRouter } from 'react-router';
import { AppShell, RouteError } from './components/AppShell';

const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => {
  const mod = await load();
  return { Component: mod.default };
};

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteError />,
    // Pendant le tout premier chargement d'un chunk de page : fond nu (le loader suit).
    hydrateFallbackElement: <div style={{ minHeight: '100dvh', background: 'var(--tissue)' }} />,
    children: [
      { index: true, lazy: page(() => import('./pages/Recit')), errorElement: <RouteError /> },
      { path: 'arene', lazy: page(() => import('./pages/Arene')), errorElement: <RouteError /> },
      { path: 'labo', lazy: page(() => import('./pages/Labo')), errorElement: <RouteError /> },
      { path: '*', element: <RouteError notFound /> },
    ],
  },
]);
