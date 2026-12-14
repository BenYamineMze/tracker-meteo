import { SplashScreen, Stack } from "expo-router";
import { useEffect } from "react";

import { ShareRequestPrompt } from "@/components/ShareRequestPrompt";
import { StormWatch } from "@/components/StormWatch";
import { ThresholdsSync } from "@/components/ThresholdsSync";
import { ActivityProvider } from "@/context/ActivityContext";
import { FollowProvider } from "@/context/FollowContext";
import { MqttProvider } from "@/context/MqttContext";
import { SessionProvider } from "@/context/SessionContext";
import { ShareProvider } from "@/context/ShareContext";

export default function RootLayout() {
  // Je masque moi-même l'écran de lancement : expo-router le fait aussi, mais sa demande peut
  // être annulée s'il se recharge au même moment, et l'app resterait sur l'écran bleu.
  useEffect(() => {
    SplashScreen.hide();
  }, []);

  return (
    // Les contextes englobent toute l'app. L'ordre compte : chacun peut utiliser
    // ceux qui l'entourent (la sortie a besoin de MQTT ; le partage a besoin de la sortie).
    <ActivityProvider>
      <MqttProvider>
        <SessionProvider>
          {/* Ce que je partage avec mes proches (T9, T10). */}
          <ShareProvider>
            {/* Les personnes que je suis. */}
            <FollowProvider>
              {/* Envoie au boîtier le profil de l'activité choisie (T5). */}
              <ThresholdsSync />
              {/* Surveille la pression et déclenche l'alerte orage (T6 + T4). */}
              <StormWatch />
              {/* Demande de position d'un proche : fenêtre par-dessus tous les écrans (T11, D31). */}
              <ShareRequestPrompt />

              {/* Pas de barre de titre native : chaque écran dessine son propre en-tête. */}
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="(tabs)" />
                {/* Préparation d'une sortie : feuille qui monte du bas de l'écran. */}
                <Stack.Screen name="demarrer" options={{ presentation: "modal" }} />
                {/* L'alerte s'ouvre en plein écran, par-dessus les onglets. */}
                <Stack.Screen name="alerte" options={{ presentation: "fullScreenModal" }} />
                {/* Écran à la maison, ouvert depuis un lien de suivi. */}
                <Stack.Screen name="suivre/[code]" />
                {/* Détail d'une sortie, ouvert depuis l'Historique. */}
                <Stack.Screen name="sorties/[id]" />
              </Stack>
            </FollowProvider>
          </ShareProvider>
        </SessionProvider>
      </MqttProvider>
    </ActivityProvider>
  );
}
