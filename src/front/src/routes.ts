/** Table des routes (onglets, volet de transition, titres). Une page = un dossier src/pages/<Name>/. */
import type { PictoName } from './components/Picto';

export interface RouteDef {
  path: string;
  /** Libellé de l'onglet (« Le récit ») */
  label: string;
  /** Titre de l'onglet du navigateur */
  title: string;
  /** Aplat d'arrivée du volet de transition (token sans --) */
  field: 'tissue' | 'sun' | 'sky';
  /** Picto de l'onglet et du volet */
  picto: PictoName;
  /** Description courte (portes du Récit) */
  blurb: string;
}

export const SITE_NAME = 'Ça chauffe, docteur';

export const ROUTES: RouteDef[] = [
  { path: '/', label: 'Le récit', title: SITE_NAME, field: 'tissue', picto: 'book', blurb: 'La tumeur, les méthodes, la mesure' },
  { path: '/arene', label: 'L’arène', title: `L’arène · ${SITE_NAME}`, field: 'sun', picto: 'cup', blurb: 'Qui a le plus chauffé ?' },
  { path: '/labo', label: 'Le labo', title: `Le labo · ${SITE_NAME}`, field: 'sky', picto: 'flask', blurb: 'Ouvrir un calcul et le rejouer' },
];

export function routeFor(pathname: string): RouteDef | undefined {
  const p = pathname.replace(/\/+$/, '') || '/';
  return ROUTES.find((r) => r.path === p);
}
