import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import { averageSpeedKmh, homeEstimate, trackDistanceKm } from "@/lib/geo";
import { notify } from "@/lib/notifications";
import { correctedSeries, hasEnoughHistory, trendHpaPerHour } from "@/lib/pressure";
import { generateShareCode } from "@/lib/share";
import { canSharePosition } from "@/lib/sharePolicy";
import { loadJson, saveJson } from "@/lib/storage";
import type { Position } from "@/types/mqtt";
import type {
  PositionPolicy,
  ShareAlert,
  ShareAnswer,
  SharedPosition,
  ShareRequest,
  ShareStatus,
  ShareWeather,
} from "@/types/share";

type ShareContextValue = {
  /** Mon code de partage (null pendant le chargement au démarrage). */
  code: string | null;
  /** Prénom affiché chez mes proches. */
  name: string;
  setName: (name: string) => void;
  /** Qui voit ma position (D14). */
  policy: PositionPolicy;
  setPolicy: (policy: PositionPolicy) => void;
  /** Vrai si une alerte ou un SOS a eu lieu pendant la sortie en cours. */
  alertActive: boolean;
  /** Génère un nouveau code : tous ceux qui suivaient l'ancien perdent l'accès. */
  regenerateCode: () => void;
  /** Appel à l'aide : prévient immédiatement mes proches (T10). */
  sendSos: () => void;
  /** « Tout va bien » : message rassurant pour mes proches (T10). */
  sendOk: () => void;

  // --- Demandes de position des proches (T11, T12, D31) ---
  /** Demande en attente de ma réponse, ou null. */
  pendingRequest: ShareRequest | null;
  /** J'accepte : ma position est visible jusqu'à la fin de la sortie en cours. */
  acceptRequest: () => void;
  /** Je refuse : le proche est prévenu ; ses nouvelles demandes sont ignorées pendant 10 min. */
  refuseRequest: () => void;
  /** Vrai si j'ai accepté une demande pendant la sortie en cours. */
  positionGranted: boolean;
  /** J'arrête le partage accordé : retour à mon réglage habituel. */
  stopGrant: () => void;
};

const ShareContext = createContext<ShareContextValue | null>(null);

/** Intervalle du « signe de vie » pendant une sortie (le contrat prévoit 30 s au plus). */
const HEARTBEAT_MS = 15_000;

const nowTs = () => Math.floor(Date.now() / 1000);

/** Nom par défaut, si l'utilisateur n'a indiqué ni prénom ni compte. */
const DEFAULT_NAME = "Sportif";

/** Après un refus, les demandes du même proche sont ignorées pendant ce délai (anti-harcèlement). */
const REFUSAL_COOLDOWN_S = 10 * 60;
/** Une mesure du boîtier plus ancienne n'est plus montrée comme « météo sur place ». */
const WEATHER_MAX_AGE_S = 60;
/** Au-delà de ±1 hPa/h, la pression est considérée en baisse ou en hausse. */
const PRESS_TREND_HPA_H = 1;

/** « mze » → « Mze » : le nom du compte, présentable. */
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Côté SPORTIF du suivi par les proches (décisions D13 à D15).
 *
 * Publie dans share/{code}/... un RÉSUMÉ de la situation, jamais les données
 * brutes du boîtier :
 *   - T9 `status` (retained) : à chaque changement et toutes les 15 s pendant une sortie ;
 *   - T10 `alert` : alerte orage relayée, SOS, « tout va bien ».
 */
