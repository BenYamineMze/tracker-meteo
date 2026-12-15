// Firmware du vrai boîtier — Arduino UNO R4 WiFi.
//
// Il respecte le même contrat MQTT que le faux boîtier (docs/architecture.md) :
//   - je publie mes mesures toutes les 5 s                       → T1 telemetry
//   - je dis si je suis en ligne (le broker dit si je disparais)  → T2 status (+ Last Will)
//   - je calcule la couleur de mes LEDs et je la publie           → T3 state
//   - j'obéis aux commandes de l'app                              → T4 cmd
//   - j'applique les seuils envoyés par l'app                     → T5 config/thresholds
//
// Sécurité (D22, SECURE_MQTT dans config.h) : avant de parler au broker, je
// m'enrôle (enrollment.h), puis je me connecte en mTLS avec mon certificat.
//
// Avant de compiler : copier secrets.example.h en secrets.h et le remplir ;
// en mode sécurisé, copier aussi backend/secure/wokwi/ca_pin.h dans ce dossier.
// Moniteur série (115 200 bauds) : n / f / h / s changent la météo simulée.

#include "ArduinoGraphics.h"     // à inclure AVANT Arduino_LED_Matrix
#include "Arduino_LED_Matrix.h"
#include <ArduinoJson.h>
#include <ArduinoMqttClient.h>
#include <WiFiS3.h>

#include "config.h"
#if SECURE_MQTT
#include "enrollment.h"
#endif
#include "matrix_icons.h"
#include "safety.h"
#include "real_sensor.h"
#include "secrets.h"
#include "sim_weather.h"

// ---------------------------------------------------------------------------
// État du boîtier
// ---------------------------------------------------------------------------

// La connexion réseau, gérée par la puce Wi-Fi (ESP32-S3) :
// chiffrée (TLS) en mode sécurisé, en clair sinon.
#if SECURE_MQTT
WiFiSSLClient network;
#else
WiFiClient network;
#endif
MqttClient mqtt(network);      // le client MQTT, qui parle à travers cette connexion
ArduinoLEDMatrix matrix;
SimWeather weather;
RealSensor sensor;
// true : température et humidité viennent du DHT11 ; false : tout est simulé.
bool useRealSensor = START_WITH_REAL_SENSOR;

Measure lastMeasure = {17, 60, 1015};
Thresholds thresholds = defaultThresholds();

/** Commande de LED reçue (T4) : elle s'applique jusqu'à son expiration. */
struct Command {
  bool active = false;
  Level level = GREEN;
  char reason[16] = "";
  unsigned long expiresAt = 0;  // en millis()
} command;

/** Identifiants des dernières commandes : en QoS 1, une commande peut arriver deux fois. */
char seenIds[10][24];
int seenNext = 0;

/** Dernier état publié sur T3, pour ne republier qu'en cas de changement. */
bool statePublished = false;
// Pendant la réception d'un message (onMqttMessage), je ne publie rien : la bibliothèque
// attendrait l'accusé de réception du broker sans pouvoir le lire, et resterait bloquée
// (D39). Je note seulement qu'il faudra publier, et la boucle principale le fait.
bool inMqttCallback = false;
bool statePending = false;
Level publishedLevel = GREEN;
bool publishedRemote = false;
String publishedReasons = "";

/** Heure Unix : donnée par le réseau à la connexion, puis entretenue avec millis(). */
unsigned long epochBase = 0;
unsigned long millisAtEpoch = 0;

unsigned long lastMeasureAt = 0;
unsigned long lastAttemptAt = 0;
unsigned long lastDisplayAt = 0;
bool showOfflineIcon = false;

// Détection d'un doublon d'identifiant (même principe que le faux boîtier, D17).
unsigned long mqttConnectedAt = 0;
bool wasMqttConnected = false;
unsigned long quickDrops[3] = {0, 0, 0};

// ---------------------------------------------------------------------------
// Petites fonctions utilitaires
// ---------------------------------------------------------------------------

/** Heure Unix en secondes, ou 0 tant que l'heure n'a pas été obtenue. */
unsigned long unixNow() {
  if (epochBase == 0) return 0;
  return epochBase + (millis() - millisAtEpoch) / 1000;
}

