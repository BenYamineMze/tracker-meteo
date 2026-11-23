// Configuration du faux boîtier.
//
// Je lis chaque réglage dans une variable d'environnement, avec une valeur par
// défaut. Comme ça je peux lancer plusieurs boîtiers en même temps sans toucher
// au code, par exemple :  DEVICE_ID=box-02 npm start

/** Identifiant du boîtier : il apparaît dans tous les topics (tracker/{id}/...). */
export const DEVICE_ID = process.env.DEVICE_ID ?? "box-01";

/** Adresse du broker. Le boîtier utilise MQTT « classique » (TCP, port 1883). */
export const BROKER_URL = process.env.BROKER_URL ?? "mqtt://localhost:1883";

/** Intervalle entre deux mesures, en millisecondes (5 s, comme prévu dans le contrat T1). */
export const TELEMETRY_INTERVAL_MS = Number(process.env.INTERVAL_MS ?? 5000);

/**
 * Keep-alive MQTT, en secondes : si le broker n'a aucune nouvelle du boîtier
 * pendant 1,5 × cette durée, il le considère comme perdu et publie le Last Will.
 * Je le mets bas (10 s) pour voir le « hors ligne » arriver vite pendant mes tests.
 */
export const KEEPALIVE_S = 10;

/**
 * Scénario météo au démarrage (normal, cold, humid, storm). Pratique pour
 * tester sans clavier, par exemple :  SCENARIO=storm npm start
 */
export const INITIAL_SCENARIO = process.env.SCENARIO ?? "normal";

/** Version du firmware simulé, envoyée dans le message `status`. */
export const FIRMWARE_VERSION = "0.1.0-sim";

/** Tous les topics du boîtier, construits une seule fois à partir de l'identifiant. */
export const TOPICS = {
  telemetry: `tracker/${DEVICE_ID}/telemetry`, // T1 : je publie mes mesures
  status: `tracker/${DEVICE_ID}/status`, // T2 : je publie si je suis en ligne
  state: `tracker/${DEVICE_ID}/state`, // T3 : je publie la couleur de mes LEDs
  cmdLed: `tracker/${DEVICE_ID}/cmd/led`, // T4 : j'écoute les commandes de LED
  thresholds: `tracker/${DEVICE_ID}/config/thresholds`, // T5 : j'écoute les seuils
};
