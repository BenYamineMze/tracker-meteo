/**
 * Statistiques de l'onglet Historique (D42) : barres par jour, temps total,
 * température moyenne. Fonctions pures, testées dans __tests__/stats.test.ts.
 */
import type { SessionSummary } from "@/types/history";

const DAY_S = 24 * 3600;

/** Début du jour (minuit, heure locale) qui contient `ts` (secondes Unix). */
function startOfDay(ts: number): number {
  const date = new Date(ts * 1000);
  date.setHours(0, 0, 0, 0);
  return date.getTime() / 1000;
}

export type DayBar = {
  /** Minuit du jour, en secondes Unix. */
  dayTs: number;
  km: number;
};

/**
 * Kilomètres parcourus chaque jour, sur les `days` derniers jours (aujourd'hui compris),
 * du plus ancien au plus récent. Une sortie compte pour le jour où elle a commencé.
 */
export function kmPerDay(sessions: SessionSummary[], nowTs: number, days = 7): DayBar[] {
  const today = startOfDay(nowTs);
  const bars: DayBar[] = [];
  for (let i = days - 1; i >= 0; i--) {
    // Je repasse par startOfDay : un jour de changement d'heure ne dure pas 24 h.
    bars.push({ dayTs: startOfDay(today - i * DAY_S + 12 * 3600), km: 0 });
  }
  for (const session of sessions) {
    const bar = bars.find((b) => b.dayTs === startOfDay(session.start_ts));
    if (bar) bar.km += session.distance_km;
  }
  return bars;
}

/** Durée totale des sorties, en secondes. */
export function totalDurationS(sessions: SessionSummary[]): number {
  return sessions.reduce((sum, s) => sum + Math.max(0, s.end_ts - s.start_ts), 0);
}

/** Moyenne des températures moyennes des sorties qui en ont une, ou null. */
export function averageTemp(sessions: SessionSummary[]): number | null {
  const temps = sessions.map((s) => s.avg_temp_c).filter((t): t is number => t !== null);
  if (temps.length === 0) return null;
  return temps.reduce((sum, t) => sum + t, 0) / temps.length;
}