export function ShareProvider({ children }: { children: ReactNode }) {
  const {
    connection,
    publish,
    clearRetained,
    deviceState,
    lastAlert,
    telemetry,
    history,
    status: deviceStatus,
    username,
    setOwnShareCode,
    setShareRequestHandler,
  } = useMqtt();
  const { session, positions, home } = useSession();

  const [code, setCode] = useState<string | null>(null);
  const [name, setNameState] = useState("");
  const [policy, setPolicyState] = useState<PositionPolicy>("alert");
  // Sortie pendant laquelle un SOS a été envoyé (le SOS rend la position visible, comme une alerte).
  const [sosSessionId, setSosSessionId] = useState<string | null>(null);
  // Sortie pendant laquelle j'ai accepté une demande de position (D31).
  const [grantedSessionId, setGrantedSessionId] = useState<string | null>(null);
  const [pendingRequest, setPendingRequest] = useState<ShareRequest | null>(null);
  // Heure du dernier refus, par proche (prénom) : ses demandes sont ignorées un moment.
  const refusedAtRef = useRef<Record<string, number>>({});

  // Réglages enregistrés sur le téléphone. Le code est créé une seule fois, au premier lancement.
  useEffect(() => {
    loadJson<string | null>("shareCode", null).then((saved) => {
      if (saved) {
        setCode(saved);
      } else {
        const fresh = generateShareCode();
        saveJson("shareCode", fresh);
        setCode(fresh);
      }
    });
    loadJson<string>("shareName", "").then(setNameState);
    loadJson<PositionPolicy>("sharePolicy", "alert").then(setPolicyState);
  }, []);

  // Une alerte (orage) ou un SOS pendant la sortie en cours ?
  const alertActive =
    session !== null &&
    ((lastAlert !== null && lastAlert.ts >= session.started_ts) || sosSessionId === session.session_id);

  const last: Position | undefined = positions[positions.length - 1];

  // Demande de position acceptée pour CETTE sortie : elle prime sur le réglage « jamais »
  // ou « en cas d'alerte », jusqu'à la fin de la sortie (D31).
  const positionGranted = session !== null && grantedSessionId === session.session_id;

  /**
   * Position à partager, selon le réglage (D14) ou une demande acceptée (D31).
   * `alertNow` : une alerte ou un SOS part EN CE MOMENT (l'état `alertActive` ne sera
   * à jour qu'au prochain rendu). Il compte comme une alerte, mais ne passe jamais
   * avant le réglage « jamais » (D44).
   */
  const sharedPosition = (alertNow = false): SharedPosition | null => {
    if (!last) return null;
    if (!canSharePosition({ policy, granted: positionGranted, alert: alertActive || alertNow })) return null;
    return { lat: last.lat, lon: last.lon, acc_m: last.acc_m, ts: last.ts };
  };

  // Le nom vu par mes proches : mon prénom s'il est renseigné, sinon le nom de mon compte.
  const displayName = name.trim() || (username ? capitalize(username) : DEFAULT_NAME);

  /** Météo sur place (D31) : dernière mesure du boîtier, si elle est récente. */
  const weather = (): ShareWeather | null => {
    if (telemetry === null || nowTs() - telemetry.ts > WEATHER_MAX_AGE_S) return null;
    const series = correctedSeries(history, positions);
    let pressTrend: ShareWeather["press_trend"] = null;
    if (hasEnoughHistory(series)) {
      const trend = trendHpaPerHour(series);
      pressTrend = trend <= -PRESS_TREND_HPA_H ? "falling" : trend >= PRESS_TREND_HPA_H ? "rising" : "stable";
    }
    return { temp_c: telemetry.temp_c, hum_pct: Math.round(telemetry.hum_pct), press_trend: pressTrend };
  };

  /** Construit le statut partagé (T9) à partir de la situation actuelle. */
  const buildStatus = (): ShareStatus => {
    if (session === null) return { ts: nowTs(), name: displayName, active: false };
    const homeInfo = last && home ? homeEstimate(last, home, session.activity, averageSpeedKmh(positions)) : null;
    return {
      ts: nowTs(),
      name: displayName,
      active: true,
      session_id: session.session_id,
      activity: session.activity,
      started_ts: session.started_ts,
      expected_return_ts: session.expected_return_ts,
      // Couleur réelle du boîtier : elle tient compte du profil d'activité ET d'une alerte orage.
      level: deviceState?.level ?? "green",
      reasons: deviceState?.reasons ?? [],
      home: homeInfo,
      position: sharedPosition(),
      position_policy: policy,
      weather: weather(),
      distance_km: Math.round(trackDistanceKm(positions) * 100) / 100,
      speed_kmh: averageSpeedKmh(positions),
      device_online: deviceStatus?.online === true,
      position_granted: positionGranted,
    };
  };

  const publishStatus = () => {
    if (code === null) return;
    // Retained : un proche qui ouvre l'app voit tout de suite la situation actuelle.
    publish(`share/${code}/status`, buildStatus(), { qos: 1, retain: true });
  };

  // Le minuteur garde toujours la DERNIÈRE version de publishStatus (sinon il publierait un état périmé).
  const publishStatusRef = useRef(publishStatus);
  useEffect(() => {
    publishStatusRef.current = publishStatus;
  });

  // Publication à chaque changement important.
  //
  // Garde-fou (D18) : la même personne peut ouvrir l'app sur plusieurs appareils.
  // Un appareil SANS sortie en cours ne doit pas écraser, à chaque connexion, le
  // statut publié par celui qui mène la sortie. Il ne publie « pas de sortie »
  // que si une sortie vient de se terminer ici, ou après une action de
  // l'utilisateur ici (nouveau prénom, nouveau réglage, nouveau code).
  const publishedSessionRef = useRef<string | null>(null);
  const userChangedRef = useRef(false);
  useEffect(() => {
    if (connection !== "connected") return;
    if (session !== null) {
      publishStatusRef.current();
      publishedSessionRef.current = session.session_id;
    } else if (publishedSessionRef.current !== null || userChangedRef.current) {
      publishStatusRef.current();
      publishedSessionRef.current = null;
      userChangedRef.current = false;
    }
    // On réagit à l'identifiant de la sortie (début, fin) et non à l'objet complet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, code, displayName, policy, session?.session_id, alertActive, deviceState?.level, positionGranted]);

  // « Signe de vie » pendant une sortie : le proche voit que les nouvelles sont récentes.
  useEffect(() => {
    if (session === null) return;
    const id = setInterval(() => publishStatusRef.current(), HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [session]);

  const publishShareAlert = (alert: ShareAlert) => {
    if (code === null) return;
    // QoS 1, pas retained : un SOS d'hier ne doit pas réapparaître demain.
    publish(`share/${code}/alert`, alert, { qos: 1, retain: false });
  };

  // Relais des alertes orage aux proches, une seule fois par alerte.
  const relayedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (session === null || lastAlert === null || lastAlert.ts < session.started_ts) return;
    if (relayedRef.current.has(lastAlert.id)) return;
    relayedRef.current.add(lastAlert.id);
    publishShareAlert({
      id: `s${lastAlert.id}`,
      ts: lastAlert.ts,
      type: "storm",
      level: lastAlert.level,
      message: `${displayName} : orage probable. ${lastAlert.message}.`,
      // En mode « en cas d'alerte », la position est jointe automatiquement ; jamais en mode « jamais ».
      position: sharedPosition(true),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastAlert, session]);

  const sendSos = () => {
    if (session === null) return;
    setSosSessionId(session.session_id);
    const ts = nowTs();
    publishShareAlert({
      id: `sos-${ts}`,
      ts,
      type: "sos",
      level: "red",
      message: `${displayName} a déclenché un SOS`,
      position: sharedPosition(true),
    });
  };

  const sendOk = () => {
    const ts = nowTs();
    publishShareAlert({
      id: `ok-${ts}`,
      ts,
      type: "ok",
      level: "green",
      message: `${displayName} : tout va bien`,
      position: sharedPosition(),
    });
  };

  // ---------------------------------------------------------------------------
  // Demandes de position des proches (T11, T12, D31)
  // ---------------------------------------------------------------------------

  // J'écoute les demandes adressées à mon code.
  useEffect(() => {
    setOwnShareCode(code);
  }, [code, setOwnShareCode]);

  const answer = (request: ShareRequest, result: ShareAnswer["result"]) => {
    if (code === null) return;
    // QoS 1, pas retained : la réponse ne concerne que cette demande.
    publish(`share/${code}/answer`, { request_id: request.id, ts: nowTs(), result }, { qos: 1, retain: false });
  };

  /** Une demande arrive (déjà validée par MqttContext) : je décide quoi en faire. */
  const handleRequest = (request: ShareRequest) => {
    // Pas de sortie : il n'y a aucune position à montrer, je le dis sans déranger l'utilisateur.
    if (session === null) {
      answer(request, "no_session");
      return;
    }
    // Déjà accepté pour cette sortie : le proche voit déjà la position.
    if (positionGranted) {
      answer(request, "accepted");
      return;
    }
    // Refusé il y a peu, ou une demande attend déjà ma réponse : j'ignore (anti-harcèlement).
    const refusedAt = refusedAtRef.current[request.from] ?? 0;
    if (nowTs() - refusedAt < REFUSAL_COOLDOWN_S || pendingRequest !== null) return;
    setPendingRequest(request);
    notify("Demande de position", `${request.from} demande à voir ta position.`);
  };

  // MqttContext appelle toujours la DERNIÈRE version de handleRequest (elle lit l'état actuel).
  const handleRequestRef = useRef(handleRequest);
  useEffect(() => {
    handleRequestRef.current = handleRequest;
  });
  useEffect(() => {
    setShareRequestHandler((request) => handleRequestRef.current(request));
    return () => setShareRequestHandler(null);
  }, [setShareRequestHandler]);

  const acceptRequest = () => {
    if (pendingRequest === null) return;
    if (session === null) {
      answer(pendingRequest, "no_session");
    } else {
      setGrantedSessionId(session.session_id);
      answer(pendingRequest, "accepted");
    }
    setPendingRequest(null);
  };

  const refuseRequest = () => {
    if (pendingRequest === null) return;
    refusedAtRef.current[pendingRequest.from] = nowTs();
    answer(pendingRequest, "refused");
    setPendingRequest(null);
  };

  const stopGrant = () => {
    userChangedRef.current = true;
    setGrantedSessionId(null);
  };

  const regenerateCode = () => {
    // On efface le statut retained de l'ancien code : l'ancien lien n'affiche plus rien.
    if (code !== null) clearRetained(`share/${code}/status`);
    const fresh = generateShareCode();
    saveJson("shareCode", fresh);
    userChangedRef.current = true;
    setCode(fresh);
  };

  const setName = (value: string) => {
    userChangedRef.current = true;
    setNameState(value);
    saveJson("shareName", value);
  };

  const setPolicy = (value: PositionPolicy) => {
    userChangedRef.current = true;
    setPolicyState(value);
    saveJson("sharePolicy", value);
  };

  return (
    <ShareContext.Provider
      value={{
        code,
        name,
        setName,
        policy,
        setPolicy,
        alertActive,
        regenerateCode,
        sendSos,
        sendOk,
        pendingRequest,
        acceptRequest,
        refuseRequest,
        positionGranted,
        stopGrant,
      }}
    >
      {children}
    </ShareContext.Provider>
  );
}

/** Lit mes réglages de partage. À utiliser sous `ShareProvider`. */
export function useShare(): ShareContextValue {
  const value = useContext(ShareContext);
  if (value === null) {
    throw new Error("useShare doit être utilisé à l'intérieur de <ShareProvider>");
  }
  return value;
}
