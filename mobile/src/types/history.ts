import type { Activity, Position, SafetyLevel } from "./mqtt";

/**
 * Résumé d'une sortie terminée, affiché dans l'écran Historique.
 *
 * Ce type ne vient pas du contrat MQTT : il est construit côté back-end
 * (backend/history/historian.py) à la fin de chaque sortie, à partir des messages
 * historisés (session, position, telemetry, state, alert), puis servi par
 * l'API Historique (backend/history/api.py, D28).
 */
export type SessionSummary = {
  session_id: string;
  activity: Activity;
  /** Nom du lieu, saisi ou déduit du point de départ. */
  place: string;
  start_ts: number;
  end_ts: number;
  distance_km: number;
  /** Température moyenne pendant la sortie, ou null si aucune mesure reçue. */
  avg_temp_c: number | null;
  /** Niveau le plus grave atteint pendant la sortie. */
  max_level: SafetyLevel;
  /** `alert` si la sortie a été interrompue par une alerte. */
  end_reason: "user" | "alert";
};

/** Une mesure du boîtier pendant la sortie (moyennée par tranches côté serveur). */
export type DetailMeasure = {
  ts: number;
  temp_c: number;
  hum_pct: number;
  press_hpa: number;
};

/** Une alerte déclenchée pendant la sortie. */
export type DetailAlert = {
  ts: number;
  level: SafetyLevel;
  message: string;
};

/** Détail d'une sortie (GET /v1/sessions/<id>, D29). */
export type SessionDetail = {
  session: SessionSummary;
  /** Trace GPS ; vide si la sortie a plus de 7 jours (positions effacées) ou sans GPS. */
  positions: Position[];
  /** true si la trace a été effacée parce que la sortie a plus de 7 jours. */
  positions_expired: boolean;
  telemetry: DetailMeasure[];
  alerts: DetailAlert[];
};
