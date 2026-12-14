import mqtt, { type MqttClient } from "mqtt";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { DEVICE_ID, getBrokerUrl, topicsFor } from "@/constants/mqtt";
import { loadCredentials, saveCredentials, type Credentials } from "@/lib/credentials";
import {
  isAlert,
  isDeviceState,
  isDeviceStatus,
  isShareAlert,
  isShareAnswer,
  isShareRequest,
  isShareStatus,
  isTelemetry,
  parseJson,
} from "@/lib/validate";
import type { Alert, DeviceState, DeviceStatus, Telemetry } from "@/types/mqtt";
import type { ShareAlert, ShareAnswer, ShareRequest, ShareStatus } from "@/types/share";

/** État de la connexion de l'APP au broker (à ne pas confondre avec celle du boîtier, T2). */
export type Connection = "connecting" | "connected" | "offline";

type PublishOptions = { qos: 0 | 1; retain: boolean };

type MqttContextValue = {
  brokerUrl: string;
  connection: Connection;
  /** Identifiant du compte utilisé (null : aucun compte enregistré sur cet appareil). */
  username: string | null;
  /** Enregistre un compte (stockage chiffré) et se (re)connecte ; null = se déconnecter. */
  setCredentials: (credentials: Credentials | null) => Promise<void>;
  /** Dernière erreur de connexion lisible (mot de passe refusé, certificat non reconnu…). */
  connectionError: string | null;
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
  /** Dernière réponse (T12) à une de mes demandes de position, pour chaque code suivi. */
  shareAnswers: Record<string, ShareAnswer>;

  // --- Mon propre partage (mode sportif) ---
  /** Mon code de partage : l'app écoute les demandes de position qui lui sont adressées (T11). */
  setOwnShareCode: (code: string | null) => void;
  /** Fonction appelée à chaque demande de position reçue (T11), déjà validée. */
  setShareRequestHandler: (handler: ((request: ShareRequest) => void) | null) => void;
};

const MqttContext = createContext<MqttContextValue | null>(null);

/** Durée d'historique gardée en mémoire pour la tendance de pression. */
const HISTORY_S = 60 * 60;

/**
 * Connexion MQTT de l'app, partagée par tous les écrans.
 *
 * L'app se connecte au broker sécurisé en WebSocket chiffré (WSS, port 9443),
 * avec le compte enregistré sur l'appareil (D24), s'abonne à tous les
 * topics du boîtier et garde en mémoire le dernier message de chaque type.
 * Les écrans lisent ces valeurs avec `useMqtt()` et se redessinent à chaque
 * nouveau message.
 */
