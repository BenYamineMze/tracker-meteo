import Constants from "expo-constants";
import { Platform } from "react-native";

/** Identifiant du boîtier appairé (plus tard : choisi dans les réglages). */
export const DEVICE_ID = "box-01";

/** Port WebSocket du broker (voir backend/config/mosquitto.conf). */
const WS_PORT = 9001;

/** Topics du contrat MQTT (docs/architecture.md) pour un boîtier donné. */
export function topicsFor(deviceId: string) {
  const base = `tracker/${deviceId}`;
  return {
    /** Tous les topics du boîtier, pour un seul abonnement. */
    all: `${base}/#`,
    telemetry: `${base}/telemetry`, // T1
    status: `${base}/status`, // T2
    state: `${base}/state`, // T3
    cmdLed: `${base}/cmd/led`, // T4
    thresholds: `${base}/config/thresholds`, // T5
    alert: `${base}/alert`, // T6
    session: `${base}/session`, // T7
    position: `${base}/position`, // T8
  };
}

/**
 * Adresse du broker vue depuis l'app.
 *
 * Sur le téléphone, « localhost » désigne le téléphone lui-même, pas le Mac.
 * En développement, Expo connaît l'adresse du Mac (celle du serveur Metro,
 * ex. « 192.168.1.20:8081 ») : le broker tourne sur la même machine, donc
 * je réutilise cette adresse avec le port 9001.
 *
 * On peut forcer une adresse avec la variable EXPO_PUBLIC_BROKER_URL
 * (par exemple dans un fichier mobile/.env.local).
 */
export function getBrokerUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_BROKER_URL;
  if (fromEnv) return fromEnv;

  // Version web : le navigateur tourne sur le Mac lui-même.
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `ws://${window.location.hostname}:${WS_PORT}`;
  }

  // « 192.168.1.20:8081 » → « 192.168.1.20 »
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  if (host) return `ws://${host}:${WS_PORT}`;

  return `ws://localhost:${WS_PORT}`;
}
