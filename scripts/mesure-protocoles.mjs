#!/usr/bin/env node
/**
 * Mesure MQTT (WSS) contre HTTPS (interrogation régulière) sur le serveur en ligne — D40.
 *
 * Je compare les deux façons de faire arriver une mesure du boîtier sur le téléphone :
 *   - MQTT : le broker POUSSE la mesure à l'app dès qu'elle arrive (ce que fait le projet) ;
 *   - HTTP : l'app DEMANDE au serveur toutes les P secondes s'il y a du nouveau (polling).
 *
 * Deux axes, mesurés sur le vrai VPS, depuis le même réseau :
 *   1. la latence (temps entre l'envoi d'une mesure et sa réception par l'app) ;
 *   2. les octets échangés (ce qui coûte en forfait mobile et en batterie : la radio
 *      reste allumée tant qu'elle émet ou reçoit).
 *
 * Les octets sont comptés sur la connexion TCP elle-même : ils comprennent le
 * chiffrement TLS, les en-têtes HTTP, le cadrage WebSocket et les paquets MQTT.
 * Ils ne comprennent pas les en-têtes TCP/IP (environ 40 octets par paquet, des deux côtés).
 *
 * Lancement : make mesure-protocoles (le mot de passe du compte est demandé, rien n'est affiché).
 * Variables : MESURE_HOTE (défaut : le VPS), MESURE_COMPTE (défaut : mze), MESURE_MDP,
 *             MESURE_N (messages par série, défaut 100), MESURE_REPOS_S (défaut 65).
 * Option : --http-seulement (pas de compte nécessaire).
 */
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import readline from "node:readline";
import { mkdirSync, writeFileSync } from "node:fs";

// La bibliothèque MQTT est celle de l'app : même client, même comportement.
const require = createRequire(new URL("../mobile/package.json", import.meta.url));
const mqtt = require("mqtt");

const HOST = process.env.MESURE_HOTE || "vps125300.serveur-vps.net";
const USER = process.env.MESURE_COMPTE || "mze";
const N = Number(process.env.MESURE_N || 100);
const IDLE_S = Number(process.env.MESURE_REPOS_S || 65);
const GAP_MS = 200; // écart entre deux envois d'une série
const KEEPALIVE_S = 30; // le même que l'app (MqttContext)
const HTTP_ONLY = process.argv.includes("--http-seulement");

// Octets lisibles : « 1 842 Ko » plutôt que 1886400.
const human = (b) => (b >= 10000 ? `${Math.round(b / 1024).toLocaleString("fr-FR")} Ko` : `${b} octets`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Comptage des octets ───────────────────────────────────────────────────────
// J'ouvre moi-même la connexion TCP, puis je pose TLS dessus : les compteurs de la
// socket TCP donnent alors les octets réellement envoyés sur le réseau (chiffrés).
class CountingAgent extends https.Agent {
  constructor(options) {
    super(options);
    this.tcpSockets = [];
  }
  createConnection(options) {
    const tcp = net.connect(options.port || 443, options.host);
    this.tcpSockets.push(tcp);
    return tls.connect({ ...options, socket: tcp, servername: options.servername || options.host });
  }
  bytes() {
    let sent = 0;
    let received = 0;
    for (const s of this.tcpSockets) {
      sent += s.bytesWritten;
      received += s.bytesRead;
    }
    return { sent, received, total: sent + received };
  }
}
const diff = (a, b) => ({ sent: b.sent - a.sent, received: b.received - a.received, total: b.total - a.total });

// ── Statistiques ─────────────────────────────────────────────────────────────
function stats(values) {
  const v = [...values].sort((a, b) => a - b);
  const pick = (p) => v[Math.min(v.length - 1, Math.floor((p / 100) * v.length))];
  const mean = v.reduce((s, x) => s + x, 0) / v.length;
  const r = (x) => Math.round(x * 10) / 10;
  return { n: v.length, min: r(v[0]), mediane: r(pick(50)), moyenne: r(mean), p95: r(pick(95)), max: r(v[v.length - 1]) };
}

// Mot de passe tapé sans écho (jamais affiché ni écrit dans les résultats).
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = (s) => {
      if (!muted) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

// Une mesure comme celles du boîtier (même champs, mêmes tailles), plus un numéro
// pour retrouver l'heure d'envoi.
const measure = (n) =>
  JSON.stringify({ ts: Math.floor(Date.now() / 1000), temp_c: 21.4, hum_pct: 48, press_hpa: 1013.2, n });

// ── MQTT ─────────────────────────────────────────────────────────────────────
function connectMqtt(agent, password, label) {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(`wss://${HOST}/mqtt`, {
      clientId: `mesure-${label}-${Math.random().toString(16).slice(2, 8)}`,
      username: USER,
      password,
      keepalive: KEEPALIVE_S,
      clean: true,
      reconnectPeriod: 0,
      connectTimeout: 10000,
      wsOptions: { agent },
    });
    client.once("connect", () => resolve(client));
    client.once("error", (e) => reject(e));
  });
}