/** Demande l'heure au réseau (la puce Wi-Fi interroge un serveur de temps). */
void syncTime() {
  for (int attempt = 0; attempt < 5 && epochBase == 0; attempt++) {
    unsigned long t = WiFi.getTime();
    if (attempt == 0) {
      Serial.print("Heure brute recue : ");
      Serial.println(t);
    }
    if (t > 1600000000UL) {  // une date plausible (après 2020)
      epochBase = t;
      millisAtEpoch = millis();
      Serial.print("Heure obtenue : ");
      Serial.println(t);
    } else {
      delay(1000);
    }
  }
  if (epochBase == 0) Serial.println("! Heure indisponible : les mesures ne seront pas publiees");
}

/** Publie un document JSON sur un topic. */
void publishJson(const char* topic, JsonDocument& doc, bool retain, uint8_t qos) {
  char buffer[384];
  size_t length = serializeJson(doc, buffer, sizeof(buffer));
  mqtt.beginMessage(topic, length, retain, qos);
  mqtt.write(reinterpret_cast<const uint8_t*>(buffer), length);
  mqtt.endMessage();
}

/**
 * Nombre avec une décimale, écrit tel quel dans le JSON (ex. 16.9).
 * serialized() insère le texte sans le transformer : sinon un nombre à virgule
 * flottante pourrait s'écrire 16.899999.
 */
SerializedValue<String> oneDecimal(float value) {
  return serialized(String(value, 1));
}

// ---------------------------------------------------------------------------
// Couleur des LEDs
// ---------------------------------------------------------------------------

/**
 * Calcule la couleur. Règle de sécurité : j'affiche le niveau le PLUS GRAVE
 * entre mon calcul local et la commande reçue. Une commande au moins aussi
 * grave que mon calcul devient la source (« remote ») ; à égalité, je garde
 * aussi mes propres causes. Une commande « vert » n'explique rien.
 */
void computeState(Level& level, bool& remote, String& reasons) {
  Evaluation local = evaluate(lastMeasure.tempC, lastMeasure.humPct, thresholds);
  reasons = "";
  if (command.active && command.level != GREEN && !(local.level > command.level)) {
    level = command.level;
    remote = true;
    reasons = command.reason;
    if (local.level == command.level) {
      for (int i = 0; i < local.reasonCount; i++) {
        if (strcmp(local.reasons[i], command.reason) != 0) reasons += String(",") + local.reasons[i];
      }
    }
  } else {
    level = local.level;
    remote = false;
    for (int i = 0; i < local.reasonCount; i++) {
      if (i > 0) reasons += ",";
      reasons += local.reasons[i];
    }
  }
}

/**
 * Une mesure. La simulation avance toujours (c'est elle qui fournit la pression,
 * que le DHT11 ne mesure pas). En mode réel, je remplace la température et
 * l'humidité par celles du capteur.
 */
Measure readMeasure() {
  Measure m = weather.next();
  if (!useRealSensor) return m;

  float t, h;
  if (sensor.read(t, h)) {
    m.tempC = t;
    m.humPct = h;
    return m;
  }

  // Lecture ratée : je garde la dernière vraie valeur plutôt qu'une valeur simulée
  // qui se ferait passer pour une mesure.
  Serial.println("! DHT11 : lecture impossible (fils ? broche " + String(DHT_PIN) + " ?)");
  m.tempC = lastMeasure.tempC;
  m.humPct = lastMeasure.humPct;
  if (sensor.consecutiveFailures() >= MAX_SENSOR_FAILURES) {
    // Capteur absent ou débranché : je passe en simulation pour que la démo continue.
    useRealSensor = false;
    Serial.println("! DHT11 muet : je passe en mesures SIMULEES (touche r pour reessayer)");
  }
  return m;
}

/** D'où viennent les mesures affichées : capteur réel ou scénario simulé. */
String sourceLabel() {
  if (useRealSensor) {
    return weather.getScenario() == STORM ? "DHT11 + orage simule" : "DHT11";
  }
  return String("simule : ") + scenarioName(weather.getScenario());
}

/** Allume la bonne LED externe et affiche l'icône du niveau sur la matrice. */
void showLevel(Level level) {
  digitalWrite(PIN_LED_GREEN, level == GREEN ? HIGH : LOW);
  digitalWrite(PIN_LED_ORANGE, level == ORANGE ? HIGH : LOW);
  digitalWrite(PIN_LED_RED, level == RED ? HIGH : LOW);
  if (level == RED) matrix.renderBitmap(ICON_DANGER, 8, 12);
  else if (level == ORANGE) matrix.renderBitmap(ICON_WARNING, 8, 12);
  else matrix.renderBitmap(ICON_OK, 8, 12);
}

