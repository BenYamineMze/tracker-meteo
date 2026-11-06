import { useEffect, useState } from "react";

/**
 * Heure courante (secondes Unix), mise à jour à intervalle régulier.
 * Sert au chrono : le composant est redessiné à chaque tic.
 */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now() / 1000);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), intervalMs);
    // Nettoyage : on arrête le minuteur quand l'écran disparaît.
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
