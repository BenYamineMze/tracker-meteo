/** Calculs géographiques sur la trace GPS (T8). */
import type { Activity, Position } from "@/types/mqtt";

/** Un point géographique, quelle que soit sa provenance (position GPS, maison…). */
export type LatLon = { lat: number; lon: number };

const EARTH_RADIUS_KM = 6371;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Distance en km entre deux points GPS (formule de haversine). */
export function distanceKm(a: LatLon, b: LatLon): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Distance totale parcourue le long de la trace, en km. */
export function trackDistanceKm(positions: LatLon[]): number {
  let total = 0;
  for (let i = 1; i < positions.length; i++) {
    total += distanceKm(positions[i - 1], positions[i]);
  }
  return total;
}

/** Précision au-delà de laquelle un point GPS est jugé trop imprécis (m). */
export const MAX_ACCURACY_M = 30;

/** Retire les points trop imprécis, qui feraient « sauter » la trace. */
export function reliablePositions(positions: Position[]): Position[] {
  return positions.filter((position) => position.acc_m <= MAX_ACCURACY_M);
}

/**
 * Vitesse de déplacement typique par activité (km/h), utilisée tant que la
 * sortie est trop courte pour mesurer une vraie vitesse moyenne.
 * À la pêche on est immobile : on prend la vitesse de marche pour rentrer.
 */
const DEFAULT_SPEED_KMH: Record<Activity, number> = { run: 9, hike: 4, fishing: 4.5 };

/** Vitesse moyenne de la sortie (km/h), ou null si la sortie est trop courte pour conclure. */
export function averageSpeedKmh(positions: Position[]): number | null {
  if (positions.length < 2) return null;
  const hours = (positions[positions.length - 1].ts - positions[0].ts) / 3600;
  const km = trackDistanceKm(positions);
  // Moins de 2 min ou 100 m : la mesure ne veut encore rien dire.
  if (hours < 2 / 60 || km < 0.1) return null;
  return km / hours;
}

/**
 * Les chemins ne vont jamais en ligne droite : on multiplie la distance à vol
 * d'oiseau par ce facteur pour estimer la distance réelle à parcourir.
 * Un vrai calcul d'itinéraire demanderait un service de cartographie externe.
 */
const DETOUR_FACTOR = 1.3;

export type HomeEstimate = {
  /** Distance à vol d'oiseau jusqu'à la maison, en km. */
  distance_km: number;
  /** Temps estimé pour rentrer, en minutes. */
  eta_min: number;
};

/**
 * Distance et temps estimé pour rentrer à la maison.
 * Calculé sur le téléphone du sportif : seul ce résultat sera partagé avec
 * les proches, jamais l'adresse de la maison (décision D14).
 */
export function homeEstimate(
  current: LatLon,
  home: LatLon,
  activity: Activity,
  measuredSpeedKmh: number | null,
): HomeEstimate {
  const distance = distanceKm(current, home);
  // Pendant une sortie de pêche, la « vitesse moyenne » est presque nulle : on ne l'utilise pas.
  const speed =
    measuredSpeedKmh !== null && activity !== "fishing" ? measuredSpeedKmh : DEFAULT_SPEED_KMH[activity];
  return {
    distance_km: Math.round(distance * 10) / 10,
    eta_min: Math.round(((distance * DETOUR_FACTOR) / speed) * 60),
  };
}
