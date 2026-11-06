/**
 * Détection d'orage par la tendance de pression (décision D7).
 *
 * Problème : la pression baisse d'environ 12 hPa par 100 m de montée.
 * En randonnée, une côte ressemblerait donc à un orage. On ramène chaque
 * mesure au niveau de la mer grâce à l'altitude GPS, puis on regarde
 * comment cette pression corrigée évolue dans le temps.
 */
import type { Position, SafetyLevel, Telemetry } from "@/types/mqtt";

/**
 * Pression ramenée au niveau de la mer (formule barométrique standard).
 * @param pressHpa pression mesurée à l'altitude `altM`
 */
export function seaLevelPressure(pressHpa: number, altM: number): number {
  return pressHpa / Math.pow(1 - altM / 44330, 5.255);
}

/** Altitude du point GPS le plus proche dans le temps d'un instant donné. */
function altitudeAt(ts: number, positions: Position[]): number | null {
  if (positions.length === 0) return null;
  let closest = positions[0];
  for (const position of positions) {
    if (Math.abs(position.ts - ts) < Math.abs(closest.ts - ts)) closest = position;
  }
  return closest.alt_m;
}

export type PressurePoint = { ts: number; hpa: number };

/** Série de pressions corrigées de l'altitude. Sans GPS, la pression brute est gardée. */
export function correctedSeries(history: Telemetry[], positions: Position[]): PressurePoint[] {
  return history.map((t) => {
    const alt = altitudeAt(t.ts, positions);
    return { ts: t.ts, hpa: alt === null ? t.press_hpa : seaLevelPressure(t.press_hpa, alt) };
  });
}

/**
 * Tendance en hPa par heure (négative = la pression baisse).
 * Calculée par régression linéaire sur tous les points : plus robuste
 * qu'une simple différence entre le premier et le dernier, qui
 * dépendrait de deux mesures seulement.
 */
export function trendHpaPerHour(series: PressurePoint[]): number {
  const n = series.length;
  if (n < 2) return 0;
  const meanT = series.reduce((sum, p) => sum + p.ts, 0) / n;
  const meanP = series.reduce((sum, p) => sum + p.hpa, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of series) {
    num += (p.ts - meanT) * (p.hpa - meanP);
    den += (p.ts - meanT) ** 2;
  }
  if (den === 0) return 0;
  return (num / den) * 3600; // pente en hPa/s → hPa/h
}

/** Seuils de baisse (hPa/h), PROVISOIRES — à justifier par une source. */
export const STORM_THRESHOLDS = { orange: -1, red: -2 } as const;

/** Niveau de risque d'orage selon la tendance. S'applique à toutes les activités (D9). */
export function stormLevel(trend: number): SafetyLevel {
  if (trend <= STORM_THRESHOLDS.red) return "red";
  if (trend <= STORM_THRESHOLDS.orange) return "orange";
  return "green";
}
