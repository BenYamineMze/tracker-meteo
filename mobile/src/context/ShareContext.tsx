import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import { averageSpeedKmh, homeEstimate } from "@/lib/geo";
import { generateShareCode } from "@/lib/share";
import { loadJson, saveJson } from "@/lib/storage";
import type { Position } from "@/types/mqtt";
import type { PositionPolicy, ShareAlert, SharedPosition, ShareStatus } from "@/types/share";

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
};

const ShareContext = createContext<ShareContextValue | null>(null);

/** Intervalle du « signe de vie » pendant une sortie (le contrat prévoit 30 s au plus). */
const HEARTBEAT_MS = 15_000;

const nowTs = () => Math.floor(Date.now() / 1000);

/** Nom par défaut, tant que l'utilisateur n'a pas indiqué le sien. */
const DEFAULT_NAME = "Sportif";

/**
 * Côté SPORTIF du suivi par les proches (décisions D13 à D15).
 *
 * Publie dans share/{code}/... un RÉSUMÉ de la situation, jamais les données
 * brutes du boîtier :
 *   - T9 `status` (retained) : à chaque changement et toutes les 15 s pendant une sortie ;
 *   - T10 `alert` : alerte orage relayée, SOS, « tout va bien ».
 */
export function ShareProvider({ children }: { children: ReactNode }) {
  const { connection, publish, clearRetained, deviceState, lastAlert } = useMqtt();
  const { session, positions, home } = useSession();

  const [code, setCode] = useState<string | null>(null);
  const [name, setNameState] = useState("");
  const [policy, setPolicyState] = useState<PositionPolicy>("alert");
  // Sortie pendant laquelle un SOS a été envoyé (le SOS rend la position visible, comme une alerte).
  const [sosSessionId, setSosSessionId] = useState<string | null>(null);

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

  /** Position à partager, selon le réglage choisi par l'utilisateur (D14). */
  const sharedPosition = (force = false): SharedPosition | null => {
    if (!last || policy === "never") return null;
    if (policy === "always" || alertActive || force) {
      return { lat: last.lat, lon: last.lon, acc_m: last.acc_m, ts: last.ts };
    }
    return null;
  };

  const displayName = name.trim() || DEFAULT_NAME;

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
  }, [connection, code, displayName, policy, session?.session_id, alertActive, deviceState?.level]);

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
      // En mode « en cas d'alerte », la position est jointe automatiquement.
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
      value={{ code, name, setName, policy, setPolicy, alertActive, regenerateCode, sendSos, sendOk }}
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
