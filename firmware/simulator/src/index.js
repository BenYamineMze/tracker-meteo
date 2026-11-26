// Faux boîtier ESP32 — programme principal.
//
// Il joue le rôle du vrai boîtier en respectant le contrat MQTT
// (docs/architecture.md) :
//   - je publie mes mesures toutes les 5 s                → T1 telemetry
//   - je dis si je suis en ligne (et le broker dit si je disparais) → T2 status
//   - je calcule la couleur de mes LEDs et je la publie   → T3 state
//   - j'obéis aux commandes de l'app                      → T4 cmd
//   - j'applique les seuils envoyés par l'app             → T5 config/thresholds
//
// Lancement :  npm start      (le broker doit tourner : cd backend && docker compose up -d)

import mqtt from "mqtt";

import {
  BROKER_URL,
  DEVICE_ID,
  FIRMWARE_VERSION,
  INITIAL_SCENARIO,
  KEEPALIVE_S,
  TELEMETRY_INTERVAL_MS,
  TOPICS,
} from "./config.js";
import { log, showHelp, showTelemetry, warn } from "./display.js";
import {
  DEFAULT_THRESHOLDS,
  evaluate,
  isMoreSevere,
  isValidCommand,
  isValidThresholds,
} from "./safety.js";
import { createWeather, SCENARIOS } from "./weather.js";

// ---------------------------------------------------------------------------
// État du boîtier
// ---------------------------------------------------------------------------

const weather = createWeather();
if (SCENARIOS[INITIAL_SCENARIO]) {
  weather.setScenario(INITIAL_SCENARIO);
} else {
  warn(`Scénario inconnu « ${INITIAL_SCENARIO} » : je démarre en météo normale`);
}

/** Dernière mesure prise (je l'initialise tout de suite pour avoir un état dès le départ). */
let lastTelemetry = weather.next();

/** Profil de seuils en vigueur (remplacé dès que je reçois celui de l'app). */
let thresholds = DEFAULT_THRESHOLDS;

/**
 * Commande de LED en cours, reçue sur T4, ou null.
 * Je garde sa date d'expiration pour revenir à mon calcul local ensuite.
 */
let activeCommand = null;
let commandTimer = null;

/** Identifiants des dernières commandes reçues : en QoS 1, une commande peut arriver deux fois. */
const seenCommandIds = new Set();

/** Dernier état publié sur T3, pour ne republier qu'en cas de changement. */
let publishedState = null;

// ---------------------------------------------------------------------------
// Connexion au broker
// ---------------------------------------------------------------------------

const client = mqtt.connect(BROKER_URL, {
  // Même identifiant de client que le vrai boîtier (firmware/uno-r4) : si les
  // deux tournent en même temps avec le même DEVICE_ID, le broker les fait se
  // déconnecter mutuellement, et la détection plus bas arrête le faux boîtier.
  // Avec des identifiants différents, aucun conflit ne serait visible et l'app
  // recevrait les mesures des deux boîtiers mélangées.
  clientId: DEVICE_ID,
  keepalive: KEEPALIVE_S,
  clean: true,
  reconnectPeriod: 2000, // si je perds le broker, je retente toutes les 2 s

  // Last Will : je confie ce message au broker DÈS LA CONNEXION.
  // S'il me perd sans que je me sois déconnecté proprement (coupure de courant,
  // plus de réseau…), c'est LUI qui le publiera à ma place.
  // Il est préparé à l'avance : il ne peut donc pas contenir l'heure de la coupure.
  will: {
    topic: TOPICS.status,
    payload: JSON.stringify({ online: false }),
    qos: 1,
    retain: true, // l'app qui s'ouvre plus tard doit savoir que je suis hors ligne
  },

  // Par défaut, mqtt.js garde les messages QoS 0 pendant une coupure et les
  // envoie tous à la reconnexion. Je ne veux pas ça : des mesures vieilles de
  // plusieurs minutes arriveraient comme si elles étaient « actuelles ».
  queueQoSZero: false,
});

client.on("connect", () => {
  log(`Connecté au broker ${BROKER_URL}`);

  // T2 : j'annonce que je suis en ligne. Retained, pour que l'app le sache dès qu'elle s'abonne.
  publishJson(TOPICS.status, { online: true, fw: FIRMWARE_VERSION, ts: nowTs() }, { qos: 1, retain: true });

  // Je m'abonne à ce que l'app peut m'envoyer. QoS 1 : je ne veux rater ni une commande ni des seuils.
  // Les seuils sont retained : le broker m'envoie aussitôt le dernier profil connu.
  client.subscribe([TOPICS.cmd, TOPICS.thresholds], { qos: 1 }, (error) => {
    if (error) warn(`Abonnement impossible : ${error.message}`);
  });

  // À chaque (re)connexion je republie mon état, au cas où il aurait changé pendant la coupure.
  publishedState = null;
  updateState();
});

