/**
 * Évaluation du niveau de sécurité à partir des mesures et d'un profil de seuils.
 *
 * Cette logique est la RÉFÉRENCE : le firmware du boîtier doit appliquer
 * exactement la même règle (docs/architecture.md, T5) pour que les LEDs
 * et l'app affichent toujours le même niveau.
 */
import type {
  Bounds,
  DeviceState,
  LevelReason,
  SafetyLevel,
  Telemetry,
  Thresholds,
} from "@/types/mqtt";

/** Gravité de chaque niveau, pour pouvoir les comparer. */
const severity: Record<SafetyLevel, number> = { green: 0, orange: 1, red: 2 };

/** Renvoie le niveau le plus grave des deux. */
export function worstLevel(a: SafetyLevel, b: SafetyLevel): SafetyLevel {
  return severity[a] >= severity[b] ? a : b;
}

type Check = {
  level: SafetyLevel;
  /** Quelle borne a été franchie : en dessous (`below`) ou au-dessus (`above`). */
  crossed: "below" | "above" | null;
};

/** Niveau d'une seule grandeur par rapport à ses bornes. Une borne absente n'est pas contrôlée. */
function check(value: number, bounds: Bounds): Check {
  if (bounds.red_below !== undefined && value < bounds.red_below) return { level: "red", crossed: "below" };
  if (bounds.red_above !== undefined && value > bounds.red_above) return { level: "red", crossed: "above" };
  if (bounds.orange_below !== undefined && value < bounds.orange_below) return { level: "orange", crossed: "below" };
  if (bounds.orange_above !== undefined && value > bounds.orange_above) return { level: "orange", crossed: "above" };
  return { level: "green", crossed: null };
}

/**
 * Vérifie que les bornes sont dans un ordre cohérent :
 * rouge bas < orange bas < orange haut < rouge haut (bornes absentes ignorées).
 * Sinon, une valeur pourrait être à la fois « trop froide » et « trop chaude ».
 */
export function isValidBounds(bounds: Bounds): boolean {
  const ordered = [bounds.red_below, bounds.orange_below, bounds.orange_above, bounds.red_above].filter(
    (value): value is number => value !== undefined,
  );
  return ordered.every((value, i) => i === 0 || ordered[i - 1] < value);
}

export type Evaluation = {
  level: SafetyLevel;
  reasons: LevelReason[];
};

/** Évalue les mesures pour un profil d'activité. */
export function evaluate(telemetry: Telemetry, thresholds: Thresholds): Evaluation {
  const reasons: LevelReason[] = [];

  const temp = check(telemetry.temp_c, thresholds.temp_c);
  if (temp.crossed === "below") reasons.push("temp_low");
  if (temp.crossed === "above") reasons.push("temp_high");

  const hum = check(telemetry.hum_pct, thresholds.hum_pct);
  if (hum.crossed !== null) reasons.push("hum_high");

  return { level: worstLevel(temp.level, hum.level), reasons };
}

/**
 * Combine l'évaluation locale avec l'état publié par le boîtier.
 * Une alerte distante (orage, `source: "remote"`) s'applique à toutes les
 * activités, et on garde toujours le niveau le plus grave (D7, D9).
 */
export function withRemoteAlert(evaluation: Evaluation, state: DeviceState): Evaluation {
  if (state.source !== "remote") return evaluation;
  return {
    level: worstLevel(evaluation.level, state.level),
    reasons: [...new Set([...state.reasons, ...evaluation.reasons])],
  };
}

/** Prochaine borne de température que la mesure franchirait, et le niveau qu'elle déclencherait. */
export type NextLimit = { value: number; level: SafetyLevel };

/**
 * Borne de température la plus proche qui n'est pas encore franchie,
 * pour afficher « orange à 25 °C » sur l'accueil.
 * Je regarde du côté où la mesure est la plus proche d'une borne (chaud ou froid).
 * Renvoie null si toutes les bornes sont déjà franchies ou absentes.
 */
export function nextTempLimit(temp: number, bounds: Bounds): NextLimit | null {
  const candidates: NextLimit[] = [];
  // Côté chaud : la première borne au-dessus de la mesure.
  if (bounds.orange_above !== undefined && temp <= bounds.orange_above) {
    candidates.push({ value: bounds.orange_above, level: "orange" });
  } else if (bounds.red_above !== undefined && temp <= bounds.red_above) {
    candidates.push({ value: bounds.red_above, level: "red" });
  }
  // Côté froid : la première borne en dessous de la mesure.
  if (bounds.orange_below !== undefined && temp >= bounds.orange_below) {
    candidates.push({ value: bounds.orange_below, level: "orange" });
  } else if (bounds.red_below !== undefined && temp >= bounds.red_below) {
    candidates.push({ value: bounds.red_below, level: "red" });
  }
  if (candidates.length === 0) return null;
  return candidates.reduce((best, c) => (Math.abs(c.value - temp) < Math.abs(best.value - temp) ? c : best));
}

/** Un morceau de la barre des seuils (Réglages, D42). */
export type Segment = { from: number; to: number; level: SafetyLevel };

/**
 * Découpe l'échelle d'une grandeur en morceaux rouge / orange / vert, pour dessiner
 * la barre des seuils. L'échelle déborde un peu de part et d'autre des bornes
 * (un quart de leur écart, au moins 5 unités) pour que les morceaux extrêmes se voient.
 */
export function thresholdSegments(bounds: Bounds): { min: number; max: number; segments: Segment[] } {
  const marks: { value: number; below: SafetyLevel; above: SafetyLevel }[] = [];
  if (bounds.red_below !== undefined) marks.push({ value: bounds.red_below, below: "red", above: "orange" });
  if (bounds.orange_below !== undefined) marks.push({ value: bounds.orange_below, below: "orange", above: "green" });
  if (bounds.orange_above !== undefined) marks.push({ value: bounds.orange_above, below: "green", above: "orange" });
  if (bounds.red_above !== undefined) marks.push({ value: bounds.red_above, below: "orange", above: "red" });
  marks.sort((a, b) => a.value - b.value);

  if (marks.length === 0) return { min: 0, max: 1, segments: [{ from: 0, to: 1, level: "green" }] };

  const low = marks[0].value;
  const high = marks[marks.length - 1].value;
  const margin = Math.max((high - low) / 4, 5);
  const min = low - margin;
  const max = high + margin;

  // Sans borne basse, tout ce qui est sous la première borne est vert (et inversement).
  const segments: Segment[] = [];
  let from = min;
  let level: SafetyLevel = bounds.red_below !== undefined ? "red" : bounds.orange_below !== undefined ? "orange" : "green";
  for (const mark of marks) {
    segments.push({ from, to: mark.value, level });
    from = mark.value;
    level = mark.above;
  }
  segments.push({ from, to: max, level });
  return { min, max, segments };
}
