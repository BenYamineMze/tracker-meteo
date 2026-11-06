/** Calculs géographiques sur la trace GPS (T8). */
import type { Position } from "@/types/mqtt";

const EARTH_RADIUS_KM = 6371;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Distance en km entre deux points GPS (formule de haversine). */
export function distanceKm(a: Position, b: Position): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Distance totale parcourue le long de la trace, en km. */
export function trackDistanceKm(positions: Position[]): number {
  let total = 0;
  for (let i = 1; i < positions.length; i++) {
    total += distanceKm(positions[i - 1], positions[i]);
  }
  return total;
}

/** Précision au-delà de laquelle un point GPS est jugé trop imprécis (m). */
const MAX_ACCURACY_M = 30;

/** Retire les points trop imprécis, qui feraient « sauter » la trace. */
export function reliablePositions(positions: Position[]): Position[] {
  return positions.filter((position) => position.acc_m <= MAX_ACCURACY_M);
}