async function measureMqtt(password) {
  // Deux connexions : l'une joue le boîtier, l'autre le téléphone. Je compte les
  // octets côté téléphone. Topic de partage du compte (seul espace où il peut à la
  // fois écrire et lire), avec un code au hasard : personne d'autre n'y est abonné.
  const topic = `share/mesure-${Math.random().toString(16).slice(2, 10)}/telemetry`;
  const appAgent = new CountingAgent({ keepAlive: true });
  const boxAgent = new CountingAgent({ keepAlive: true });

  const t0 = performance.now();
  const app = await connectMqtt(appAgent, password, "app");
  const connectMs = performance.now() - t0;
  const box = await connectMqtt(boxAgent, password, "boitier");

  const result = { connexion: { ms: Math.round(connectMs), octets: appAgent.bytes() }, series: {} };

  for (const qos of [0, 1]) {
    await new Promise((res, rej) => app.subscribe(topic, { qos }, (e) => (e ? rej(e) : res())));
    await sleep(500);
    const sentAt = new Map();
    const latencies = [];
    const onMessage = (_t, payload) => {
      const n = JSON.parse(payload.toString()).n;
      if (sentAt.has(n)) latencies.push(performance.now() - sentAt.get(n));
    };
    app.on("message", onMessage);

    const before = appAgent.bytes();
    for (let n = 0; n < N; n++) {
      sentAt.set(n, performance.now());
      box.publish(topic, measure(n), { qos });
      await sleep(GAP_MS);
    }
    await sleep(2000); // les derniers messages (et leurs accusés en QoS 1)
    const bytes = diff(before, appAgent.bytes());
    app.removeListener("message", onMessage);
    await new Promise((res) => app.unsubscribe(topic, () => res()));

    result.series[`qos${qos}`] = {
      recus: latencies.length,
      envoyes: N,
      latence_ms: stats(latencies),
      octets_par_mesure: Math.round(bytes.total / N),
      octets: bytes,
    };
    console.log(
      `  QoS ${qos} : ${latencies.length}/${N} reçus, latence médiane ${result.series[`qos${qos}`].latence_ms.mediane} ms, ` +
        `${result.series[`qos${qos}`].octets_par_mesure} octets par mesure côté téléphone`,
    );
  }

  // Coût au repos : rien à transmettre, seulement le maintien de la connexion (PINGREQ).
  console.log(`  repos : ${IDLE_S} s sans message…`);
  const idleBefore = appAgent.bytes();
  await sleep(IDLE_S * 1000);
  const idle = diff(idleBefore, appAgent.bytes());
  result.repos = { duree_s: IDLE_S, octets: idle, octets_par_heure: Math.round((idle.total / IDLE_S) * 3600) };

  app.end(true);
  box.end(true);
  return result;
}

// ── HTTP ─────────────────────────────────────────────────────────────────────
// Une requête courte vers l'API du VPS (même Caddy, même certificat). /v1/health
// répond {"ok": true} : une réponse PLUS PETITE qu'une vraie mesure, et sans
// authentification. C'est donc un avantage donné à HTTP.
function get(agent) {
  return new Promise((resolve, reject) => {
    const t = performance.now();
    const req = https.get({ host: HOST, path: "/v1/health", agent, headers: { "user-agent": "tracker-mesure" } }, (res) => {
      res.resume();
      res.on("end", () => resolve({ ms: performance.now() - t, status: res.statusCode }));
    });
    req.on("error", reject);
  });
}

