/**
 * Contexte de l'AppShell, utilisable par les pages.
 *
 *   const { revealed } = useShell();   // true une fois le chargement initial retiré :
 *                                      // démarrer la chorégraphie d'entrée après.
 *
 * v2 : la TopBar est dans le flux et ne se masque plus. `navMode` / useNavMode
 * sont conservés pour compatibilité mais SANS EFFET (à retirer des pages).
 */
import { createContext, useContext, useEffect } from 'react';

export type NavMode = 'full' | 'compact' | 'hidden';

export interface ShellApi {
  navMode: NavMode;
  setNavMode: (m: NavMode) => void;
  /** true une fois l'écran « Acquisition » retiré (démarrer les animations d'entrée après). */
  revealed: boolean;
}

export const ShellContext = createContext<ShellApi>({ navMode: 'full', setNavMode: () => {}, revealed: true });

export function useShell(): ShellApi {
  return useContext(ShellContext);
}

/** Impose un mode de nav tant que le composant est monté (`null` = ne rien imposer). */
export function useNavMode(mode: NavMode | null): void {
  const { setNavMode } = useShell();
  useEffect(() => {
    if (!mode) return;
    setNavMode(mode);
    return () => setNavMode('full');
  }, [mode, setNavMode]);
}
