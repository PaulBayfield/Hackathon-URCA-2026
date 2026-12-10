/** Élément d'erreur du routeur : 404 (une cellule perdue sur l'aplat sky) ou exception d'une page. */
import { useMemo } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { CellCrowd, CellPatch } from '../CellPatch';
import { Button, Sticker } from '../Controls';
import styles from './RouteError.module.css';

export function RouteError({ notFound: forced = false }: { notFound?: boolean }) {
  const error = useRouteError();
  const notFound = forced || (isRouteErrorResponse(error) && error.status === 404);
  if (!notFound && error) console.error(error);
  // Une seule cellule malade au centre d'un tissu sain.
  const lonely = useMemo(() => (x: number, y: number) => (Math.hypot(x - 0.5, y - 0.5) < 0.12 ? 0.62 : 0.05), []);
  return (
    <section className={`u-field-sky u-grain ${styles.root}`}>
      <div className={`u-wrap ${styles.grid}`}>
        <CellPatch className={styles.patch} radius="40px 48px 36px 52px" shadow={3} tilt={-2}>
          <CellCrowd sample={lonely} pitch={58} ariaLabel="Une cellule perdue" />
        </CellPatch>
        <div className={styles.text}>
          <h1>{notFound ? 'Cette page n’existe pas.' : 'Cette page a rencontré une erreur.'}</h1>
          {!notFound && error instanceof Error && (
            <Sticker radius={16} shadow={2} className={styles.pre}>
              {error.message}
            </Sticker>
          )}
          <p>{notFound ? 'Même nos cellules s’y perdent. On retourne voir la tumeur ?' : 'Recharger la page règle souvent le problème.'}</p>
          <div>
            <Button to="/">Revenir à la tumeur</Button>
          </div>
        </div>
      </div>
    </section>
  );
}
