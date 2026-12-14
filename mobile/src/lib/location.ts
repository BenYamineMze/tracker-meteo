/**
 * Sources de position pendant une sortie.
 *
 * - « gps »  : le vrai GPS du téléphone. App installée sur iPhone : par notre module Swift,
 *   même écran éteint (outingGuard, D36). Ailleurs : expo-location, app ouverte.
 * - « demo » : un parcours enregistré rejoué en boucle. Sert à la présentation en
 *   salle, où l'on ne peut pas se déplacer, et aux tests dans le navigateur.
 *
 * Les deux sources renvoient des points au même format : le reste de l'app ne
 * sait pas d'où vient la position.
 */
import * as Location from "expo-location";

import type { LatLon } from "@/lib/geo";
import { outingGuard } from "@/lib/outingGuard";

export type LocationMode = "gps" | "demo";

/** Un point de position, avant d'être rattaché à une sortie. */
export type Fix = {
  ts: number;
  lat: number;
  lon: number;
  alt_m: number | null;
  acc_m: number;
};

/** Fonction à appeler pour arrêter le suivi. */
export type StopTracking = () => void;

/** Intervalle entre deux points GPS (prévu dans le contrat T8 : environ 10 s). */
const GPS_INTERVAL_MS = 10_000;
/** Distance minimale entre deux points GPS, pour ne pas en envoyer à l'arrêt. */
const GPS_DISTANCE_M = 10;
/** Intervalle entre deux points du parcours de démo (plus rapide, pour la présentation). */
const DEMO_INTERVAL_MS = 3_000;

// ---------------------------------------------------------------------------
// Parcours de démo : une boucle d'environ 2,6 km autour d'un point de départ
// ---------------------------------------------------------------------------

/** Départ du parcours de démo par défaut (bois de Vincennes). */
const DEMO_CENTER: LatLon = { lat: 48.8355, lon: 2.4433 };
/**
 * Nombre de points sur la boucle. 340 points sur 2,6 km = environ 8 m entre deux
 * points, un point toutes les 3 s : environ 9 km/h, une allure de course réaliste.
 * (Avec trop peu de points, on « courait » à 35 km/h et le temps de retour était faux.)
 */
const DEMO_POINTS = 340;

/** Point n° `index` de la boucle de démo (le parcours recommence après le dernier point). */
function demoFix(index: number, origin: LatLon): Fix {
  const angle = ((index % DEMO_POINTS) / DEMO_POINTS) * 2 * Math.PI;
  // Ellipse d'environ 700 m × 450 m, un peu déformée pour ressembler à un vrai chemin.
  const north = 0.0041 * Math.sin(angle) + 0.0006 * Math.sin(3 * angle);
  const east = 0.0094 * (1 - Math.cos(angle)) / 2 + 0.0008 * Math.sin(2 * angle);
  return {
    ts: Math.floor(Date.now() / 1000),
    lat: origin.lat + north,
    lon: origin.lon + east,
    // Faible relief (± 3 m) : le faux boîtier ne simule pas l'effet de l'altitude sur la pression.
    alt_m: 52 + 3 * Math.sin(angle),
    acc_m: 6,
  };
}

// ---------------------------------------------------------------------------
// API commune
// ---------------------------------------------------------------------------

/** Erreur lisible renvoyée quand la position n'est pas accessible. */
export class LocationUnavailableError extends Error {}

async function ensurePermission(): Promise<void> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return;
  const asked = await Location.requestForegroundPermissionsAsync();
  if (!asked.granted) {
    throw new LocationUnavailableError(
      "L'accès à la position a été refusé. Autorise-le dans les réglages du téléphone, ou passe en mode démo.",
    );
  }
}

function toFix(location: Location.LocationObject): Fix {
  return {
    ts: Math.floor(location.timestamp / 1000),
    lat: location.coords.latitude,
    lon: location.coords.longitude,
    alt_m: location.coords.altitude,
    acc_m: Math.round(location.coords.accuracy ?? 999),
  };
}

/** Position actuelle (une seule fois), par exemple pour le début de sortie ou pour enregistrer la maison. */
export async function getCurrentFix(mode: LocationMode, demoOrigin?: LatLon): Promise<Fix> {
  if (mode === "demo") return demoFix(0, demoOrigin ?? DEMO_CENTER);
  await ensurePermission();
  try {
    return toFix(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }));
  } catch {
    throw new LocationUnavailableError("Position introuvable. Vérifie que la localisation est activée.");
  }
}

/** Rejoue le parcours de démo à partir du point `startAt`. */
function startDemo(onFix: (fix: Fix) => void, origin: LatLon = DEMO_CENTER, startAt = 1): StopTracking {
  let index = startAt;
  const id = setInterval(() => onFix(demoFix(index++, origin)), DEMO_INTERVAL_MS);
  return () => clearInterval(id);
}

/**
 * Démarre le suivi : `onFix` est appelé à chaque nouveau point. Renvoie la fonction d'arrêt.
 * `demoStart` : point du parcours de démo où reprendre, après une fermeture de l'app.
 */
export async function startTracking(
  mode: LocationMode,
  onFix: (fix: Fix) => void,
  demoOrigin?: LatLon,
  demoStart = 1,
): Promise<StopTracking> {
  // Dans le navigateur, le parcours de démo ne demande pas la position.
  if (mode === "demo" && outingGuard === null) return startDemo(onFix, demoOrigin, demoStart);

  // La surveillance d'orage doit continuer écran éteint, parcours de démo compris : dans les
  // deux modes, c'est le suivi de position natif qui garde l'app en vie.
  const allowed = await ensurePermission().then(
    () => true,
    (error) => {
      // Le parcours de démo marche aussi sans la position : seulement, l'app s'endort écran éteint.
      if (mode === "gps") throw error;
      return false;
    },
  );
  const guard = allowed ? outingGuard : null;
  await guard?.start(
    "Ta sortie n'est plus surveillée",
    "L'app a été fermée : plus de détection d'orage ni de suivi pour tes proches. Rouvre-la pour reprendre.",
  );

  if (mode === "demo") {
    const stopDemo = startDemo(onFix, demoOrigin, demoStart);
    return () => {
      stopDemo();
      guard?.stop();
    };
  }

  if (guard !== null) {
    const listener = guard.addListener("onFix", (fix) =>
      onFix({ ...fix, ts: Math.floor(fix.ts), acc_m: Math.round(fix.acc_m) }),
    );
    return () => {
      listener.remove();
      guard.stop();
    };
  }

  const subscription = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.High, timeInterval: GPS_INTERVAL_MS, distanceInterval: GPS_DISTANCE_M },
    (location) => onFix(toFix(location)),
  );
  return () => subscription.remove();
}
