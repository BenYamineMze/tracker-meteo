import { Stack } from "expo-router";

import { ActivityProvider } from "@/context/ActivityContext";

export default function RootLayout() {
  return (
    // Le contexte englobe toute l'app : tous les écrans connaissent l'activité choisie.
    <ActivityProvider>
      {/* Pas de barre de titre native : chaque écran dessine son propre en-tête. */}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        {/* L'alerte s'ouvre en plein écran, par-dessus les onglets. */}
        <Stack.Screen name="alerte" options={{ presentation: "fullScreenModal" }} />
      </Stack>
    </ActivityProvider>
  );
}
