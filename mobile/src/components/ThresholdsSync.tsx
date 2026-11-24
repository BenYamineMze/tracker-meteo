import { useEffect, useRef } from "react";

import { DEVICE_ID, topicsFor } from "@/constants/mqtt";
import { useActivity } from "@/context/ActivityContext";
import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";

/**
 * Envoie au boîtier le profil de seuils de l'activité choisie (T5, décision D9).
 *
 * Composant sans affichage : il réagit aux changements.
 *
 * Garde-fou (D18) : plusieurs appareils peuvent ouvrir l'app en même temps
 * (le téléphone du sportif, la tablette d'un proche…). Si chacun publiait son
 * profil à la connexion, le dernier arrivé imposerait le sien au boîtier.
 * On ne publie donc que si CET appareil pilote le boîtier :
 *   - l'utilisateur a changé d'activité ou de seuils sur cet appareil ;
 *   - ou une sortie est en cours sur cet appareil.
 *
 * Retained : si le boîtier redémarre, le broker lui renvoie aussitôt ce profil.
 */
export function ThresholdsSync() {
  const { activity, profiles } = useActivity();
  const { connection, publish } = useMqtt();
  const { session } = useSession();
  const profile = profiles[activity];

  // Profil au lancement de l'app : tant qu'il n'a pas changé, l'utilisateur n'a rien choisi ici.
  const initialProfileRef = useRef(profile);

  useEffect(() => {
    if (connection !== "connected") return;
    const chosenHere = profile !== initialProfileRef.current;
    if (!chosenHere && session === null) return;
    publish(topicsFor(DEVICE_ID).thresholds, profile, { qos: 1, retain: true });
    // `publish` change à chaque rendu : on ne réagit qu'à la connexion, au profil et à la sortie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, profile, session?.session_id]);

  return null;
}
