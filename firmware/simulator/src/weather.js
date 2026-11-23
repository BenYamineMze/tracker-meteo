// Météo simulée : c'est ici que je remplace les capteurs d'un vrai ESP32.
//
// Si je tirais des nombres au hasard à chaque mesure, la température sauterait
// de 5 °C à 30 °C d'une seconde à l'autre. J'utilise donc une « marche
// aléatoire » : chaque nouvelle valeur part de la précédente, avec une petite
// variation. En plus, chaque scénario attire doucement les valeurs vers une
// cible, ce qui me permet de déclencher des situations pendant la démo.

/**
 * Les scénarios que je peux activer au clavier.
 * - target : valeurs vers lesquelles la météo tend
 * - pressureTrend : variation de pression à chaque mesure (hPa)
 */
export const SCENARIOS = {
  normal: {
    label: "Normal",
    target: { temp_c: 17, hum_pct: 60 },
    pressureTrend: 0,
  },
  cold: {
    label: "Froid",
    target: { temp_c: 3, hum_pct: 75 },
    pressureTrend: 0,
  },
  humid: {
    label: "Chaud et humide",
    target: { temp_c: 28, hum_pct: 88 },
    pressureTrend: -0.01,
  },
  storm: {
    label: "Orage (accéléré)",
    target: { temp_c: 15, hum_pct: 92 },
    // ATTENTION : dans la réalité, une baisse inquiétante c'est 1 à 3 hPa par HEURE.
    // Ici je fais baisser la pression de 0,05 hPa toutes les 5 s (≈ 36 hPa/h)
    // pour voir l'alerte arriver en une minute pendant la démo.
    pressureTrend: -0.05,
  },
};

/** Nombre aléatoire entre -amplitude et +amplitude. */
function noise(amplitude) {
  return (Math.random() * 2 - 1) * amplitude;
}

/** Arrondit à une décimale, comme le ferait le firmware avant d'envoyer. */
function round1(value) {
  return Math.round(value * 10) / 10;
}

/** Je garde une valeur entre deux bornes physiques (pas d'humidité à 120 %). */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Crée une météo simulée. Je renvoie un petit objet avec ses propres fonctions
 * plutôt que des variables globales : chaque boîtier a sa propre météo.
 */
export function createWeather() {
  // Valeurs de départ : une journée douce.
  let values = { temp_c: 17, hum_pct: 60, press_hpa: 1015 };
  let scenario = "normal";

  return {
    /** Change de scénario (appelé depuis le clavier). */
    setScenario(name) {
      scenario = name;
    },

    getScenario() {
      return scenario;
    },

    /** Calcule la mesure suivante et la renvoie au format du contrat T1. */
    next() {
      const { target, pressureTrend } = SCENARIOS[scenario];

      // 10 % de l'écart à la cible à chaque mesure : on s'en approche en douceur.
      const pull = 0.1;
      values = {
        temp_c: clamp(values.temp_c + (target.temp_c - values.temp_c) * pull + noise(0.15), -30, 50),
        hum_pct: clamp(values.hum_pct + (target.hum_pct - values.hum_pct) * pull + noise(0.8), 0, 100),
        // Bruit volontairement faible sur la pression : l'app calcule une tendance
        // sur une courte durée, et un bruit fort ressemblerait à une chute.
        press_hpa: clamp(values.press_hpa + pressureTrend + noise(0.01), 950, 1050),
      };

      return {
        ts: Math.floor(Date.now() / 1000), // horodatage en secondes Unix, comme dans le contrat
        temp_c: round1(values.temp_c),
        hum_pct: Math.round(values.hum_pct),
        press_hpa: round1(values.press_hpa),
      };
    },
  };
}
