/**
 * Stockage local sur le téléphone (AsyncStorage) : réglages qui doivent
 * survivre à un redémarrage de l'app. Rien de ce qui est stocké ici ne quitte
 * le téléphone (c'est le cas de l'adresse de la maison, décision D14).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Préfixe commun, pour ne pas mélanger nos clés avec celles d'autres bibliothèques. */
const PREFIX = "tracker-meteo:";

/** Lit une valeur JSON, ou renvoie `fallback` si elle est absente ou illisible. */
export async function loadJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/** Enregistre une valeur en JSON. Une erreur de stockage n'arrête pas l'app. */
export async function saveJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Stockage indisponible (navigation privée…) : le réglage restera en mémoire.
  }
}