/** Recalcule la couleur, met à jour les LEDs et publie T3 si elle a changé. */
void updateState() {
  Level level;
  bool remote;
  String reasons;
  computeState(level, remote, reasons);
  showLevel(level);  // les LED changent tout de suite, même pendant une réception
  if (inMqttCallback) {
    statePending = true;  // publié par loop(), juste après mqtt.poll()
    return;
  }

  bool unchanged = statePublished && level == publishedLevel && remote == publishedRemote &&
                   reasons == publishedReasons;
  if (unchanged || !mqtt.connected() || unixNow() == 0) return;

  JsonDocument doc;
  doc["ts"] = unixNow();
  doc["level"] = levelName(level);
  doc["source"] = remote ? "remote" : "local";
  JsonArray list = doc["reasons"].to<JsonArray>();
  int start = 0;
  while (start < (int)reasons.length()) {
    int comma = reasons.indexOf(',', start);
    if (comma < 0) comma = reasons.length();
    list.add(reasons.substring(start, comma));
    start = comma + 1;
  }
  // Retained : l'app qui s'ouvre doit connaître tout de suite la couleur actuelle.
  publishJson(TOPIC_STATE, doc, true, 1);

  statePublished = true;
  publishedLevel = level;
  publishedRemote = remote;
  publishedReasons = reasons;
  Serial.print("LED -> ");
  Serial.print(levelName(level));
  Serial.print(remote ? " (remote" : " (local");
  if (reasons.length() > 0) Serial.print(", " + reasons);
  Serial.println(")");
}

// ---------------------------------------------------------------------------
// Messages reçus
// ---------------------------------------------------------------------------

/** T5 : nouveau profil de seuils envoyé par l'app. */
void handleThresholds(JsonDocument& doc) {
  Thresholds received;
  if (!parseThresholds(doc, received)) {
    Serial.println("! Seuils ignores : message invalide ou bornes incoherentes");
    return;
  }
  thresholds = received;
  Serial.print("Nouveau profil de seuils : ");
  Serial.println(thresholds.activity);
  updateState();
}

/** T4 : commande de LED envoyée par l'app. */
void handleCommand(JsonDocument& doc) {
  const char* id = doc["id"];
  const char* reason = doc["reason"];
  Level level;
  float duration = doc["duration_s"] | -1.0f;
  if (id == nullptr || reason == nullptr || !parseLevel(doc["level"], level) || duration <= 0 ||
      duration > 24 * 3600 || strlen(id) >= sizeof(seenIds[0])) {
    Serial.println("! Commande ignoree : message invalide");
    return;
  }

  // QoS 1 = « au moins une fois » : j'ignore une commande déjà reçue.
  for (auto& seen : seenIds) {
    if (strcmp(seen, id) == 0) return;
  }
  strncpy(seenIds[seenNext], id, sizeof(seenIds[0]) - 1);
  seenNext = (seenNext + 1) % 10;  // je ne garde que les 10 dernières (peu de mémoire)

  // Une commande moins grave ne remplace pas une commande plus grave encore active :
  // un « orange » arrivé après un « rouge » ne doit pas adoucir l'alerte en cours.
  if (command.active && level < command.level) {
    Serial.print("Commande ");
    Serial.print(levelName(level));
    Serial.println(" ignoree : une commande plus grave est encore active");
    return;
  }

  command.active = true;
  command.level = level;
  strncpy(command.reason, reason, sizeof(command.reason) - 1);
  command.reason[sizeof(command.reason) - 1] = '\0';
  // À l'expiration, je reviens à mon calcul local : une commande oubliée ne me bloque pas.
  command.expiresAt = millis() + (unsigned long)(duration * 1000);
  Serial.print("Commande recue : LED ");
  Serial.print(levelName(level));
  Serial.print(" pendant ");
  Serial.print((int)duration);
  Serial.println(" s");
  updateState();
}

