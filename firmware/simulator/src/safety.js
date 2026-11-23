// Calcul local du niveau de sécurité (décision D7 : les LEDs marchent même sans réseau).
//
// IMPORTANT : j'applique EXACTEMENT la même règle que l'app
// (mobile/src/lib/safety.ts). Si les deux divergent, les LEDs et l'écran
// afficheraient des couleurs différentes. Si je modifie la règle d'un côté,
// je dois la modifier de l'autre.

/** Gravité de chaque niveau, pour pouvoir les comparer. */
const SEVERITY = { green: 0, orange: 1, red: 2 };

export const LEVELS = Object.keys(SEVERITY);
export const ACTIVITIES = ["run", "hike", "fishing"];

/** Renvoie le niveau le plus grave des deux. */
export function worstLevel(a, b) {
  return SEVERITY[a] >= SEVERITY[b] ? a : b;
}

/** Vrai si le niveau `a` est strictement plus grave que `b`. */
export function isMoreSevere(a, b) {
  return SEVERITY[a] > SEVERITY[b];
}

/**
 * Profil utilisé au démarrage, tant que l'app ne m'a pas envoyé le sien.
 * Ce sont les mêmes valeurs que le profil « course » de l'app.
 * En pratique je reçois tout de suite le profil retained dès que je m'abonne.
 */
export const DEFAULT_THRESHOLDS = {
  version: 0,
  activity: "run",
  temp_c: { orange_below: -5, red_below: -15, orange_above: 25, red_above: 30 },
  hum_pct: { orange_above: 80, red_above: 90 },
};

/**
 * Compare une valeur à ses bornes. Une borne absente n'est pas contrôlée.
 * Je renvoie aussi QUELLE borne a été franchie, pour savoir si c'est
 * « trop froid » ou « trop chaud ».
 */
function check(value, bounds) {
  if (bounds.red_below !== undefined && value < bounds.red_below) return { level: "red", crossed: "below" };
  if (bounds.red_above !== undefined && value > bounds.red_above) return { level: "red", crossed: "above" };
  if (bounds.orange_below !== undefined && value < bounds.orange_below) return { level: "orange", crossed: "below" };
  if (bounds.orange_above !== undefined && value > bounds.orange_above) return { level: "orange", crossed: "above" };
  return { level: "green", crossed: null };
}

/**
 * Évalue une mesure avec un profil de seuils.
 * @returns {{ level: string, reasons: string[] }}
 */
export function evaluate(telemetry, thresholds) {
  const reasons = [];

  const temp = check(telemetry.temp_c, thresholds.temp_c);
  if (temp.crossed === "below") reasons.push("temp_low");
  if (temp.crossed === "above") reasons.push("temp_high");

  const hum = check(telemetry.hum_pct, thresholds.hum_pct);
  if (hum.crossed !== null) reasons.push("hum_high");

  return { level: worstLevel(temp.level, hum.level), reasons };
}

// ---------------------------------------------------------------------------
// Validation des messages reçus.
//
// Mon boîtier reçoit des messages du réseau : je ne leur fais pas confiance
// aveuglément. Un message mal formé (ou malveillant, le broker étant encore
// ouvert à tous) ne doit ni faire planter le boîtier, ni lui donner des seuils
// absurdes. Je vérifie donc chaque champ avant de l'utiliser.
// ---------------------------------------------------------------------------

const BOUND_KEYS = ["red_below", "orange_below", "orange_above", "red_above"];

/** Des bornes valides : que des nombres, dans l'ordre rouge bas < orange bas < orange haut < rouge haut. */
function isValidBounds(bounds) {
  if (typeof bounds !== "object" || bounds === null) return false;
  const values = [];
  for (const key of BOUND_KEYS) {
    if (bounds[key] === undefined) continue;
    if (typeof bounds[key] !== "number" || !Number.isFinite(bounds[key])) return false;
    values.push(bounds[key]);
  }
  return values.every((value, i) => i === 0 || values[i - 1] < value);
}

/** Vérifie un message T5 `config/thresholds`. */
export function isValidThresholds(message) {
  return (
    typeof message === "object" &&
    message !== null &&
    Number.isInteger(message.version) &&
    ACTIVITIES.includes(message.activity) &&
    isValidBounds(message.temp_c) &&
    isValidBounds(message.hum_pct)
  );
}

/** Vérifie un message T4 `cmd/led`. */
export function isValidCommand(message) {
  return (
    typeof message === "object" &&
    message !== null &&
    typeof message.id === "string" &&
    LEVELS.includes(message.level) &&
    typeof message.reason === "string" &&
    Number.isFinite(message.duration_s) &&
    message.duration_s > 0 &&
    message.duration_s <= 24 * 3600 // je refuse une commande de plus de 24 h
  );
}
