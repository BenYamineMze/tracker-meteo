#!/usr/bin/env node
/**
 * Ce que voit un espion sur le réseau : broker du lab (en clair) contre VPS (chiffré) — D41.
 *
 * Je place un relais entre le client et le broker, comme le ferait quelqu'un sur le même
 * Wi-Fi ou chez le fournisseur d'accès. Le relais recopie tous les octets qui passent.
 * Le client envoie exactement la même chose dans les deux cas : une connexion avec un
 * compte et un mot de passe de démonstration, puis une mesure.
 *
 *   - Lab : broker Mosquitto du cours, port 1883, sans TLS (doit tourner sur le Mac).
 *   - Prod : le VPS, en WSS sur le port 443, comme l'app.
 *
 * Aucun vrai secret : le mot de passe est inventé (le VPS le refuse, mais il a été envoyé,
 * c'est ce qui compte ici). Pas de vraie position non plus.
 *
 * Lancement : make capture-lab-prod. Variables : CAPTURE_HOTE, CAPTURE_LAB (127.0.0.1:1883).
 */
import { createRequire } from "node:module";
import net from "node:net";
import { mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(new URL("../mobile/package.json", import.meta.url));
const mqtt = require("mqtt");

const HOST = process.env.CAPTURE_HOTE || "vps125300.serveur-vps.net";
const [LAB_HOST, LAB_PORT] = (process.env.CAPTURE_LAB || "127.0.0.1:1883").split(":");
const USER = "sportif-demo";
const PASSWORD = "MotDePasse-Demo-42";
const MEASURE = JSON.stringify({ ts: 1765812000, temp_c: 21.4, hum_pct: 48, press_hpa: 1013.2 });
const SECRETS = { "nom du compte": USER, "mot de passe": PASSWORD, "mesure (temp_c)": "temp_c", "nom du topic": "devices/box-01" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Relais TCP qui garde une copie de ce que le client envoie et de ce qu'il reçoit. */
function startRelay(targetHost, targetPort) {
  const seen = { up: [], down: [] };
  const server = net.createServer((client) => {
    const upstream = net.connect(targetPort, targetHost);
    client.on("data", (d) => {
      seen.up.push(d);
      upstream.write(d);
    });
    upstream.on("data", (d) => {
      seen.down.push(d);
      client.write(d);
    });
    const close = () => {
      client.destroy();
      upstream.destroy();
    };
    client.on("close", close);
    upstream.on("close", close);
    client.on("error", close);
    upstream.on("error", close);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port, seen })));
}

/** Se connecte, publie une mesure, se déconnecte. Le résultat de la connexion importe peu. */
function session(url, extra) {
  return new Promise((resolve) => {
    const c = mqtt.connect(url, { clientId: "capture-demo", username: USER, password: PASSWORD, reconnectPeriod: 0, connectTimeout: 8000, ...extra });
    const end = (r) => {
      c.end(true);
      resolve(r);
    };
    c.once("connect", () => c.publish("devices/box-01/telemetry", MEASURE, { qos: 1 }, () => setTimeout(() => end("connecté, mesure publiée"), 300)));
    c.once("error", (e) => end(`connexion refusée (${e.message}), mais le paquet CONNECT est parti`));
    setTimeout(() => end("fin du délai"), 9000);
  });
}

/** Vue « hexdump » : 16 octets par ligne, caractères lisibles à droite. */
function hexdump(buf, max = 192) {
  const lines = [];
  for (let i = 0; i < Math.min(buf.length, max); i += 16) {
    const chunk = buf.subarray(i, Math.min(i + 16, buf.length, max));
    const hex = [...chunk].map((b) => b.toString(16).padStart(2, "0")).join(" ").padEnd(47);
    const txt = [...chunk].map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("");
    lines.push(`${i.toString(16).padStart(4, "0")}  ${hex}  ${txt}`);
  }
  if (buf.length > max) lines.push(`… (${buf.length - max} octets de plus)`);
  return lines.join("\n");
}