/** Appelée par la bibliothèque MQTT à chaque message reçu. */
void onMqttMessage(int size) {
  String topic = mqtt.messageTopic();
  // Un message vide sur un topic retained = « efface » : rien à faire.
  // Un message trop long ne respecte pas le contrat : je le jette.
  if (size <= 0 || size > 511) {
    while (mqtt.available()) mqtt.read();
    return;
  }
  char payload[512];
  int length = mqtt.read(reinterpret_cast<uint8_t*>(payload), size);
  payload[length] = '\0';

  JsonDocument doc;
  if (deserializeJson(doc, payload) != DeserializationError::Ok) {
    Serial.println("! Message ignore : ce n'est pas du JSON");
    return;
  }
  inMqttCallback = true;
  if (topic == TOPIC_THRESHOLDS) handleThresholds(doc);
  else if (topic == TOPIC_CMD) handleCommand(doc);
  inMqttCallback = false;
}

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------

void connectWifi() {
  Serial.print("Connexion au Wi-Fi « ");
  Serial.print(WIFI_SSID);
  Serial.println(" »...");
  if (WiFi.begin(WIFI_SSID, WIFI_PASS) != WL_CONNECTED) {
    Serial.println("! Wi-Fi injoignable (nom, mot de passe, ou reseau 5 GHz ?)");
    return;
  }
  // L'adresse IP arrive parfois un peu après l'association (DHCP) : je l'attends.
  unsigned long start = millis();
  while (WiFi.localIP() == IPAddress(0, 0, 0, 0) && millis() - start < 8000) delay(100);
  Serial.print("Wi-Fi connecte, mon adresse IP : ");
  Serial.println(WiFi.localIP());
  // La puce Wi-Fi a son propre firmware : WiFi.getTime() demande au moins la 0.5.0.
  Serial.print("Firmware de la puce Wi-Fi : ");
  Serial.println(WiFi.firmwareVersion());
  syncTime();
}

void connectMqtt() {
  mqtt.setId(DEVICE_ID);
  mqtt.setKeepAliveInterval(KEEPALIVE_MS);
  // Attente maximale d'une réponse du broker (CONNACK, accusé d'un envoi QoS 1).
  // 30 s par défaut : sur une connexion morte, chaque envoi QoS 1 figeait la boucle
  // 30 s, plus que les 15 s au bout desquelles le broker me coupe (D39).
  mqtt.setConnectionTimeout(MQTT_TIMEOUT_MS);
  mqtt.setCleanSession(true);

  // Last Will : confié au broker DÈS la connexion. S'il me perd sans que je me sois
  // déconnecté proprement (coupure de courant, plus de réseau), c'est lui qui le
  // publiera. Retained : une app qui s'ouvre plus tard saura que je suis hors ligne.
  mqtt.beginWill(TOPIC_STATUS, true, 1);
  mqtt.print("{\"online\":false}");
  mqtt.endWill();

#if SECURE_MQTT
  // Un certificat expiré est refusé par le broker : inutile d'essayer.
  if (enrollment::certificateExpired(unixNow())) {
    Serial.println("! Certificat expire : sur le Mac, revoke puis RESET du boitier et nouvelle approbation");
    lastAttemptAt = millis() + 55000;  // je ne réessaie qu'une fois par minute
    return;
  }
  // mTLS : je vérifie le broker avec la CA reçue, et je lui présente mon
  // certificat ; la clé privée correspondante reste dans l'élément sécurisé.
  network.setCACert(enrollment::caPem);
  network.setEccSlot(KEY_SLOT, enrollment::certDer, (int)enrollment::certDerLen);
  const char* host = enrollment::mqttHost;
  const int port = enrollment::mqttPort;
#else
  const char* host = BROKER_HOST;
  const int port = BROKER_PORT;
#endif

  Serial.print("Connexion au broker ");
  Serial.print(host);
  Serial.print(":");
  Serial.print(port);
  Serial.println(SECURE_MQTT ? " (mTLS)..." : " (non securise)...");
  if (!mqtt.connect(host, port)) {
    Serial.print("! Broker injoignable, code ");
    Serial.println(mqtt.connectError());
    return;
  }
  Serial.println("Connecte au broker");
  mqttConnectedAt = millis();

  // T2 : j'annonce que je suis en ligne (retained).
  JsonDocument doc;
  doc["online"] = true;
  doc["fw"] = FIRMWARE_VERSION;
  doc["ts"] = unixNow();
  publishJson(TOPIC_STATUS, doc, true, 1);

  // QoS 1 : je ne veux rater ni une commande ni des seuils. Les seuils sont
  // retained : le broker m'envoie aussitôt le dernier profil connu.
  mqtt.subscribe(TOPIC_CMD, 1);
  mqtt.subscribe(TOPIC_THRESHOLDS, 1);

  // Je republie mon état : il a pu changer pendant la coupure.
  statePublished = false;
  updateState();
}

