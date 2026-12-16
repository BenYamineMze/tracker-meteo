#!/usr/bin/env node
/**
 * Un abonnement large (#) ne donne pas accès aux messages interdits — D41.
 *
 * Le pentest du VPS a montré que Mosquitto ACCEPTE l'abonnement de « mze » à `#` ou à
 * `devices/#`. Ce n'est pas une faille si le broker vérifie les droits de lecture
 * message par message, au moment de livrer. Sur le VPS je ne peux pas le prouver : aucun
 * message n'y passe sur un topic interdit à « mze » (il n'y a qu'un boîtier).
 *
 * Je le prouve donc sur une copie jetable du broker : même image (eclipse-mosquitto:2.0.20,
 * celle du VPS), même fichier de droits (`backend/secure/mosquitto/acl-app`), plus un compte
 * de test qui publie partout. Mots de passe tirés au hasard, jamais affichés, conteneur
 * supprimé à la fin.
 *
 * Lancement : make test-acl
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(new URL("../mobile/package.json", import.meta.url));
const mqtt = require("mqtt");

const IMAGE = "eclipse-mosquitto:2.0.20";
const PORT = 18831;
const NAME = `tracker-test-acl-${process.pid}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), "tracker-acl-"));
const pw = { mze: randomBytes(12).toString("hex"), emetteur: randomBytes(12).toString("hex") };
const acl = readFileSync(new URL("../backend/secure/mosquitto/acl-app", import.meta.url), "utf8");
writeFileSync(join(dir, "acl"), `${acl}\n# Compte de test : publie partout (n'existe que dans ce conteneur)\nuser emetteur\ntopic write #\n`);
writeFileSync(join(dir, "mosquitto.conf"), "listener 1883\nallow_anonymous false\npassword_file /mosquitto/config/passwd\nacl_file /mosquitto/config/acl\npersistence false\n");
writeFileSync(join(dir, "passwd"), "");
const docker = (...args) => execFileSync("docker", args, { stdio: ["ignore", "pipe", "pipe"] }).toString();

let failed = false;
try {
  for (const [user, pass] of Object.entries(pw)) {
    docker("run", "--rm", "-v", `${dir}:/mosquitto/config`, IMAGE, "mosquitto_passwd", "-b", "/mosquitto/config/passwd", user, pass);
  }
  docker("run", "-d", "--name", NAME, "-p", `127.0.0.1:${PORT}:1883`, "-v", `${dir}:/mosquitto/config`, IMAGE);
  await sleep(1500);

  const connect = (user) =>
    new Promise((res, rej) => {
      const c = mqtt.connect(`mqtt://127.0.0.1:${PORT}`, { username: user, password: pw[user], protocolVersion: 5, reconnectPeriod: 0 });
      c.once("connect", () => res(c));
      c.once("error", rej);
    });
  const spy = await connect("mze");
  const sender = await connect("emetteur");

  const granted = await new Promise((res) => spy.subscribe(["#", "devices/#"], { qos: 1 }, (_e, g) => res(g.map((x) => `${x.topic} → ${x.qos}`))));
  const received = [];
  spy.on("message", (topic) => received.push(topic));

  // Ce que l'émetteur publie, et si « mze » a le droit de le lire d'après acl-app.
  const plan = [
    ["devices/box-02/telemetry", false],
    ["devices/box-02/status", false],
    ["devices/box-02/cmd", false],
    ["autre/chose", false],
    ["devices/box-01/telemetry", true],
    ["share/abc123/status", true],
  ];
  for (const [topic] of plan) await new Promise((res) => sender.publish(topic, '{"test":true}', { qos: 1 }, res));
  await sleep(1500);

  console.log(`Abonnements de « mze » : ${granted.join(" ; ")} (acceptés, comme sur le VPS)\n`);
  const lines = [];
  for (const [topic, allowed] of plan) {
    const got = received.includes(topic);
    const ok = got === allowed;
    if (!ok) failed = true;
    const line = `${ok ? "✅" : "❌"} ${topic} : ${got ? "livré" : "pas livré"} (attendu : ${allowed ? "livré" : "pas livré"})`;
    lines.push(line);
    console.log(line);
  }
  spy.end(true);
  sender.end(true);

  const when = new Date();
  const md = [
    `# Droits appliqués à la livraison — ${when.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`,
    "",
    `Copie jetable du broker (\`${IMAGE}\`, même version que le VPS) avec le fichier de droits \`acl-app\` du projet. ` +
      "« mze » s'abonne à `#` et `devices/#` ; un compte de test publie sur des topics permis et interdits. Script `scripts/test-acl-livraison.mjs` (`make test-acl`).",
    "",
    `Abonnements : ${granted.join(" ; ")} → **acceptés** (comme sur le VPS).`,
    "",
    ...lines.map((l) => `- ${l}`),
    "",
    failed ? "**Échec : un message interdit a été livré.**" : "**Conclusion : l'abonnement large est accepté, mais Mosquitto vérifie les droits de lecture à chaque message. Rien d'interdit n'est livré.**",
    "",
  ];
  mkdirSync(new URL("../docs/mesures/", import.meta.url), { recursive: true });
  const stamp = when.toISOString().slice(0, 16).replace(/[:T]/g, "-");
  writeFileSync(new URL(`../docs/mesures/acl-livraison-${stamp}.md`, import.meta.url), md.join("\n"));
  console.log(`\nRésultats : docs/mesures/acl-livraison-${stamp}.md`);
} finally {
  try {
    docker("rm", "-f", NAME);
  } catch {}
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
