import { Stack } from "expo-router";

import { StormWatch } from "@/components/StormWatch";
import { ThresholdsSync } from "@/components/ThresholdsSync";
import { ActivityProvider } from "@/context/ActivityContext";
import { MqttProvider } from "@/context/MqttContext";

export default function RootLayout() {
  return (
    // Les contextes englobent toute l'app : tous les écrans connaissent
    // l'activité choisie et reçoivent les messages MQTT.
    <ActivityProvider>
      <MqttProvider>
        {/* Envoie au boîtier le profil de l'activité choisie (T5). */}
        <ThresholdsSync />
        {/* Surveille la pression et déclenche l'alerte orage (T6 + T4). */}
        <StormWatch />

        {/* Pas de barre de titre native : chaque écran dessine son propre en-tête. */}
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          {/* L'alerte s'ouvre en plein écran, par-dessus les onglets. */}
          <Stack.Screen name="alerte" options={{ presentation: "fullScreenModal" }} />
        </Stack>
      </MqttProvider>
    </ActivityProvider>
  );
}
