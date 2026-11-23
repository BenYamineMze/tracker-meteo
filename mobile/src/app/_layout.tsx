import { Stack } from "expo-router";

import { StormWatch } from "@/components/StormWatch";
import { ThresholdsSync } from "@/components/ThresholdsSync";
import { ActivityProvider } from "@/context/ActivityContext";
import { MqttProvider } from "@/context/MqttContext";
import { SessionProvider } from "@/context/SessionContext";

export default function RootLayout() {
  return (
    // Les contextes englobent toute l'app. L'ordre compte : la sortie (Session)
    // a besoin de l'activité choisie et de la connexion MQTT pour publier.
    <ActivityProvider>
      <MqttProvider>
        <SessionProvider>
          {/* Envoie au boîtier le profil de l'activité choisie (T5). */}
          <ThresholdsSync />
          {/* Surveille la pression et déclenche l'alerte orage (T6 + T4). */}
          <StormWatch />

          {/* Pas de barre de titre native : chaque écran dessine son propre en-tête. */}
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            {/* Préparation d'une sortie : feuille qui monte du bas de l'écran. */}
            <Stack.Screen name="demarrer" options={{ presentation: "modal" }} />
            {/* L'alerte s'ouvre en plein écran, par-dessus les onglets. */}
            <Stack.Screen name="alerte" options={{ presentation: "fullScreenModal" }} />
          </Stack>
        </SessionProvider>
      </MqttProvider>
    </ActivityProvider>
  );
}
