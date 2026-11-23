/**
 * Notifications LOCALES : déclenchées par l'app elle-même sur le téléphone.
 *
 * Elles fonctionnent dans Expo Go, mais seulement tant que l'app tourne.
 * Pour prévenir le sportif quand l'app est fermée, il faudra des notifications
 * PUSH envoyées par un serveur (development build + service côté back-end).
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

let configured = false;

/**
 * Demande l'autorisation à l'utilisateur (une seule fois, iOS l'exige) et
 * indique que les notifications doivent s'afficher même quand l'app est
 * au premier plan : c'est justement là qu'une alerte orage arrive.
 * @returns vrai si les notifications sont autorisées
 */
export async function setupNotifications(): Promise<boolean> {
  if (Platform.OS === "web") return false;

  if (!configured) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    configured = true;
  }

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** Affiche immédiatement une notification. Sans autorisation, ne fait rien. */
export async function notify(title: string, body: string): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: null, // null = tout de suite
    });
  } catch {
    // Pas d'autorisation ou plateforme non prise en charge : l'écran d'alerte suffit.
  }
}
