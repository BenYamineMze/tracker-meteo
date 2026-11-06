/**
 * Données simulées pour construire l'interface sans broker.
 *
 * Chaque objet a EXACTEMENT la forme d'un message MQTT du contrat
 * (docs/architecture.md). Quand l'app sera branchée sur le broker,
 * ces données seront remplacées par les messages reçus, sans toucher aux écrans.
 */
import type { SessionSummary } from "@/types/history";
import type {
  Alert,
  DeviceState,
  DeviceStatus,
  Position,
  SessionEvent,
  Telemetry,
} from "@/types/mqtt";

/** Identifiant du boîtier appairé. */
export const DEVICE_ID = "box-01";

/** Heure courante en secondes Unix, pour des horodatages réalistes. */
const now = Math.floor(Date.now() / 1000);
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// ---------------------------------------------------------------------------
// Boîtier (T1, T2, T3, T5)
// ---------------------------------------------------------------------------

/**
 * T1 — scénarios de mesures, pour voir l'effet des profils d'activité (D9).
 * - `cold`  : bon pour la course et la rando, trop froid pour la pêche.
 * - `muggy` : chaud et humide, risqué pour la course, correct pour la pêche.
 * - `mild`  : bon pour toutes les activités.
 */
export const mockTelemetryScenarios: Record<"cold" | "muggy" | "mild", Telemetry> = {
  cold: { ts: now - 3, temp_c: 4.2, hum_pct: 78, press_hpa: 1013.2 },
  muggy: { ts: now - 3, temp_c: 27.5, hum_pct: 84, press_hpa: 1009.8 },
  mild: { ts: now - 3, temp_c: 18.4, hum_pct: 62, press_hpa: 1016.1 },
};

/** T1 — dernière mesure reçue (scénario affiché par défaut). */
export const mockTelemetry: Telemetry = mockTelemetryScenarios.cold;

/**
 * T1 — mesures de la dernière heure (une toutes les 5 min),
 * pour la courbe de tendance de pression. Pression en légère baisse.
 */
export const mockTelemetryHistory: Telemetry[] = Array.from(
  { length: 13 },
  (_, i) => ({
    ts: now - (12 - i) * 5 * MINUTE,
    temp_c: 5 - i * 0.06,
    hum_pct: 74 + Math.round(i * 0.3),
    press_hpa: Math.round((1013.6 - i * 0.035) * 10) / 10,
  }),
);

/** T2 — boîtier en ligne. */
export const mockStatus: DeviceStatus = {
  online: true,
  fw: "0.1.0",
  ts: now - 2 * HOUR,
};

/** T2 — boîtier hors ligne (Last Will), pour tester l'affichage. */
export const mockStatusOffline: DeviceStatus = { online: false };

/** T3 — un état par niveau, pour tester les trois affichages. */
export const mockStates: Record<"green" | "orange" | "red", DeviceState> = {
  green: { ts: now - 40 * MINUTE, level: "green", source: "local", reasons: [] },
  orange: {
    ts: now - 5 * MINUTE,
    level: "orange",
    source: "local",
    reasons: ["hum_high"],
  },
  red: {
    ts: now - 1 * MINUTE,
    level: "red",
    source: "remote",
    reasons: ["storm"],
  },
};

/** T3 — état affiché par défaut. */
export const mockState: DeviceState = mockStates.green;

// T5 — les profils de seuils sont définis par activité dans src/constants/activities.ts.

// ---------------------------------------------------------------------------
// Alerte (T6)
// ---------------------------------------------------------------------------

/** T6 — alerte orage. */
export const mockAlert: Alert = {
  id: "a-0007",
  ts: now - 1 * MINUTE,
  type: "storm",
  level: "red",
  message: "Chute de pression de 2,1 hPa en 1 h",
  data: { press_drop_hpa: 2.1, window_min: 60 },
};

// ---------------------------------------------------------------------------
// Sortie en cours (T7, T8)
// ---------------------------------------------------------------------------

const CURRENT_SESSION_ID = "s-current";

/** T7 — début de la sortie en cours (il y a 42 min). */
export const mockSessionStart: SessionEvent = {
  event: "start",
  session_id: CURRENT_SESSION_ID,
  ts: now - 42 * MINUTE,
  activity: "run",
  lat: 48.8351,
  lon: 2.4392,
};

/** T8 — trace GPS de la sortie en cours (bois de Vincennes). */
export const mockPositions: Position[] = [
  [48.8351, 2.4392, 52],
  [48.8362, 2.4418, 54],
  [48.8378, 2.4431, 57],
  [48.8389, 2.4457, 55],
  [48.8381, 2.4489, 53],
  [48.8366, 2.4502, 51],
  [48.8354, 2.4531, 50],
  [48.8368, 2.4559, 52],
  [48.8387, 2.4571, 56],
  [48.8402, 2.4553, 58],
  [48.8419, 2.4512, 55],
].map(([lat, lon, alt_m], i, all) => ({
  session_id: CURRENT_SESSION_ID,
  ts: now - (all.length - 1 - i) * 4 * MINUTE,
  lat,
  lon,
  alt_m,
  acc_m: 8,
}));

// ---------------------------------------------------------------------------
// Historique (résumés construits côté back-end — voir types/history.ts)
// ---------------------------------------------------------------------------

export const mockHistory: SessionSummary[] = [
  {
    session_id: "s-004",
    activity: "run",
    place: "Bois de Vincennes",
    start_ts: now - 3 * DAY,
    end_ts: now - 3 * DAY + 42 * MINUTE,
    distance_km: 6.4,
    avg_temp_c: 18,
    max_level: "green",
    end_reason: "user",
  },
  {
    session_id: "s-003",
    activity: "hike",
    place: "Fontainebleau",
    start_ts: now - 5 * DAY,
    end_ts: now - 5 * DAY + 3 * HOUR + 5 * MINUTE,
    distance_km: 12,
    avg_temp_c: 14,
    max_level: "red",
    end_reason: "alert",
  },
  {
    session_id: "s-002",
    activity: "fishing",
    place: "Bords de Marne",
    start_ts: now - 7 * DAY,
    end_ts: now - 7 * DAY + 3 * HOUR + 10 * MINUTE,
    distance_km: 0.8,
    avg_temp_c: 11,
    max_level: "orange",
    end_reason: "user",
  },
  {
    session_id: "s-001",
    activity: "run",
    place: "Quais de Seine",
    start_ts: now - 9 * DAY,
    end_ts: now - 9 * DAY + 51 * MINUTE,
    distance_km: 8.6,
    avg_temp_c: 16,
    max_level: "green",
    end_reason: "user",
  },
];