function analyse(label, seen) {
  const up = Buffer.concat(seen.up);
  const text = up.toString("latin1");
  const found = Object.entries(SECRETS).map(([what, value]) => ({ what, visible: text.includes(value) }));
  // Le nom du serveur part en clair dans le premier message TLS (SNI) : je le signale.
  const sni = text.includes(HOST);
  return { label, octets_envoyes: up.length, octets_recus: Buffer.concat(seen.down).length, found, sni, up };
}

const when = new Date();
console.log("Capture : ce qu'un espion sur le réseau verrait\n");

// 1. Lab du cours, en clair.
const lab = await startRelay(LAB_HOST, Number(LAB_PORT));
const labResult = await session(`mqtt://127.0.0.1:${lab.port}`, {});
await sleep(300);
lab.server.close();
const labA = analyse("Lab du cours (MQTT, port 1883, sans TLS)", lab.seen);
console.log(`Lab : ${labResult}`);

// 2. VPS, en WSS (le relais transmet les octets chiffrés sans pouvoir les lire).
const prod = await startRelay(HOST, 443);
// Le client vise le relais (127.0.0.1) mais vérifie le certificat au nom du VPS.
const prodResult = await session(`wss://127.0.0.1:${prod.port}/mqtt`, {
  wsOptions: { servername: HOST, headers: { host: HOST } },
});
await sleep(300);
prod.server.close();
const prodA = analyse("VPS (WSS, port 443, TLS)", prod.seen);
console.log(`VPS : ${prodResult}\n`);

for (const a of [labA, prodA]) {
  console.log(`${a.label} : ${a.octets_envoyes} octets envoyés`);
  for (const f of a.found) console.log(`  ${f.visible ? "LISIBLE  " : "invisible"}  ${f.what}`);
}

const md = [
  `# Capture lab contre prod — ${when.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`,
  "",
  "Un relais placé entre le client et le broker recopie les octets, comme un espion sur le même Wi-Fi. " +
    `Même client (bibliothèque MQTT de l'app), même compte de démonstration (\`${USER}\`, mot de passe inventé), même mesure. ` +
    "Script `scripts/capture-lab-prod.mjs` (`make capture-lab-prod`).",
  "",
  "| Ce que l'espion cherche | Lab (1883, en clair) | VPS (443, TLS) |",
  "|---|---|---|",
  ...labA.found.map((f, i) => `| ${f.what} | ${f.visible ? "**lisible**" : "invisible"} | ${prodA.found[i].visible ? "**lisible**" : "invisible"} |`),
  `| nom du serveur | — | ${prodA.sni ? "lisible (SNI du premier message TLS)" : "invisible"} |`,
  "",
  `Résultat des connexions : lab « ${labResult} » ; VPS « ${prodResult} ».`,
  "",
  `## Lab : premiers octets envoyés (${labA.octets_envoyes} au total)`,
  "",
  "```",
  hexdump(labA.up),
  "```",
  "",
  `## VPS : premiers octets envoyés (${prodA.octets_envoyes} au total)`,
  "",
  "Le début est le « bonjour » TLS (type 0x16), où seul le nom du serveur est lisible. Tout ce qui suit est chiffré (type 0x17).",
  "",
  "```",
  hexdump(prodA.up, 96),
  "```",
  "",
  "Limite : même chiffré, l'espion voit le nom du serveur, la taille des messages et leur rythme (une mesure toutes les 5 s).",
  "",
];
mkdirSync(new URL("../docs/mesures/", import.meta.url), { recursive: true });
const stamp = when.toISOString().slice(0, 16).replace(/[:T]/g, "-");
writeFileSync(new URL(`../docs/mesures/capture-lab-prod-${stamp}.md`, import.meta.url), md.join("\n"));
console.log(`\nRésultats : docs/mesures/capture-lab-prod-${stamp}.md`);
process.exit(0);