async function measureHttp() {
  const result = {};

  // a) Connexion gardée ouverte (keep-alive) : le meilleur cas pour HTTP.
  const kept = new CountingAgent({ keepAlive: true, maxSockets: 1 });
  await get(kept); // ouverture de la connexion, comptée à part
  const afterOpen = kept.bytes();
  const rtts = [];
  for (let i = 0; i < N; i++) {
    const r = await get(kept);
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    rtts.push(r.ms);
    await sleep(GAP_MS);
  }
  const keptBytes = diff(afterOpen, kept.bytes());
  kept.destroy();
  result.keep_alive = {
    ouverture_octets: afterOpen,
    duree_ms: stats(rtts),
    octets_par_requete: Math.round(keptBytes.total / N),
    octets: keptBytes,
  };
  console.log(
    `  keep-alive : aller-retour médian ${result.keep_alive.duree_ms.mediane} ms, ${result.keep_alive.octets_par_requete} octets par requête`,
  );

  // b) Nouvelle connexion à chaque fois : ce qui arrive quand le téléphone a coupé la
  //    connexion entre deux interrogations (mise en veille de la radio, changement de réseau).
  const fresh = [];
  const freshBytes = [];
  const nFresh = Math.min(N, 20);
  for (let i = 0; i < nFresh; i++) {
    const agent = new CountingAgent({ keepAlive: false });
    const r = await get(agent);
    fresh.push(r.ms);
    await sleep(300); // laisse la fermeture se terminer avant de lire les compteurs
    freshBytes.push(agent.bytes().total);
    agent.destroy();
  }
  result.sans_keep_alive = {
    duree_ms: stats(fresh),
    octets_par_requete: Math.round(freshBytes.reduce((s, x) => s + x, 0) / nFresh),
  };
  console.log(
    `  nouvelle connexion : médiane ${result.sans_keep_alive.duree_ms.mediane} ms, ${result.sans_keep_alive.octets_par_requete} octets par requête`,
  );
  return result;
}

// ── Modèle du polling, à partir des mesures ──────────────────────────────────
// Une mesure arrive au serveur à un instant quelconque ; la prochaine interrogation
// arrive entre 0 et P secondes plus tard (P/2 en moyenne), puis la réponse revient.
// Latence ≈ attente + aller-retour (même chemin que MQTT : boîtier → serveur → app).
// Octets : l'app interroge 3600/P fois par heure, qu'il y ait du nouveau ou non.
function pollingModel(http, mqttRes) {
  const rtt = http.keep_alive.duree_ms.mediane;
  const perReq = http.keep_alive.octets_par_requete;
  const rows = [1, 5, 10, 30].map((P) => ({
    periode_s: P,
    latence_moyenne_ms: Math.round((P * 1000) / 2 + rtt),
    latence_max_ms: Math.round(P * 1000 + http.keep_alive.duree_ms.p95),
    octets_par_heure_keep_alive: Math.round((3600 / P) * perReq),
    octets_par_heure_sans_keep_alive: Math.round((3600 / P) * http.sans_keep_alive.octets_par_requete),
  }));
  const out = { periodes: rows };
  if (mqttRes) {
    // Le boîtier envoie une mesure toutes les 5 s : 720 par heure.
    const q0 = mqttRes.series.qos0.octets_par_mesure;
    // + le maintien de connexion, qui continue pendant la sortie (le téléphone ne fait que recevoir).
    out.mqtt_octets_par_heure_actif = Math.round(720 * q0 + mqttRes.repos.octets_par_heure);
    out.mqtt_octets_par_heure_repos = mqttRes.repos.octets_par_heure;
  }
  return out;
}

// ── Programme principal ──────────────────────────────────────────────────────
const when = new Date();
console.log(`Mesure MQTT / HTTP vers ${HOST} (${N} messages par série)\n`);