client.on("reconnect", () => warn("Broker injoignable, nouvelle tentative…"));

// Détection d'un DOUBLON d'identifiant.
// Si un autre boîtier se connecte avec le même identifiant, le broker me
// déconnecte (« session taken over »), je me reconnecte et c'est lui qui est
// éjecté, et ainsi de suite toutes les 2 s. Les deux boîtiers publient alors
// leurs mesures en alternance sur les mêmes topics : l'app reçoit un mélange
// sans aucun sens (fausses tendances de pression, fausses alertes).
// Une connexion qui tombe quelques secondes après avoir été acceptée, plusieurs
// fois de suite, trahit ce conflit : je préfère m'arrêter en le signalant.
let connectedAt = 0;
const quickDrops = [];
client.on("connect", () => {
  connectedAt = Date.now();
});
client.on("close", () => {
  if (connectedAt === 0) return;
  const lasted = Date.now() - connectedAt;
  connectedAt = 0;
  if (lasted > 5000) return; // connexion restée stable : coupure réseau ordinaire
  const now = Date.now();
  quickDrops.push(now);
  while (quickDrops.length > 0 && now - quickDrops[0] > 30_000) quickDrops.shift();
  if (quickDrops.length >= 3) {
    warn(
      `Un autre boîtier semble utiliser l'identifiant « ${DEVICE_ID} » (connexion reprise 3 fois en 30 s). ` +
        `Arrête l'autre faux boîtier ou débranche le vrai boîtier, ou lance celui-ci avec un autre identifiant : DEVICE_ID=box-02 npm start`,
    );
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.exit(2);
  }
});
client.on("offline", () => warn("Hors ligne : les LEDs continuent avec le calcul local"));
client.on("error", (error) => warn(`Erreur MQTT : ${error.message}`));

// ---------------------------------------------------------------------------
// Messages reçus
// ---------------------------------------------------------------------------

client.on("message", (topic, payload) => {
  // Un message vide sur un topic retained veut dire « efface le message retained » : rien à faire.
  if (payload.length === 0) return;

  let message;
  try {
    message = JSON.parse(payload.toString());
  } catch {
    warn(`Message ignoré sur ${topic} : ce n'est pas du JSON`);
    return;
  }

  if (topic === TOPICS.thresholds) handleThresholds(message);
  else if (topic === TOPICS.cmd) handleCommand(message);
});

/** T5 : nouveau profil de seuils envoyé par l'app (changement d'activité ou réglage). */
function handleThresholds(message) {
  if (!isValidThresholds(message)) {
    warn("Seuils ignorés : message invalide ou bornes incohérentes");
    return;
  }
  // Je ne compare pas les versions : chaque activité a sa propre numérotation,
  // et passer de « course v3 » à « pêche v1 » est un changement normal.
  thresholds = message;
  log(`Nouveau profil de seuils : ${message.activity} (version ${message.version})`);
  updateState();
}

/** T4 : commande de LED envoyée par l'app (par exemple : rouge pendant 30 min sur alerte orage). */
function handleCommand(message) {
  if (!isValidCommand(message)) {
    warn("Commande ignorée : message invalide");
    return;
  }

  // QoS 1 = « au moins une fois » : je peux recevoir la même commande deux fois.
  if (seenCommandIds.has(message.id)) return;
  seenCommandIds.add(message.id);
  if (seenCommandIds.size > 100) {
    // Je ne garde que les 100 dernières pour ne pas remplir la mémoire (un vrai ESP32 en a peu).
    seenCommandIds.delete(seenCommandIds.values().next().value);
  }

  activeCommand = { level: message.level, reason: message.reason };
  log(`Commande reçue : LED ${message.level} pendant ${message.duration_s} s (${message.reason})`);

  // À l'expiration, j'oublie la commande et je reviens à mon calcul local.
  // Comme ça, une commande « rouge » oubliée ne me bloque pas en rouge pour toujours.
  clearTimeout(commandTimer);
  commandTimer = setTimeout(() => {
    activeCommand = null;
    log("Commande expirée : retour au calcul local");
    updateState();
  }, message.duration_s * 1000);

  updateState();
}

// ---------------------------------------------------------------------------
// Calcul de l'état des LEDs
// ---------------------------------------------------------------------------

/**
 * Calcule la couleur des LEDs et publie T3 si elle a changé.
 *
 * Règle de sécurité : j'affiche le niveau le PLUS GRAVE entre mon calcul local
 * et la commande reçue. Une commande ne peut donc jamais me faire passer au
 * vert si je détecte moi-même un danger.
 */
