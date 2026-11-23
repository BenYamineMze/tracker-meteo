import { useEffect } from "react";

import { DEVICE_ID, topicsFor } from "@/constants/mqtt";
import { useActivity } from "@/context/ActivityContext";
import { useMqtt } from "@/context/MqttContext";

/**
 * Envoie au boîtier le profil de seuils de l'activité choisie (T5, décision D9).
 *
 * Composant sans affichage : il réagit aux changements. Il publie quand
 * l'app se connecte, quand l'utilisateur change d'activité, ou quand il
 * modifie les seuils dans Réglages.
 *
 * Retained : si le boîtier redémarre, le broker lui renvoie aussitôt ce profil.
 */
export function ThresholdsSync() {
  const { activity, profiles } = useActivity();
  const { connection, publish } = useMqtt();
  const profile = profiles[activity];

  useEffect(() => {
    if (connection !== "connected") return;
    publish(topicsFor(DEVICE_ID).thresholds, profile, { qos: 1, retain: true });
    // `publish` change à chaque rendu : on ne réagit qu'à la connexion et au profil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, profile]);

  return null;
}
