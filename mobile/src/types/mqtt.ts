/**
 * Types des messages MQTT échangés avec le boîtier.
 *
 * Ces types sont la traduction TypeScript du contrat défini dans
 * docs/architecture.md. Toute modification du contrat doit être faite
 * aux deux endroits.
 *
 * Conventions : horodatage `ts` en secondes Unix (UTC), unité dans le nom du champ.
 */

/** Niveau de sécurité affiché par les LEDs. */
export type SafetyLevel = "green" | "orange" | "red";

/** T1 — tracker/{id}/telemetry — mesures envoyées toutes les 5 s. */
export type Telemetry = {
  ts: number;
  temp_c: number;
  hum_pct: number;
  /** Pression brute mesurée (non corrigée de l'altitude). */
  press_hpa: number;
};

/** T2 — tracker/{id}/status — retained, publié aussi en Last Will. */
export type DeviceStatus =
  | { online: true; fw: string; ts: number }
  /** Last Will : enregistré à l'avance par le broker, donc sans horodatage. */
  | { online: false };

/** Cause d'un niveau orange ou rouge. */
export type LevelReason =
  | "temp_low"
  | "temp_high"
  | "hum_high"
  | "storm";

/** T3 — tracker/{id}/state — retained, publié à chaque changement de niveau. */
export type DeviceState = {
  ts: number;
  level: SafetyLevel;
  /** `local` : seuils du boîtier ; `remote` : commande reçue via T4. */
  source: "local" | "remote";
  reasons: LevelReason[];
};

/** T4 — tracker/{id}/cmd/led — commande envoyée au boîtier. */
export type LedCommand = {
  /** Identifiant unique, pour ignorer un doublon (QoS 1). */
  id: string;
  level: SafetyLevel;
  reason: LevelReason;
  /** Durée d'application ; à l'expiration, le boîtier revient au calcul local. */
  duration_s: number;
};

/** Bornes d'une grandeur. Une borne absente n'est pas contrôlée. */
export type Bounds = {
  orange_below?: number;
  red_below?: number;
  orange_above?: number;
  red_above?: number;
};

/** T5 — tracker/{id}/config/thresholds — retained. Un profil par activité (D9). */
export type Thresholds = {
  version: number;
  activity: Activity;
  temp_c: Bounds;
  hum_pct: Bounds;
};

/** T6 — tracker/{id}/alert — événement d'alerte de sécurité. */
export type Alert = {
  id: string;
  ts: number;
  type: "storm";
  level: SafetyLevel;
  message: string;
  data: {
    press_drop_hpa: number;
    window_min: number;
  };
};

/** Type d'activité d'une sortie. */
export type Activity = "run" | "hike" | "fishing";

/** T7 — tracker/{id}/session — début ou fin d'une sortie. */
export type SessionEvent =
  | {
      event: "start";
      session_id: string;
      ts: number;
      activity: Activity;
      lat: number;
      lon: number;
      /** Heure de retour prévue (secondes Unix), ou null si non renseignée. */
      expected_return_ts: number | null;
    }
  | {
      event: "end";
      session_id: string;
      ts: number;
      lat: number;
      lon: number;
      /** `user` : fin normale ; `alert` : sortie interrompue suite à une alerte. */
      reason: "user" | "alert";
    };

/** T8 — tracker/{id}/position — point GPS pendant une sortie. */
export type Position = {
  session_id: string;
  ts: number;
  lat: number;
  lon: number;
  /** Altitude en mètres, ou null si le GPS ne la fournit pas (fréquent dans un navigateur). */
  alt_m: number | null;
  /** Précision GPS en mètres. */
  acc_m: number;
};
