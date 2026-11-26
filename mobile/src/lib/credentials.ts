/**
 * Identifiants du compte MQTT de l'app (port WSS du broker sécurisé, D24).
 *
 * Sur téléphone, ils sont rangés dans le stockage CHIFFRÉ du système
 * (trousseau iOS, Keystore Android) via expo-secure-store, et jamais dans le
 * code ni dans une variable EXPO_PUBLIC_* (qui serait lisible dans l'app).
 * Dans un navigateur, ce stockage n'existe pas : ils restent dans le stockage
 * local du navigateur, moins protégé (limite assumée, version web = démo).
 */
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { loadJson, saveJson } from "@/lib/storage";

export type Credentials = { username: string; password: string };

const KEY = "mqtt-credentials";

export async function loadCredentials(): Promise<Credentials | null> {
  try {
    if (Platform.OS === "web") return await loadJson<Credentials | null>(KEY, null);
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as Credentials) : null;
  } catch {
    return null;
  }
}

export async function saveCredentials(credentials: Credentials | null): Promise<void> {
  if (Platform.OS === "web") return saveJson(KEY, credentials);
  if (credentials === null) await SecureStore.deleteItemAsync(KEY);
  else await SecureStore.setItemAsync(KEY, JSON.stringify(credentials));
}
