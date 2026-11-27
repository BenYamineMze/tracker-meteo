/**
 * Messages de l'espace de partage avec les proches (share/{code}/...).
 * Traduction TypeScript du contrat T9 à T12 (docs/architecture.md, décisions D13 à D15, D31).
 */
import type { Activity, LevelReason, SafetyLevel } from "./mqtt";

/** Qui peut voir la position (D14). */
export type PositionPolicy = "never" | "alert" | "always";

/** Position partagée avec les proches. */
export type SharedPosition = {
  lat: number;
  lon: number;
  acc_m: number;
  ts: number;
};

/** Météo sur place, mesurée par le boîtier du sportif (résumé, D31). */
export type ShareWeather = {
  temp_c: number;
  hum_pct: number;
  /** Tendance de la pression : une baisse annonce l'orage ; null tant qu'elle n'est pas connue. */
  press_trend: "falling" | "stable" | "rising" | null;
};

/** T9 — share/{code}/status — retained. */
export type ShareStatus =
  | {
      ts: number;
      name: string;
      active: true;
      session_id: string;
      activity: Activity;
      started_ts: number;
      expected_return_ts: number | null;
      level: SafetyLevel;
      reasons: LevelReason[];
      /** Distance et temps estimé jusqu'à la maison (l'adresse n'est jamais publiée). */
      home: { distance_km: number; eta_min: number } | null;
      /** Présente seulement si le réglage de partage le permet. */
      position: SharedPosition | null;
      position_policy: PositionPolicy;
      // Ajouts D31. Optionnels : un statut publié par une ancienne version reste lisible.
      /** Météo mesurée par le boîtier, si une mesure récente est disponible. */
      weather?: ShareWeather | null;
      /** Distance parcourue depuis le début de la sortie. */
      distance_km?: number;
      /** Vitesse moyenne, ou null tant qu'elle n'est pas calculable. */
      speed_kmh?: number | null;
      /** Le boîtier est-il connecté ? */
      device_online?: boolean;
      /** Vrai si le sportif a accepté une demande de position pour cette sortie (T11, T12). */
      position_granted?: boolean;
    }
  | {
      ts: number;
      name: string;
      active: false;
    };

/** T10 — share/{code}/alert — alerte orage relayée, SOS, ou « tout va bien ». */
export type ShareAlert = {
  id: string;
  ts: number;
  type: "storm" | "sos" | "ok";
  level: SafetyLevel;
  message: string;
  position: SharedPosition | null;
};

/** T11 — share/{code}/request — un proche demande à voir la position (D31). Pas retained. */
export type ShareRequest = {
  id: string;
  ts: number;
  /** Prénom du proche, affiché tel quel au sportif. */
  from: string;
  kind: "position";
};

/** T12 — share/{code}/answer — réponse du sportif à une demande (D31). Pas retained. */
export type ShareAnswer = {
  request_id: string;
  ts: number;
  /** accepted : position visible jusqu'à la fin de la sortie ; no_session : pas de sortie en cours. */
  result: "accepted" | "refused" | "no_session";
};
