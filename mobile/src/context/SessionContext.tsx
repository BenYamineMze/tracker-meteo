import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { DEVICE_ID, topicsFor } from "@/constants/mqtt";
import { useActivity } from "@/context/ActivityContext";
import { useMqtt } from "@/context/MqttContext";
import { formatTime } from "@/lib/format";
import { clearOuting, isResumable, loadOuting, saveOuting } from "@/lib/activeOuting";
import { MAX_ACCURACY_M, trackDistanceKm, type LatLon } from "@/lib/geo";
import { outingGuard } from "@/lib/outingGuard";
import { getCurrentFix, startTracking, type Fix, type LocationMode, type StopTracking } from "@/lib/location";
import { worstLevel } from "@/lib/safety";
import { loadJson, saveJson } from "@/lib/storage";
import type { SessionSummary } from "@/types/history";
import type { Activity, Position, SafetyLevel, SessionEvent } from "@/types/mqtt";

/** Sortie en cours. */
export type ActiveSession = {
  session_id: string;
  activity: Activity;
  started_ts: number;
  /** Heure de retour prévue (secondes Unix), ou null. */
  expected_return_ts: number | null;
};

type SessionContextValue = {
  /** Sortie en cours, ou null. */
  session: ActiveSession | null;
  /** Points de la sortie en cours (déjà filtrés : précision suffisante). */
  positions: Position[];
  /**
   * Dernier point reçu du GPS, MÊME s'il était trop imprécis pour être gardé.
   * Sert à expliquer à l'utilisateur pourquoi la trace ne se dessine pas.
   */
  lastFix: Fix | null;
  /** Durée de l'interruption (s), si la sortie en cours a été reprise après une fermeture de l'app. */
  resumedAfterS: number | null;
  /** Démarre une sortie. Peut échouer (position refusée) : l'erreur est renvoyée à l'écran. */
  start: (expectedReturnTs: number | null) => Promise<void>;
  /** Termine la sortie : `user` (normal) ou `alert` (interrompue par une alerte). */
  end: (reason: "user" | "alert") => void;
  /** Sorties terminées depuis l'ouverture de l'app (en attendant la base de données). */
  finished: SessionSummary[];
  /** Source de position : vrai GPS ou parcours de démo. */
  locationMode: LocationMode;
  setLocationMode: (mode: LocationMode) => void;
  /** Position de la maison, gardée uniquement sur ce téléphone (D14). */
  home: LatLon | null;
  setHome: (home: LatLon | null) => void;
  /** Enregistre la position actuelle comme maison. */
  setHomeHere: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

const nowTs = () => Math.floor(Date.now() / 1000);

/**
 * Gère la sortie en cours : début, suivi de position, fin.
 *
 * Messages publiés (contrat MQTT) :
 *   - T7 `session` au début et à la fin (QoS 1 : ils ne doivent pas se perdre) ;
 *   - T8 `position` à chaque point (QoS 0 : un point perdu est remplacé 10 s plus tard).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const { activity } = useActivity();
  const { publish, telemetry, deviceState, lastAlert } = useMqtt();

  const [session, setSession] = useState<ActiveSession | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [lastFix, setLastFix] = useState<Fix | null>(null);
  const [resumedAfterS, setResumedAfterS] = useState<number | null>(null);
  const [finished, setFinished] = useState<SessionSummary[]>([]);
  const [locationMode, setLocationModeState] = useState<LocationMode>("gps");
  const [home, setHomeState] = useState<LatLon | null>(null);

  // Les fonctions de suivi sont appelées longtemps après leur création :
  // les refs leur donnent toujours la valeur ACTUELLE (un état capturé serait périmé).
  const sessionRef = useRef<ActiveSession | null>(null);
  const positionsRef = useRef<Position[]>([]);
  const stopRef = useRef<StopTracking | null>(null);
  // Position de départ : sert de repli pour la fin de sortie si aucun point précis n'a été gardé.
  const startFixRef = useRef<Fix | null>(null);
  // Statistiques de la sortie, pour le résumé de fin.
  const maxLevelRef = useRef<SafetyLevel>("green");
  const tempRef = useRef({ sum: 0, count: 0 });
  // Source de position de CETTE sortie (le réglage peut changer ensuite).
  const modeRef = useRef<LocationMode>("gps");

  const topics = topicsFor(DEVICE_ID);

  // Réglages enregistrés sur le téléphone : relus au démarrage de l'app.
  useEffect(() => {
    loadJson<LocationMode>("locationMode", "gps").then(setLocationModeState);
    loadJson<LatLon | null>("home", null).then(setHomeState);
  }, []);

  // Pendant la sortie : on retient le niveau le plus grave atteint et la température moyenne.
  useEffect(() => {
    if (sessionRef.current && deviceState) {
      maxLevelRef.current = worstLevel(maxLevelRef.current, deviceState.level);
    }
  }, [deviceState]);
  useEffect(() => {
    if (sessionRef.current && lastAlert) {
      maxLevelRef.current = worstLevel(maxLevelRef.current, lastAlert.level);
    }
  }, [lastAlert]);
  useEffect(() => {
    if (sessionRef.current && telemetry) {
      tempRef.current = { sum: tempRef.current.sum + telemetry.temp_c, count: tempRef.current.count + 1 };
    }
  }, [telemetry]);

  // Si l'app se ferme pendant une sortie, on arrête proprement le suivi de position.
  useEffect(() => () => stopRef.current?.(), []);

  /**
   * Enregistre la sortie sur le téléphone : si l'app est tuée, elle reprendra là (D36).
   * Appelé au départ, puis à chaque point et toutes les 30 s (à l'arrêt, il n'y a pas de point).
   */
  const persist = () => {
    if (sessionRef.current === null) return;
    saveOuting({
      session: sessionRef.current,
      positions: positionsRef.current,
      mode: modeRef.current,
      maxLevel: maxLevelRef.current,
      temp: tempRef.current,
      saved_ts: nowTs(),
    });
  };
  useEffect(() => {
    if (session === null) return;
    const id = setInterval(persist, 30_000);
    return () => clearInterval(id);
  }, [session]);

  /** Nouveau point de position : on le garde s'il est assez précis, et on le publie. */
  const addFix = (fix: Fix) => {
    const current = sessionRef.current;
    if (!current) return;
    // On retient toujours le dernier point, pour pouvoir afficher la précision du GPS…
    setLastFix(fix);
    // … mais on n'enregistre et ne publie que les points assez précis.
    if (fix.acc_m > MAX_ACCURACY_M) return;
    const position: Position = { session_id: current.session_id, ...fix };
    positionsRef.current = [...positionsRef.current, position];
    setPositions(positionsRef.current);
    persist();
    publish(topics.position, position, { qos: 0, retain: false });
  };

  /** Lance le suivi de position pour la sortie `sessionId`. */
  const track = async (sessionId: string, origin: LatLon | undefined, demoStart?: number) => {
    const stop = await startTracking(modeRef.current, addFix, origin, demoStart);
    // Sortie terminée pendant le démarrage du suivi : ne pas laisser le GPS tourner.
    if (sessionRef.current?.session_id === sessionId) stopRef.current = stop;
    else stop();
  };

  // Au lancement de l'app : une sortie était-elle en cours quand elle s'est fermée ?
  useEffect(() => {
    Promise.all([loadOuting(), loadJson<LatLon | null>("home", null)]).then(async ([saved, savedHome]) => {
      if (sessionRef.current !== null) return;
      if (!isResumable(saved, nowTs())) {
        // Rien à reprendre : j'annule aussi l'alerte « sortie plus surveillée » laissée chez iOS.
        outingGuard?.stop();
        clearOuting();
        return;
      }
      sessionRef.current = saved.session;
      positionsRef.current = saved.positions;
      modeRef.current = saved.mode;
      maxLevelRef.current = saved.maxLevel;
      tempRef.current = saved.temp;
      setPositions(saved.positions);
      setResumedAfterS(nowTs() - saved.saved_ts);
      setSession(saved.session);
      // La position peut avoir été refusée entre-temps : la sortie reprend quand même, sans GPS.
      await track(saved.session.session_id, savedHome ?? undefined, saved.positions.length).catch(() => {});
    });
    // Une seule fois, au lancement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async (expectedReturnTs: number | null) => {
    if (sessionRef.current) return;

    // Première position : si elle est refusée, l'erreur remonte à l'écran et rien ne démarre.
    const first = await getCurrentFix(locationMode, home ?? undefined);
    startFixRef.current = first;

    const ts = nowTs();
    const newSession: ActiveSession = {
      session_id: `s-${ts}`,
      activity,
      started_ts: ts,
      expected_return_ts: expectedReturnTs,
    };
    sessionRef.current = newSession;
    modeRef.current = locationMode;
    positionsRef.current = [];
    maxLevelRef.current = deviceState?.level ?? "green";
    tempRef.current = { sum: 0, count: 0 };
    setSession(newSession);
    setResumedAfterS(null);
    setPositions([]);
    setLastFix(null);

    const startEvent: SessionEvent = {
      event: "start",
      session_id: newSession.session_id,
      ts,
      activity,
      lat: first.lat,
      lon: first.lon,
      expected_return_ts: expectedReturnTs,
    };
    publish(topics.session, startEvent, { qos: 1, retain: false });

    addFix(first);
    persist();
    await track(newSession.session_id, home ?? undefined);
  };

  const end = (reason: "user" | "alert") => {
    const current = sessionRef.current;
    if (!current) return;

    stopRef.current?.();
    stopRef.current = null;

    const ts = nowTs();
    const track = positionsRef.current;
    const last = track[track.length - 1];
    const endEvent: SessionEvent = {
      event: "end",
      session_id: current.session_id,
      ts,
      // Sans point précis (souvent à l'intérieur), on reprend la position de départ :
      // publier 0,0 placerait la fin de sortie dans le golfe de Guinée.
      lat: last?.lat ?? startFixRef.current?.lat ?? 0,
      lon: last?.lon ?? startFixRef.current?.lon ?? 0,
      reason,
    };
    publish(topics.session, endEvent, { qos: 1, retain: false });

    // Résumé gardé en mémoire pour l'onglet Historique (la base de données viendra ensuite).
    const { sum, count } = tempRef.current;
    const summary: SessionSummary = {
      session_id: current.session_id,
      activity: current.activity,
      place: `Départ à ${formatTime(current.started_ts)}`,
      start_ts: current.started_ts,
      end_ts: ts,
      distance_km: Math.round(trackDistanceKm(track) * 10) / 10,
      avg_temp_c: count > 0 ? sum / count : (telemetry?.temp_c ?? 0),
      max_level: maxLevelRef.current,
      end_reason: reason,
    };
    setFinished((previous) => [summary, ...previous]);

    sessionRef.current = null;
    positionsRef.current = [];
    clearOuting();
    setResumedAfterS(null);
    setSession(null);
    setPositions([]);
    setLastFix(null);
  };

  const setLocationMode = (mode: LocationMode) => {
    setLocationModeState(mode);
    saveJson("locationMode", mode);
  };

  const setHome = (value: LatLon | null) => {
    setHomeState(value);
    saveJson("home", value);
  };

  const setHomeHere = async () => {
    const fix = await getCurrentFix(locationMode);
    setHome({ lat: fix.lat, lon: fix.lon });
  };

  return (
    <SessionContext.Provider
      value={{
        session,
        positions,
        lastFix,
        resumedAfterS,
        start,
        end,
        finished,
        locationMode,
        setLocationMode,
        home,
        setHome,
        setHomeHere,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

/** Lit la sortie en cours. À utiliser dans un écran sous `SessionProvider`. */
export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (value === null) {
    throw new Error("useSession doit être utilisé à l'intérieur de <SessionProvider>");
  }
  return value;
}
