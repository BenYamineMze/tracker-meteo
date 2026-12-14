/**
 * Client de l'API Historique (backend/history/api.py, décision D28).
 *
 * L'app ne lit PAS InfluxDB directement : il faudrait y mettre le token de la base,
 * que n'importe qui pourrait extraire de l'app. Elle passe par une petite API en
 * lecture seule, qui :
 *   - parle en HTTPS (certificat public sur le VPS ; CA du lab sur le Mac) ;
 *   - demande le MÊME compte que le broker (Réglages > Compte) ;
 *   - ne renvoie que les sorties des boîtiers que ce compte a le droit de lire.
 */
import { getServerHost } from "@/constants/mqtt";
import type { Credentials } from "@/lib/credentials";
import { serverUrls } from "@/lib/server";
import type { SessionDetail, SessionSummary } from "@/types/history";

/** Au-delà, on abandonne : l'écran affiche alors les sorties gardées sur le téléphone. */
const TIMEOUT_MS = 8000;

/** Adresse de l'API : la même machine que le broker. EXPO_PUBLIC_HISTORY_URL permet de la forcer. */
export function getHistoryApiUrl(): string {
  return process.env.EXPO_PUBLIC_HISTORY_URL || serverUrls(getServerHost()).history;
}

/** Erreur lisible par l'utilisateur (le message est affiché tel quel à l'écran). */
export class HistoryError extends Error {}

/** Encodage Base64 d'un texte (accents compris), pour l'en-tête « Basic ». */
function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

/** Appel authentifié à l'API ; transforme chaque erreur en message lisible. */
async function getJson<T>(credentials: Credentials, path: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${getHistoryApiUrl()}${path}`, {
      headers: {
        // Le mot de passe voyage dans la connexion HTTPS chiffrée, jamais dans l'adresse.
        Authorization: `Basic ${toBase64(`${credentials.username}:${credentials.password}`)}`,
      },
      signal: controller.signal,
    });
  } catch {
    throw new HistoryError("Serveur d'historique injoignable.");
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 401) throw new HistoryError("Identifiant ou mot de passe refusé par l'historique.");
  if (response.status === 403) throw new HistoryError("Ce compte n'a pas d'historique de sorties.");
  if (response.status === 404) throw new HistoryError("Sortie introuvable sur le serveur.");
  if (response.status === 429) throw new HistoryError("Trop d'essais : réessaie dans quelques minutes.");
  if (!response.ok) throw new HistoryError("Historique indisponible pour le moment.");
  return (await response.json()) as T;
}

/** Sorties terminées depuis `sinceTs` (secondes Unix), de la plus récente à la plus ancienne. */
export async function fetchSessions(credentials: Credentials, sinceTs: number): Promise<SessionSummary[]> {
  const body = await getJson<{ sessions?: SessionSummary[] }>(credentials, `/v1/sessions?since=${Math.floor(sinceTs)}`);
  return body.sessions ?? [];
}

/** Détail d'une sortie : résumé, trace GPS, mesures, alertes. */
export function fetchSessionDetail(credentials: Credentials, sessionId: string): Promise<SessionDetail> {
  return getJson<SessionDetail>(credentials, `/v1/sessions/${encodeURIComponent(sessionId)}`);
}
