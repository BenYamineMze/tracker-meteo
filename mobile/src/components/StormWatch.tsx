import { router } from "expo-router";
import { useEffect, useRef } from "react";

import { DEVICE_ID, topicsFor } from "@/constants/mqtt";
import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import { notify, setupNotifications } from "@/lib/notifications";
import { analyzePressure } from "@/lib/pressure";
import type { Alert, LedCommand } from "@/types/mqtt";

/**
 * Délai minimal entre deux alertes orage, en secondes. Tant que l'orage dure,
 * la tendance reste rouge à chaque nouvelle mesure : sans ce délai, l'app
 * enverrait une alerte toutes les 5 secondes.
 */
export const ALERT_COOLDOWN_S = 10 * 60;

/** Durée pendant laquelle le boîtier reste forcé au rouge après une alerte (T4). */
const RED_COMMAND_DURATION_S = 30 * 60;

/**
 * Surveillance d'orage (décision D7, partie « app »).
 *
 * Composant sans affichage, placé à la racine de l'app : il tourne quel que
 * soit l'écran ouvert. À chaque nouvelle mesure, il analyse la tendance de
 * pression. Si le risque d'orage devient rouge :
 *   1. il publie une alerte (T6), gardée dans l'historique par le back-end ;
 *   2. il force les LEDs du boîtier au rouge pendant 30 min (T4) ;
 *   3. il affiche une notification sur le téléphone ;
 *   4. il ouvre l'écran d'alerte en plein écran.
 */
export function StormWatch() {
  const { connection, history, lastAlert, publish, raiseAlert } = useMqtt();
  const { positions, session } = useSession();
  // Heure de la dernière alerte émise par CE téléphone (garde-fou si le broker est lent).
  const lastRaisedRef = useRef(0);

  // Demande l'autorisation d'envoyer des notifications dès le lancement de l'app.
  useEffect(() => {
    setupNotifications();
  }, []);

  useEffect(() => {
    // Garde-fou (D18) : seul l'appareil qui mène la sortie surveille l'orage.
    // Sinon, la tablette d'un proche déclencherait elle aussi des alertes et des
    // commandes pour un boîtier qui n'est pas le sien.
    if (connection !== "connected" || session === null) return;

    // Pendant une sortie, la pression est corrigée de l'altitude GPS : une montée
    // ne déclenche pas de fausse alerte. Hors sortie, on garde la pression brute.
    const pressure = analyzePressure(history, positions);
    if (pressure.level !== "red") return;

    // Anti-répétition : on tient compte de la dernière alerte connue, qu'elle vienne
    // de ce téléphone ou d'un autre (elle arrive alors par le broker, T6).
    const now = Date.now() / 1000;
    const lastTs = Math.max(lastRaisedRef.current, lastAlert?.ts ?? 0);
    if (now - lastTs < ALERT_COOLDOWN_S) return;
    lastRaisedRef.current = now;

    const ts = Math.floor(now);
    const drop = pressure.dropHpa.toFixed(1).replace(".", ",");
    const alert: Alert = {
      id: `a-${ts}`,
      ts,
      type: "storm",
      level: "red",
      message: `Chute de pression de ${drop} hPa en ${Math.max(pressure.windowMin, 1)} min`,
      data: { press_drop_hpa: Math.round(pressure.dropHpa * 10) / 10, window_min: pressure.windowMin },
    };
    raiseAlert(alert);

    const command: LedCommand = {
      id: `c-${ts}`,
      level: "red",
      reason: "storm",
      duration_s: RED_COMMAND_DURATION_S,
    };
    // QoS 1, pas retained : une commande rejouée plus tard serait dangereuse.
    publish(topicsFor(DEVICE_ID).cmdLed, command, { qos: 1, retain: false });

    notify("Orage probable", `${alert.message}. Mets-toi à l'abri.`);
    router.push("/alerte");
    // On ne réagit qu'aux nouvelles mesures ; les autres valeurs sont lues au passage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history]);

  return null;
}
