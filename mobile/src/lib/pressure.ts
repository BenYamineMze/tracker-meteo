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

/**
 * Demi-fenêtre de lissage de l'altitude, en secondes.
 * L'altitude GPS est imprécise (souvent ± 10 m, soit ± 1,2 hPa) : on lisse avec les
 * points pris dans la minute autour de la mesure pour limiter ce bruit.
 */
const ALTITUDE_SMOOTHING_S = 60;

/**
 * Altitude au moment d'une mesure.
 *
 * Je trace la DROITE qui passe au plus près des points GPS proches dans le temps
 * (régression linéaire), et je lis sa valeur au moment de la mesure. Une simple
 * moyenne serait fausse pendant une montée : pour la dernière mesure, il n'existe
 * pas encore de point « après », la moyenne ne prend que des points plus bas et
 * l'altitude calculée est en retard. Ce retard créait une fausse baisse de pression,
 * donc une fausse alerte orage en montée (bug trouvé par les tests, D32). La droite,
 * elle, donne la bonne altitude même au bout de la série, tout en lissant le bruit.
 *
 * Sans point proche, je prends l'altitude du point le plus proche. On renvoie
 * TOUJOURS une altitude dès qu'il existe au moins un point : il ne faut pas
 * mélanger dans une même série des pressions corrigées et des pressions brutes,
 * sinon le passage de l'une à l'autre créerait un faux saut de plusieurs hPa.
 */
function altitudeAt(ts: number, positions: Position[]): number | null {
  const withAltitude = positions.filter((p): p is Position & { alt_m: number } => p.alt_m !== null);
  if (withAltitude.length === 0) return null;

  const near = withAltitude.filter((p) => Math.abs(p.ts - ts) <= ALTITUDE_SMOOTHING_S);
  if (near.length > 0) {
    // Droite altitude = a + b × (temps − ts) ; sa valeur au moment de la mesure est a.
    const meanT = near.reduce((sum, p) => sum + (p.ts - ts), 0) / near.length;
    const meanAlt = near.reduce((sum, p) => sum + p.alt_m, 0) / near.length;
    let num = 0;
    let den = 0;
    for (const p of near) {
      num += (p.ts - ts - meanT) * (p.alt_m - meanAlt);
      den += (p.ts - ts - meanT) ** 2;
    }
    // Un seul instant (den = 0) : pas de pente, la moyenne suffit.
    const slope = den === 0 ? 0 : num / den;
    return meanAlt - slope * meanT;
  }

  let closest = withAltitude[0];
  for (const position of withAltitude) {
    if (Math.abs(position.ts - ts) < Math.abs(closest.ts - ts)) closest = position;
  }
  return closest.alt_m;
}

export type PressurePoint = { ts: number; hpa: number };

/** Série de pressions corrigées de l'altitude. Sans altitude GPS, la pression brute est gardée. */
export function correctedSeries(history: Telemetry[], positions: Position[]): PressurePoint[] {
  return history.map((t) => {
    const alt = altitudeAt(t.ts, positions);
    return { ts: t.ts, hpa: alt === null ? t.press_hpa : seaLevelPressure(t.press_hpa, alt) };
  });
}

/**
 * Durée minimale d'historique pour calculer une tendance, en secondes.
 * Sur quelques secondes, le moindre bruit de mesure ressemblerait à une
 * chute brutale. Dans la réalité il faudrait 30 à 60 min ; j'utilise 60 s
 * pour la démo, avec le scénario « orage » accéléré du simulateur.
 */
export const MIN_TREND_WINDOW_S = 60;

/** Vrai si la série couvre assez de temps pour qu'une tendance ait un sens. */
export function hasEnoughHistory(series: PressurePoint[]): boolean {
  return series.length >= 2 && series[series.length - 1].ts - series[0].ts >= MIN_TREND_WINDOW_S;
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

/**
 * Fenêtre glissante sur laquelle la tendance est calculée, en secondes.
 * Seules les mesures les plus récentes comptent : sur toute l'heure
 * d'historique, une chute récente serait « diluée » par les mesures
 * stables plus anciennes. Réalité : 1 h ; démo : 2 min.
 */
export const TREND_WINDOW_S = 120;

export type PressureAnalysis = {
  /** Points de la fenêtre glissante (pour la courbe). */
  series: PressurePoint[];
  /** Assez de recul pour conclure ? Sinon `trend` vaut 0 et `level` vert. */
  enough: boolean;
  /** Tendance en hPa/h (négative = baisse). */
  trend: number;
  /** Risque d'orage. */
  level: SafetyLevel;
  /** Baisse de pression sur la fenêtre, en hPa (positive = baisse). */
  dropHpa: number;
  /** Durée réellement couverte par la fenêtre, en minutes. */
  windowMin: number;
};

/**
 * Analyse complète de la pression : c'est la seule fonction que les écrans
 * et la surveillance d'orage appellent, pour qu'ils arrivent toujours au même résultat.
 */
export function analyzePressure(history: Telemetry[], positions: Position[]): PressureAnalysis {
  const all = correctedSeries(history, positions);
  const lastTs = all.length > 0 ? all[all.length - 1].ts : 0;
  const series = all.filter((p) => p.ts >= lastTs - TREND_WINDOW_S);

  const enough = hasEnoughHistory(series);
  const trend = enough ? trendHpaPerHour(series) : 0;
  const span = series.length >= 2 ? series[series.length - 1].ts - series[0].ts : 0;

  return {
    series,
    enough,
    trend,
    level: enough ? stormLevel(trend) : "green",
    dropHpa: Math.max(0, (-trend * span) / 3600),
    windowMin: Math.round(span / 60),
  };
}
