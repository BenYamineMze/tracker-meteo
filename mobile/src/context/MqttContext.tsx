import mqtt, { type MqttClient } from "mqtt";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { DEVICE_ID, getBrokerUrl, topicsFor } from "@/constants/mqtt";
import {
  isAlert,
  isDeviceState,
  isDeviceStatus,
  isShareAlert,
  isShareStatus,
  isTelemetry,
  parseJson,
} from "@/lib/validate";
import type { Alert, DeviceState, DeviceStatus, Telemetry } from "@/types/mqtt";
import type { ShareAlert, ShareStatus } from "@/types/share";

/** État de la connexion de l'APP au broker (à ne pas confondre avec celle du boîtier, T2). */
export type Connection = "connecting" | "connected" | "offline";

type PublishOptions = { qos: 0 | 1; retain: boolean };

type MqttContextValue = {
  brokerUrl: string;
  connection: Connection;
  /** Dernière mesure reçue (T1), ou null tant que rien n'est arrivé. */
  telemetry: Telemetry | null;
  /** Mesures de la dernière heure, pour la tendance de pression. */
  history: Telemetry[];
  /** Boîtier en ligne / hors ligne (T2). */
  status: DeviceStatus | null;
  /** Couleur des LEDs du boîtier (T3). */
  deviceState: DeviceState | null;
  /** Dernière alerte reçue (T6). */
  lastAlert: Alert | null;
  /** Publie un objet en JSON. Ignoré si l'app n'est pas connectée. */
  publish: (topic: string, data: unknown, options: PublishOptions) => void;
  /** Efface le message retained d'un topic (publication vide en retained). */
  clearRetained: (topic: string) => void;
  /**
   * Déclare une alerte émise par l'app : elle est publiée (T6) ET retenue tout
   * de suite comme dernière alerte, sans attendre qu'elle revienne du broker.
   */
  raiseAlert: (alert: Alert) => void;

  // --- Espace de partage (mode proche) ---
  /** Codes des personnes suivies : l'app s'abonne à share/{code}/# pour chacun. */
  setFollowedCodes: (codes: string[]) => void;
  /** Dernier statut reçu (T9) pour chaque code suivi. */
  shareStatuses: Record<string, ShareStatus>;
  /** Dernière alerte reçue (T10) pour chaque code suivi. */
  shareAlerts: Record<string, ShareAlert>;
};

const MqttContext = createContext<MqttContextValue | null>(null);

/** Durée d'historique gardée en mémoire pour la tendance de pression. */
const HISTORY_S = 60 * 60;

/**
 * Connexion MQTT de l'app, partagée par tous les écrans.
 *
 * L'app se connecte au broker en WebSocket (port 9001), s'abonne à tous les
 * topics du boîtier et garde en mémoire le dernier message de chaque type.
 * Les écrans lisent ces valeurs avec `useMqtt()` et se redessinent à chaque
 * nouveau message.
 */
