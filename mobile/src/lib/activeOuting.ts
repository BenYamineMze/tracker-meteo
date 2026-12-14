/**
 * Sortie en cours enregistrée sur le téléphone (D36), pour la reprendre si l'app est fermée
 * (mémoire saturée, plantage, app balayée). Effacée à la fin de la sortie. Comme la maison,
 * elle ne quitte pas le téléphone.
 */
import type { LocationMode } from "@/lib/location";
import { loadJson, saveJson } from "@/lib/storage";
import type { Activity, Position, SafetyLevel } from "@/types/mqtt";

export type SavedOuting = {
  session: { session_id: string; activity: Activity; started_ts: number; expected_return_ts: number | null };
  positions: Position[];
  mode: LocationMode;
  maxLevel: SafetyLevel;
  temp: { sum: number; count: number };
  /** Dernier enregistrement : dit combien de temps l'app est restée fermée. */
  saved_ts: number;
};

const KEY = "activeOuting";
/** Au-delà, la sortie est oubliée : on ne « reprend » pas la randonnée de la veille. */
export const MAX_GAP_S = 6 * 3600;

/** La sortie enregistrée peut-elle être reprise ? (données lues sur le disque : je vérifie tout) */
export function isResumable(saved: SavedOuting | null, nowTs: number): saved is SavedOuting {
  if (!saved?.session?.session_id || !Array.isArray(saved.positions) || typeof saved.saved_ts !== "number") return false;
  const gap = nowTs - saved.saved_ts;
  return gap >= 0 && gap <= MAX_GAP_S;
}

export const loadOuting = () => loadJson<SavedOuting | null>(KEY, null);
export const saveOuting = (outing: SavedOuting) => saveJson(KEY, outing);
export const clearOuting = () => saveJson(KEY, null);
