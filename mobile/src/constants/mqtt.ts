import Constants from "expo-constants";
import { Platform } from "react-native";

/** Identifiant du boîtier appairé (plus tard : choisi dans les réglages). */
export const DEVICE_ID = "box-01";

/**
 * Port du broker sécurisé réservé aux apps : MQTT sur WebSocket chiffré (WSS),
 * avec identifiant et mot de passe (backend/secure/mosquitto/mosquitto.conf, D24).
 * Le certificat du broker est signé par la CA du lab : le téléphone doit lui
 * faire confiance (profil installé), sinon la connexion est refusée.
 */
const WSS_PORT = 9443;

/** Topics du contrat MQTT (docs/architecture.md) pour un boîtier donné. */
export function topicsFor(deviceId: string) {
  const base = `devices/${deviceId}`;
  return {
    /** Tous les topics du boîtier, pour un seul abonnement. */
    all: `${base}/#`,
    telemetry: `${base}/telemetry`, // T1
    status: `${base}/status`, // T2
    state: `${base}/state`, // T3
    cmd: `${base}/cmd`, // T4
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
 * ex. « 172.20.10.2:8081 ») : le broker tourne sur la même machine, donc
 * je réutilise cette adresse avec le port 9443, en WSS.
 *
 * On peut forcer une adresse avec la variable EXPO_PUBLIC_BROKER_URL
 * (par exemple dans un fichier mobile/.env.local) ; par exemple
 * ws://<IP du Mac>:9001 pour revenir au broker de développement non sécurisé.
 */
export function getBrokerUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_BROKER_URL;
  if (fromEnv) return fromEnv;

  // Version web : le navigateur tourne sur le Mac lui-même.
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `wss://${window.location.hostname}:${WSS_PORT}`;
  }

  // Expo Go (développement) : « 192.168.1.20:8081 » → « 192.168.1.20 »
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  if (host) return `wss://${host}:${WSS_PORT}`;

  // App installée (iPhone par Xcode, Android / Play Store) : pas de serveur Expo,
  // l'adresse a été écrite dans l'app à la construction (app.config.js, D33).
  const serverHost = Constants.expoConfig?.extra?.serverHost;
  if (typeof serverHost === "string" && serverHost !== "") return `wss://${serverHost}:${WSS_PORT}`;

  return `wss://localhost:${WSS_PORT}`;
}
