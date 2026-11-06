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