/**
 * Doublon d'identifiant : si un autre boîtier (ou le faux boîtier) utilise
 * « box-01 », le broker me déconnecte dès qu'il se connecte. Une connexion qui
 * tombe moins de 5 s après avoir été acceptée, 3 fois en 30 s, trahit ce conflit :
 * je le signale et je patiente 30 s avant de réessayer.
 */
void watchDuplicates() {
  bool connected = mqtt.connected();
  if (wasMqttConnected && !connected && millis() - mqttConnectedAt < 5000) {
    quickDrops[0] = quickDrops[1];
    quickDrops[1] = quickDrops[2];
    quickDrops[2] = millis();
    if (quickDrops[0] != 0 && quickDrops[2] - quickDrops[0] < 30000) {
      Serial.println("! Un autre boitier semble utiliser l'identifiant " DEVICE_ID
                     " (le faux boitier tourne-t-il ?). Nouvelle tentative dans 30 s.");
      lastAttemptAt = millis() + 25000;  // le délai normal (5 s) s'ajoute : 30 s
      quickDrops[0] = quickDrops[1] = quickDrops[2] = 0;
    }
  }
  wasMqttConnected = connected;
}

// ---------------------------------------------------------------------------
// Programme principal
// ---------------------------------------------------------------------------

void setup() {
  Serial.begin(115200);
  delay(1500);  // laisse le temps d'ouvrir le moniteur série
  Serial.println("Tracker Meteo - boitier " DEVICE_ID " (firmware " FIRMWARE_VERSION ")");

  pinMode(PIN_LED_GREEN, OUTPUT);
  pinMode(PIN_LED_ORANGE, OUTPUT);
  pinMode(PIN_LED_RED, OUTPUT);
  matrix.begin();
  randomSeed(analogRead(A0));  // broche en l'air : un peu de hasard pour la météo simulée
  sensor.begin();

  // La puce Wi-Fi a son propre firmware : je préviens s'il est trop ancien.
  Serial.print("Firmware Wi-Fi : ");
  Serial.print(WiFi.firmwareVersion());
  Serial.print(" (dernier : " WIFI_FIRMWARE_LATEST_VERSION ")");
  Serial.println();

  mqtt.onMessage(onMqttMessage);
  showLevel(GREEN);

#if SECURE_MQTT
  // Ma clé et ma demande de certificat ne dépendent pas du réseau : je les
  // prépare tout de suite, et j'affiche l'empreinte à faire approuver.
  enrollment::advance();
#endif
  Serial.println("Touches : r capteur reel, n normal, f froid, h humide (simules), s orage, c efface la commande de l'app");
}