let mqttRes = null;
if (!HTTP_ONLY) {
  const password = process.env.MESURE_MDP || (await askHidden(`Mot de passe du compte « ${USER} » : `));
  console.log("MQTT (WSS, comme l'app) :");
  mqttRes = await measureMqtt(password);
}
console.log("HTTPS (/v1/health) :");
const httpRes = await measureHttp();
const model = pollingModel(httpRes, mqttRes);

const results = {
  date: when.toISOString(),
  hote: HOST,
  reseau: process.env.MESURE_RESEAU || "non précisé",
  messages_par_serie: N,
  mqtt: mqttRes,
  http: httpRes,
  modele_polling: model,
};

// Résumé lisible, pour la décision D40 et la diapo.
const lines = [];
lines.push(`# Mesure MQTT / HTTP — ${when.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`);
lines.push("");
lines.push(`Serveur : \`${HOST}\` · réseau : ${results.reseau} · ${N} messages par série · script \`scripts/mesure-protocoles.mjs\`.`);
lines.push("");
if (mqttRes) {
  lines.push("## MQTT poussé par le broker (WSS, client de l'app)");
  lines.push("");
  lines.push("| Série | Reçus | Latence médiane | p95 | max | Octets par mesure (téléphone) |");
  lines.push("|---|---|---|---|---|---|");
  for (const [k, s] of Object.entries(mqttRes.series)) {
    lines.push(`| ${k.toUpperCase()} | ${s.recus}/${s.envoyes} | ${s.latence_ms.mediane} ms | ${s.latence_ms.p95} ms | ${s.latence_ms.max} ms | ${s.octets_par_mesure} |`);
  }
  lines.push("");
  lines.push(`Connexion : ${mqttRes.connexion.ms} ms, ${mqttRes.connexion.octets.total} octets (TLS + WebSocket + CONNECT). ` +
    `Repos : ${mqttRes.repos.octets.total} octets en ${IDLE_S} s, soit **${human(mqttRes.repos.octets_par_heure)} par heure** (maintien de connexion).`);
  lines.push("");
}
lines.push("## HTTPS (une requête courte)");
lines.push("");
lines.push("| Cas | Durée médiane | p95 | Octets par requête |");
lines.push("|---|---|---|---|");
lines.push(`| Connexion gardée (keep-alive) | ${httpRes.keep_alive.duree_ms.mediane} ms | ${httpRes.keep_alive.duree_ms.p95} ms | ${httpRes.keep_alive.octets_par_requete} |`);
lines.push(`| Nouvelle connexion à chaque fois | ${httpRes.sans_keep_alive.duree_ms.mediane} ms | ${httpRes.sans_keep_alive.duree_ms.p95} ms | ${httpRes.sans_keep_alive.octets_par_requete} |`);
lines.push("");
lines.push("## Si l'app interrogeait le serveur toutes les P secondes (calculé à partir des mesures)");
lines.push("");
lines.push("| P | Latence moyenne | Latence max | Octets par heure (keep-alive) | Octets par heure (sans keep-alive) |");
lines.push("|---|---|---|---|---|");
for (const r of model.periodes) {
  lines.push(`| ${r.periode_s} s | ${r.latence_moyenne_ms} ms | ${r.latence_max_ms} ms | ${human(r.octets_par_heure_keep_alive)} | ${human(r.octets_par_heure_sans_keep_alive)} |`);
}
if (mqttRes) {
  lines.push("");
  lines.push(`MQTT, pour comparer : **${human(model.mqtt_octets_par_heure_actif)} par heure** pendant une sortie ` +
    `(720 mesures en QoS 0), **${human(model.mqtt_octets_par_heure_repos)}** quand il n'y a rien à transmettre.`);
}
lines.push("");

mkdirSync(new URL("../docs/mesures/", import.meta.url), { recursive: true });
const stamp = when.toISOString().slice(0, 16).replace(/[:T]/g, "-");
writeFileSync(new URL(`../docs/mesures/protocoles-${stamp}.json`, import.meta.url), JSON.stringify(results, null, 2) + "\n");
writeFileSync(new URL(`../docs/mesures/protocoles-${stamp}.md`, import.meta.url), lines.join("\n"));
console.log(`\nRésultats : docs/mesures/protocoles-${stamp}.md (et .json)`);
process.exit(0);
