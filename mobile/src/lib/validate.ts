/**
 * Vérification des messages MQTT reçus.
 *
 * TypeScript ne vérifie rien à l'exécution : un message reçu du réseau peut
 * avoir n'importe quelle forme (bug du boîtier, ancien format, ou message
 * malveillant tant que le broker est ouvert à tous). Chaque message est donc
 * contrôlé avant d'être affiché ; s'il ne respecte pas le contrat, il est ignoré.
 *
 * Ces fonctions sont des « type guards » : si elles renvoient `true`,
 * TypeScript sait ensuite que la valeur a le bon type.
 */
import type { Alert, DeviceState, DeviceStatus, LevelReason, SafetyLevel, Telemetry } from "@/types/mqtt";

const LEVELS: SafetyLevel[] = ["green", "orange", "red"];
const REASONS: LevelReason[] = ["temp_low", "temp_high", "hum_high", "storm"];

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isLevel(value: unknown): value is SafetyLevel {
  return LEVELS.includes(value as SafetyLevel);
}

/** T1 — mesures, avec des bornes physiques plausibles. */
export function isTelemetry(value: unknown): value is Telemetry {
  return (
    isObject(value) &&
    isNumber(value.ts) &&
    isNumber(value.temp_c) &&
    value.temp_c > -60 &&
    value.temp_c < 70 &&
    isNumber(value.hum_pct) &&
    value.hum_pct >= 0 &&
    value.hum_pct <= 100 &&
    isNumber(value.press_hpa) &&
    value.press_hpa > 800 &&
    value.press_hpa < 1100
  );
}

/** T2 — en ligne (avec version et heure) ou hors ligne (Last Will). */
export function isDeviceStatus(value: unknown): value is DeviceStatus {
  if (!isObject(value)) return false;
  if (value.online === false) return true;
  return value.online === true && typeof value.fw === "string" && isNumber(value.ts);
}

/** T3 — couleur des LEDs. */
export function isDeviceState(value: unknown): value is DeviceState {
  return (
    isObject(value) &&
    isNumber(value.ts) &&
    isLevel(value.level) &&
    (value.source === "local" || value.source === "remote") &&
    Array.isArray(value.reasons) &&
    value.reasons.every((reason) => REASONS.includes(reason as LevelReason))
  );
}

/** T6 — alerte. */
export function isAlert(value: unknown): value is Alert {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    isNumber(value.ts) &&
    value.type === "storm" &&
    isLevel(value.level) &&
    typeof value.message === "string" &&
    isObject(value.data) &&
    isNumber(value.data.press_drop_hpa) &&
    isNumber(value.data.window_min)
  );
}

/** Décode un message reçu : JSON valide ou `undefined`. Un message vide (retained effacé) donne `undefined`. */
export function parseJson(payload: string): unknown {
  if (payload.length === 0) return undefined;
  try {
    return JSON.parse(payload);
  } catch {
    return undefined;
  }
}