void loop() {
  // 1. Le client MQTT doit être « nourri » souvent : il lit les messages reçus
  //    et envoie les « ping » du keep-alive.
  mqtt.poll();
  watchDuplicates();
  // État à publier, noté pendant la réception d'un message (D39).
  if (statePending) {
    statePending = false;
    updateState();
  }

  // 2. (Re)connexion, au plus une tentative toutes les 5 s.
  if ((long)(millis() - lastAttemptAt) >= (long)RETRY_INTERVAL_MS) {
    if (WiFi.status() != WL_CONNECTED) {
      lastAttemptAt = millis();
      connectWifi();
    } else if (unixNow() == 0) {
      // Sans heure juste, impossible de vérifier un certificat : je la redemande.
      lastAttemptAt = millis();
      syncTime();
#if SECURE_MQTT
    } else if (enrollment::step == enrollment::Step::REJECTED) {
      // Enrôlement refusé : je continue mes mesures locales, sans réseau, jusqu'au RESET.
#endif
    } else if (!mqtt.connected()) {
      lastAttemptAt = millis();
#if SECURE_MQTT
      // Pas encore de certificat : une étape d'enrôlement (demande, puis suivi).
      if (!enrollment::advance()) return;
#endif
      connectMqtt();
    }
  }

  // 3. Une mesure toutes les 5 s. Le calcul local tourne même sans réseau (D7).
  if (millis() - lastMeasureAt >= TELEMETRY_INTERVAL_MS) {
    lastMeasureAt = millis();
    lastMeasure = readMeasure();

    if (mqtt.connected() && unixNow() != 0) {
      // T1 : QoS 0, pas retained. Une mesure perdue est remplacée 5 s plus tard,
      // et une vieille mesure ne doit jamais passer pour la valeur actuelle.
      JsonDocument doc;
      doc["ts"] = unixNow();
      doc["temp_c"] = oneDecimal(lastMeasure.tempC);
      doc["hum_pct"] = (int)round(lastMeasure.humPct);
      doc["press_hpa"] = oneDecimal(lastMeasure.pressHpa);
      publishJson(TOPIC_TELEMETRY, doc, false, 0);
    }
    updateState();

    Serial.print(String(lastMeasure.tempC, 1) + " C  " + String((int)round(lastMeasure.humPct)) + " %  " +
                 String(lastMeasure.pressHpa, 1) + " hPa  [" + sourceLabel() +
                 " / profil " + thresholds.activity + "]");
    // La couleur RÉELLE de la LED, à chaque ligne : le scénario dit quelle météo je
    // simule, pas quelle LED est allumée (une commande de l'app peut l'aggraver).
    Level shown;
    bool shownRemote;
    String shownReasons;
    computeState(shown, shownRemote, shownReasons);
    Serial.print("  LED " + String(levelName(shown)) + (shownRemote ? " (app" : " (local"));
    if (shownReasons.length() > 0) Serial.print(", " + shownReasons);
    Serial.print(")");
    Serial.println(mqtt.connected() ? "" : "  (hors ligne)");
  }

  // 4. Expiration de la commande reçue.
  if (command.active && (long)(millis() - command.expiresAt) >= 0) {
    command.active = false;
    Serial.println("Commande expiree : retour au calcul local");
    updateState();
  }

  // 5. Sans réseau, la matrice alterne l'icône du niveau et « ... » toutes les 2 s.
  if (millis() - lastDisplayAt >= 2000) {
    lastDisplayAt = millis();
    if (!mqtt.connected()) {
      showOfflineIcon = !showOfflineIcon;
      bool enrolling = false;
#if SECURE_MQTT
      // En attente d'approbation : un cadenas plutôt que « ... ».
      enrolling = enrollment::step != enrollment::Step::APPROVED;
#endif
      // renderBitmap est une macro : un tableau par appel, pas d'opérateur « ? : ».
      if (!showOfflineIcon) updateState();
      else if (enrolling) matrix.renderBitmap(ICON_LOCK, 8, 12);
      else matrix.renderBitmap(ICON_OFFLINE, 8, 12);
    }
  }

  // 6. Pilotage de la météo simulée depuis le moniteur série.
  while (Serial.available()) {
    char key = Serial.read();
    Scenario next = weather.getScenario();
    if (key == 'r') {
      // Retour au capteur réel : température et humidité du DHT11, pression stable.
      useRealSensor = true;
      weather.setScenario(NORMAL);
      Serial.println("Mesures reelles : DHT11 (pression simulee, stable)");
      lastMeasureAt = millis() - TELEMETRY_INTERVAL_MS;
      continue;
    }
    // n / f / h : scénario de démo, tout est simulé.
    // s (orage) : seule la PRESSION chute ; en mode réel, je garde la vraie
    // température et la vraie humidité (démo « vraie mesure + orage simulé »).
    if (key == 'n' || key == 'f' || key == 'h') useRealSensor = false;
    if (key == 'n') next = NORMAL;
    else if (key == 'f') next = COLD;
    else if (key == 'h') next = HUMID;
    else if (key == 's') next = STORM;
    else if (key == 'c') {
      // Démo : j'efface la commande reçue de l'app pour repartir de mon calcul local.
      // Dans la vraie vie, la commande garde le rouge 30 min même si l'orage semble passé.
      command.active = false;
      Serial.println("Commande de l'app effacee : retour au calcul local");
      updateState();
      continue;
    } else continue;
    weather.setScenario(next);
    Serial.print("Scenario meteo : ");
    Serial.println(sourceLabel());
    // Je force une mesure au prochain tour de boucle : la nouvelle météo est publiée
    // et la LED recalculée tout de suite, sans attendre les 5 s habituelles.
    lastMeasureAt = millis() - TELEMETRY_INTERVAL_MS;
  }
}
