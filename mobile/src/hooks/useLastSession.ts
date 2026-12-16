import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import { loadCredentials } from "@/lib/credentials";
import { fetchSessions } from "@/lib/historyApi";
import type { SessionSummary } from "@/types/history";

/** Le serveur garde les résumés 30 jours (même période que l'onglet Historique). */
const SERVER_DAYS = 30;

/**
 * Dernière sortie terminée, pour l'accueil.
 * Mêmes sources que l'onglet Historique (D28) : le serveur, plus les sorties
 * terminées sur ce téléphone qu'il ne connaît pas encore. Si le serveur est
 * injoignable, je me contente du téléphone : l'accueil n'affiche pas d'erreur.
 */
export function useLastSession(): SessionSummary | null {
  const { finished } = useSession();
  const { username } = useMqtt();
  const [server, setServer] = useState<SessionSummary[]>([]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const credentials = await loadCredentials();
        if (credentials === null) return;
        try {
          const sessions = await fetchSessions(credentials, Date.now() / 1000 - SERVER_DAYS * 24 * 3600);
          if (!cancelled) setServer(sessions);
        } catch {
          // Sans serveur, les sorties du téléphone suffisent.
        }
      })();
      return () => {
        cancelled = true;
      };
      // username et finished.length ne servent qu'à déclencher le rechargement.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [username, finished.length]),
  );

  const all = [...finished, ...server];
  if (all.length === 0) return null;
  return all.reduce((latest, s) => (s.start_ts > latest.start_ts ? s : latest));
}
