import Constants from "expo-constants";
import { Platform } from "react-native";

import { serverUrls } from "@/lib/server";

/** Identifiant du boîtier appairé (plus tard : choisi dans les réglages). */
export const DEVICE_ID = "box-01";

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
 * Serveur utilisé par l'app (D35) : un nom de domaine (VPS) ou une adresse IP (Mac).
 *
 *   1. EXPO_PUBLIC_SERVER_HOST, si elle est définie : pour forcer un serveur,
 *      ex. EXPO_PUBLIC_SERVER_HOST=vps125300.serveur-vps.net npx expo start
 *   2. Navigateur : le serveur qui a envoyé la page.
 *   3. Expo Go : le Mac (sur le téléphone, « localhost » désignerait le téléphone
 *      lui-même ; Expo connaît l'adresse du Mac, ex. « 172.20.10.2:8081 »).
 *   4. App installée : l'adresse écrite dans l'app à la construction (app.config.js).
 */
export function getServerHost(): string {
  const forced = process.env.EXPO_PUBLIC_SERVER_HOST;
  if (forced) return forced;
  if (Platform.OS === "web" && typeof window !== "undefined") return window.location.hostname;
  const fromExpo = Constants.expoConfig?.hostUri?.split(":")[0];
  if (fromExpo) return fromExpo;
  const fromBuild = Constants.expoConfig?.extra?.serverHost;
  return typeof fromBuild === "string" && fromBuild !== "" ? fromBuild : "localhost";
}

/**
 * Adresse du broker. EXPO_PUBLIC_BROKER_URL permet d'en forcer une autre (par exemple
 * ws://<IP du Mac>:9001, le broker de développement non sécurisé).
 */
export function getBrokerUrl(): string {
  return process.env.EXPO_PUBLIC_BROKER_URL || serverUrls(getServerHost()).broker;
}
