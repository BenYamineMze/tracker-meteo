import type { Activity, SafetyLevel } from "./mqtt";

/**
 * Résumé d'une sortie terminée, affiché dans l'écran Historique.
 *
 * Ce type ne vient pas du contrat MQTT : il sera construit côté back-end
 * à partir des messages historisés (session, position, telemetry, alert).
 * Sa forme exacte sera fixée quand la base de données sera en place.
 */
export type SessionSummary = {
  session_id: string;
  activity: Activity;
  /** Nom du lieu, saisi ou déduit du point de départ. */
  place: string;
  start_ts: number;
  end_ts: number;
  distance_km: number;
  /** Température moyenne pendant la sortie. */
  avg_temp_c: number;
  /** Niveau le plus grave atteint pendant la sortie. */
  max_level: SafetyLevel;
  /** `alert` si la sortie a été interrompue par une alerte. */
  end_reason: "user" | "alert";
};