function computeState() {
  const local = evaluate(lastTelemetry, thresholds);

  // Si la commande est au moins aussi grave que mon calcul local, c'est elle qui
  // explique la couleur (source « remote »). En cas d'égalité, je garde aussi mes
  // propres causes : « orage + humidité » est plus utile que l'une des deux seule.
  // (Avec une comparaison stricte, la cause affichée alternait à chaque mesure.)
  // Une commande « vert » n'explique rien : elle ne fait jamais passer en « remote ».
  if (activeCommand && activeCommand.level !== "green" && !isMoreSevere(local.level, activeCommand.level)) {
    const reasons = [activeCommand.reason];
    if (local.level === activeCommand.level) {
      for (const reason of local.reasons) if (!reasons.includes(reason)) reasons.push(reason);
    }
    return { level: activeCommand.level, source: "remote", reasons };
  }
  return { level: local.level, source: "local", reasons: local.reasons };
}

function updateState() {
  const state = computeState();

  // Je ne publie que les CHANGEMENTS : publier la même couleur toutes les 5 s ne sert à rien.
  const unchanged =
    publishedState !== null &&
    publishedState.level === state.level &&
    publishedState.source === state.source &&
    publishedState.reasons.join() === state.reasons.join();
  if (unchanged || !client.connected) return;

  // Retained : l'app qui s'ouvre doit connaître tout de suite la couleur actuelle.
  publishJson(TOPICS.state, { ts: nowTs(), ...state }, { qos: 1, retain: true });
  publishedState = state;
  log(`LED → ${state.level} (${state.source}${state.reasons.length ? ", " + state.reasons.join(", ") : ""})`);
}

// ---------------------------------------------------------------------------
// Boucle de mesure
// ---------------------------------------------------------------------------

setInterval(() => {
  lastTelemetry = weather.next();

  // T1 : QoS 0, pas retained. Une mesure perdue est remplacée 5 s plus tard,
  // et une vieille mesure ne doit jamais être prise pour la valeur actuelle.
  if (client.connected) {
    publishJson(TOPICS.telemetry, lastTelemetry, { qos: 0, retain: false });
  }

  // Mon calcul local tourne même sans réseau : c'est tout l'intérêt (D7).
  updateState();
  showTelemetry(lastTelemetry, computeState().level, SCENARIOS[weather.getScenario()].label, thresholds.activity);
}, TELEMETRY_INTERVAL_MS);

// ---------------------------------------------------------------------------
// Clavier (pilotage pendant la démo)
// ---------------------------------------------------------------------------

const KEYS = { n: "normal", f: "cold", h: "humid", s: "storm" };

if (process.stdin.isTTY) {
  // Mode « brut » : je reçois chaque touche tout de suite, sans attendre Entrée.
  process.stdin.setRawMode(true);
  process.stdin.setEncoding("utf8");
  process.stdin.resume();

  process.stdin.on("data", (key) => {
    if (KEYS[key]) {
      weather.setScenario(KEYS[key]);
      log(`Scénario météo : ${SCENARIOS[KEYS[key]].label}`);
    } else if (key === "k") {
      powerCut();
    } else if (key === "q" || key === "\u0003") {
      // \u0003 = Ctrl+C (en mode brut, je dois le gérer moi-même)
      shutdown();
    }
  });
}

/**
 * Simule une coupure de courant : je quitte SANS me déconnecter proprement.
 * Le broker voit la connexion tomber sans message DISCONNECT, et publie
 * mon Last Will ({ online: false }) à ma place. C'est ce que je veux tester.
 */
function powerCut() {
  warn("Coupure brutale ! Le broker va publier le Last Will.");
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  process.exit(1);
}

/**
 * Arrêt propre. Une déconnexion propre ne déclenche PAS le Last Will
 * (le broker considère que je suis parti volontairement) : j'annonce donc
 * moi-même que je passe hors ligne avant de me déconnecter.
 */
function shutdown() {
  log("Arrêt propre…");
  if (process.stdin.isTTY) process.stdin.setRawMode(false);

  if (!client.connected) process.exit(0);
  publishJson(TOPICS.status, { online: false }, { qos: 1, retain: true }, () => {
    client.end(false, {}, () => process.exit(0));
  });
}

// Arrêt demandé par le système (par exemple un `kill`) : je m'arrête proprement aussi.
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

// ---------------------------------------------------------------------------
// Petites fonctions utilitaires
// ---------------------------------------------------------------------------

/** Heure actuelle en secondes Unix, le format de tous les horodatages du contrat. */
function nowTs() {
  return Math.floor(Date.now() / 1000);
}

/** Publie un objet en JSON. */
function publishJson(topic, data, options, callback) {
  client.publish(topic, JSON.stringify(data), options, (error) => {
    if (error) warn(`Publication impossible sur ${topic} : ${error.message}`);
    callback?.();
  });
}

showHelp(DEVICE_ID, BROKER_URL);