export function MqttProvider({ children }: { children: ReactNode }) {
  const [brokerUrl] = useState(getBrokerUrl);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [history, setHistory] = useState<Telemetry[]>([]);
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [deviceState, setDeviceState] = useState<DeviceState | null>(null);
  const [lastAlert, setLastAlert] = useState<Alert | null>(null);
  const [followedCodes, setFollowedCodes] = useState<string[]>([]);
  const [shareStatuses, setShareStatuses] = useState<Record<string, ShareStatus>>({});
  const [shareAlerts, setShareAlerts] = useState<Record<string, ShareAlert>>({});

  // Le client n'est pas un état affiché : un ref le garde entre deux rendus sans en provoquer.
  const clientRef = useRef<MqttClient | null>(null);
  // Codes de partage auxquels on est actuellement abonné.
  const subscribedCodesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const topics = topicsFor(DEVICE_ID);

    const client = mqtt.connect(brokerUrl, {
      // Identifiant unique : deux téléphones ne doivent pas se « voler » la connexion.
      clientId: `app-${Math.random().toString(16).slice(2, 10)}`,
      reconnectPeriod: 3000,
      connectTimeout: 5000,
      keepalive: 30,
      clean: true,
    });
    clientRef.current = client;

    client.on("connect", () => {
      // Session « propre » (clean: true) : à chaque reconnexion, le broker a oublié
      // nos abonnements. On vide la liste pour que l'effet plus bas les refasse.
      subscribedCodesRef.current = new Set();
      setConnection("connected");
      // Un seul abonnement pour tous les topics du boîtier. QoS 1 : on ne veut rater
      // ni un changement d'état ni une alerte. Les messages retained (status, state)
      // arrivent tout de suite : l'écran est rempli dès la connexion.
      client.subscribe(topics.all, { qos: 1 });
    });
    client.on("reconnect", () => setConnection("connecting"));
    client.on("offline", () => setConnection("offline"));
    client.on("error", () => setConnection("offline"));

    client.on("message", (topic, payload) => {
      // Statut partagé effacé (le sportif a changé de code) : on l'oublie aussi.
      if (payload.length === 0 && topic.startsWith("share/") && topic.endsWith("/status")) {
        const code = topic.split("/")[1];
        setShareStatuses(({ [code]: _removed, ...rest }) => rest);
        return;
      }

      const message = parseJson(payload.toString());
      if (message === undefined) return;

      // Chaque message est vérifié avant d'être utilisé (voir lib/validate.ts).
      if (topic === topics.telemetry && isTelemetry(message)) {
        setTelemetry(message);
        setHistory((previous) => [
          ...previous.filter((t) => t.ts > message.ts - HISTORY_S),
          message,
        ]);
      } else if (topic === topics.status && isDeviceStatus(message)) {
        setStatus(message);
      } else if (topic === topics.state && isDeviceState(message)) {
        setDeviceState(message);
      } else if (topic === topics.alert && isAlert(message)) {
        setLastAlert(message);
      } else if (topic.startsWith("share/")) {
        // Espace de partage : share/{code}/status ou share/{code}/alert (T9, T10).
        const [, code, flux] = topic.split("/");
        if (flux === "status" && isShareStatus(message)) {
          setShareStatuses((previous) => ({ ...previous, [code]: message }));
        } else if (flux === "alert" && isShareAlert(message)) {
          setShareAlerts((previous) => ({ ...previous, [code]: message }));
        }
      }
      // Les autres topics (cmd/led, config/thresholds, session, position) sont
      // publiés PAR l'app : elle les reçoit aussi mais n'a rien à en faire.
    });

    // Nettoyage : fermer la connexion quand l'app se ferme (ou au rechargement à chaud).
    return () => {
      client.end(true);
      clientRef.current = null;
    };
  }, [brokerUrl]);

  // Abonnements aux personnes suivies : on s'abonne aux nouveaux codes et on se
  // désabonne de ceux qui ont été retirés. Refait à chaque (re)connexion.
  useEffect(() => {
    const client = clientRef.current;
    if (!client || connection !== "connected") return;
    const subscribed = subscribedCodesRef.current;

    for (const code of followedCodes) {
      if (!subscribed.has(code)) {
        // QoS 1 : on ne veut pas rater un SOS. Le statut retained arrive aussitôt.
        client.subscribe(`share/${code}/#`, { qos: 1 });
        subscribed.add(code);
      }
    }
    for (const code of [...subscribed]) {
      if (!followedCodes.includes(code)) {
        client.unsubscribe(`share/${code}/#`);
        subscribed.delete(code);
      }
    }
  }, [connection, followedCodes]);

  const publish =(topic: string, data: unknown, options: PublishOptions) => {
    const client = clientRef.current;
    if (!client?.connected) return;
    client.publish(topic, JSON.stringify(data), options);
  };

  /** Efface le message retained d'un topic : par convention MQTT, on publie un message VIDE en retained. */
  const clearRetained = (topic: string) => {
    const client = clientRef.current;
    if (!client?.connected) return;
    client.publish(topic, "", { qos: 1, retain: true });
  };

  const raiseAlert = (alert: Alert) => {
    setLastAlert(alert);
    // QoS 1 : une alerte ne doit pas se perdre. Pas retained : rejouer une
    // vieille alerte à la connexion déclencherait une fausse alarme.
    publish(topicsFor(DEVICE_ID).alert, alert, { qos: 1, retain: false });
  };

  return (
    <MqttContext.Provider
      value={{
        brokerUrl,
        connection,
        telemetry,
        history,
        status,
        deviceState,
        lastAlert,
        publish,
        clearRetained,
        raiseAlert,
        setFollowedCodes,
        shareStatuses,
        shareAlerts,
      }}
    >
      {children}
    </MqttContext.Provider>
  );
}

/** Lit les données MQTT. À utiliser dans un écran sous `MqttProvider`. */
export function useMqtt(): MqttContextValue {
  const value = useContext(MqttContext);
  if (value === null) {
    throw new Error("useMqtt doit être utilisé à l'intérieur de <MqttProvider>");
  }
  return value;
}
