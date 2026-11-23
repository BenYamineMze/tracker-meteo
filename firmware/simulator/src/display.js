// Affichage dans le terminal : c'est l'équivalent de mes LEDs physiques,
// plus un petit journal de ce que fait le boîtier.

const LED = { green: "🟢", orange: "🟠", red: "🔴" };

const ACTIVITY_LABELS = { run: "course", hike: "rando", fishing: "pêche" };

/** Heure locale courte pour préfixer chaque ligne du journal. */
function time() {
  return new Date().toLocaleTimeString("fr-FR");
}

/** Une ligne par mesure envoyée : LED, valeurs, scénario et profil en cours. */
export function showTelemetry(telemetry, level, scenarioLabel, activity) {
  const temp = telemetry.temp_c.toFixed(1).padStart(5);
  const hum = String(telemetry.hum_pct).padStart(3);
  const press = telemetry.press_hpa.toFixed(1);
  console.log(
    `${time()}  ${LED[level]}  ${temp} °C  ${hum} %  ${press} hPa   ` +
      `[météo : ${scenarioLabel} · profil : ${ACTIVITY_LABELS[activity]}]`,
  );
}

/** Un événement important (connexion, commande reçue, changement de LED…). */
export function log(message) {
  console.log(`${time()}  ›  ${message}`);
}

/** Un problème qui n'arrête pas le boîtier (message invalide, perte de connexion…). */
export function warn(message) {
  console.warn(`${time()}  ⚠  ${message}`);
}

/** Aide affichée au démarrage. */
export function showHelp(deviceId, brokerUrl) {
  console.log(`
Faux boîtier « ${deviceId} » → ${brokerUrl}

Touches :
  n  météo normale        f  froid
  h  chaud et humide      s  orage (chute de pression accélérée)
  k  coupure brutale (teste le Last Will)
  q  arrêt propre
`);
}

export { LED };