/** Message affiché quand le broker ne répond pas, ou que son certificat est refusé. */
const UNREACHABLE =
  "Serveur injoignable. Vérifie ta connexion Internet. Avec le serveur du Mac, la CA du lab doit aussi être approuvée sur cet appareil.";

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
  const [shareAnswers, setShareAnswers] = useState<Record<string, ShareAnswer>>({});
  const [ownShareCode, setOwnShareCode] = useState<string | null>(null);
  // Qui traite les demandes de position : le contexte de partage (ShareContext).
  const requestHandlerRef = useRef<((request: ShareRequest) => void) | null>(null);
  // Mon code, lu par le gestionnaire de messages (créé une fois par connexion).
  const ownShareCodeRef = useRef<string | null>(null);
  useEffect(() => {
    ownShareCodeRef.current = ownShareCode;
  }, [ownShareCode]);
  // undefined : pas encore lus ; null : aucun compte enregistré sur cet appareil.
  const [credentials, setCredentialsState] = useState<Credentials | null | undefined>(undefined);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Identifiants rangés dans le stockage chiffré du téléphone : lus au démarrage.
  useEffect(() => {
    loadCredentials().then(setCredentialsState);
  }, []);

  // Le client n'est pas un état affiché : un ref le garde entre deux rendus sans en provoquer.
  const clientRef = useRef<MqttClient | null>(null);
  // Codes de partage auxquels on est actuellement abonné.
  const subscribedCodesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    // Sans compte, pas de connexion : le broker sécurisé refuse les anonymes (D24).
    if (!credentials) return;
    const topics = topicsFor(DEVICE_ID);

    const client = mqtt.connect(brokerUrl, {
      // Identifiant unique : deux téléphones ne doivent pas se « voler » la connexion.
      clientId: `app-${Math.random().toString(16).slice(2, 10)}`,
      // Le mot de passe voyage dans la connexion WSS, donc chiffré (TLS).
      username: credentials.username,
      password: credentials.password,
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
      setConnectionError(null);
      // Un seul abonnement pour tous les topics du boîtier. QoS 1 : on ne veut rater
      // ni un changement d'état ni une alerte. Les messages retained (status, state)
      // arrivent tout de suite : l'écran est rempli dès la connexion.
      client.subscribe(topics.all, { qos: 1 });
    });
    client.on("reconnect", () => setConnection("connecting"));
    client.on("offline", () => setConnection("offline"));
    // Dans un navigateur, un certificat refusé ne déclenche pas « error » : la connexion
    // se ferme, c'est tout. Si elle se ferme alors qu'on n'était pas connecté, j'explique
    // pourquoi (sans écraser un message plus précis, comme un mot de passe refusé).
    client.on("close", () => {
      if (!client.connected) setConnectionError((current) => current ?? UNREACHABLE);
    });
    client.on("error", (error: Error & { code?: number }) => {
      setConnection("offline");
      // Codes de refus du broker (CONNACK) : 4 = identifiant ou mot de passe incorrect,
      // 5 = non autorisé. Inutile d'insister : on arrête de réessayer.
      if (error.code === 4 || error.code === 5 || error.code === 134 || error.code === 135) {
        setConnectionError("Identifiant ou mot de passe refusé par le broker.");
        client.end(true);
      } else {
        setConnectionError(UNREACHABLE);
      }
    });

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
        } else if (flux === "answer" && isShareAnswer(message)) {
          setShareAnswers((previous) => ({ ...previous, [code]: message }));
        } else if (flux === "request" && code === ownShareCodeRef.current && isShareRequest(message)) {
          // Une demande adressée à MOI (T11). Celles des autres codes que je suis sont ignorées.
          requestHandlerRef.current?.(message);
        }
      }
      // Les autres topics (cmd, config/thresholds, session, position) sont
      // publiés PAR l'app : elle les reçoit aussi mais n'a rien à en faire.
    });

    // Nettoyage : fermer la connexion quand l'app se ferme (ou au rechargement à chaud).
    return () => {
      // Fermeture voulue (déconnexion, changement de compte) : je retire d'abord les
      // écouteurs, sinon « close » afficherait une fausse erreur de connexion.
      client.removeAllListeners();
      client.end(true);
      clientRef.current = null;
    };
  }, [brokerUrl, credentials]);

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

  // Mon code de partage : j'écoute les demandes de position qui me sont adressées (T11).
  const ownSubscribedRef = useRef<string | null>(null);
  useEffect(() => {
    const client = clientRef.current;
    if (!client || connection !== "connected") return;
    if (ownSubscribedRef.current !== null && ownSubscribedRef.current !== ownShareCode) {
      client.unsubscribe(`share/${ownSubscribedRef.current}/request`);
    }
    if (ownShareCode !== null) client.subscribe(`share/${ownShareCode}/request`, { qos: 1 });
    ownSubscribedRef.current = ownShareCode;
  }, [connection, ownShareCode]);

  const publish = (topic: string, data: unknown, options: PublishOptions) => {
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

  const setCredentials = async (value: Credentials | null) => {
    await saveCredentials(value);
    setConnection(value ? "connecting" : "offline");
    setConnectionError(null);
    setCredentialsState(value); // relance la connexion avec le nouveau compte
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
        // Sans compte enregistré, l'app n'est pas connectée, quoi qu'il arrive.
        connection: credentials ? connection : "offline",
        username: credentials?.username ?? null,
        setCredentials,
        connectionError,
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
        shareAnswers,
        setOwnShareCode,
        setShareRequestHandler: (handler) => {
          requestHandlerRef.current = handler;
        },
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
