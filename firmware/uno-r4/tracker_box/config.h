// Configuration du boîtier : identifiant, topics, rythmes, broches.
#pragma once

// Identifiant du boîtier : il apparaît dans tous les topics (devices/{id}/...).
// C'est aussi mon identifiant de client MQTT. Le faux boîtier utilise le MÊME
// identifiant de client : si les deux tournent en même temps, le broker les
// fait se déconnecter mutuellement, et le faux boîtier s'arrête (décision D17).
#define DEVICE_ID "box-01"

// Version du firmware, publiée dans le message `status`.
#define FIRMWARE_VERSION "0.2.1-uno-r4"

// ---------------------------------------------------------------------------
// Sécurité (décision D22)
// ---------------------------------------------------------------------------

// 1 : broker sécurisé du lab (enrôlement par CSR, puis MQTT en mTLS, port annoncé
//     par le service, 8884). DEVICE_ID est alors le nom à faire approuver.
// 0 : broker de développement, sans chiffrement ni authentification (port 1883).
#ifndef SECURE_MQTT
#define SECURE_MQTT 1
#endif

// Emplacement de ma clé privée dans l'élément sécurisé du module ESP32-S3.
// Différent de celui du sketch du lab (200), pour ne pas écraser sa clé.
const int KEY_SLOT = 210;

// 1 : générer une NOUVELLE clé au démarrage (il faudra refaire approuver
//     l'empreinte). 0 : garder la clé existante (cas normal).
#define FORCE_NEW_KEY 0

// Topics du contrat MQTT (docs/architecture.md).
#define TOPIC_TELEMETRY  "devices/" DEVICE_ID "/telemetry"         // T1 : je publie mes mesures
#define TOPIC_STATUS     "devices/" DEVICE_ID "/status"            // T2 : je dis si je suis en ligne
#define TOPIC_STATE      "devices/" DEVICE_ID "/state"             // T3 : je publie la couleur de mes LEDs
#define TOPIC_CMD    "devices/" DEVICE_ID "/cmd"           // T4 : j'écoute les commandes
#define TOPIC_THRESHOLDS "devices/" DEVICE_ID "/config/thresholds" // T5 : j'écoute les seuils

// Une mesure toutes les 5 s (contrat T1).
const unsigned long TELEMETRY_INTERVAL_MS = 5000;

// Keep-alive MQTT : sans nouvelles pendant 1,5 × ce délai, le broker publie
// mon Last Will. Bas (10 s) pour voir le « hors ligne » arriver vite en démo.
const unsigned long KEEPALIVE_MS = 10000;

// Attente maximale d'une réponse du broker. Doit rester sous 1,5 × KEEPALIVE_MS (15 s) :
// sinon la boucle reste figée assez longtemps pour que le broker me coupe (D39).
const unsigned long MQTT_TIMEOUT_MS = 5000;

// Délai entre deux tentatives de reconnexion (Wi-Fi ou broker).
const unsigned long RETRY_INTERVAL_MS = 5000;

// Broches des LEDs externes (avec une résistance de 220 Ω chacune).
// Sans LEDs branchées, ces broches ne servent à rien : la matrice affiche le niveau.
const int PIN_LED_GREEN = 9;
const int PIN_LED_ORANGE = 10;
const int PIN_LED_RED = 11;

// Capteur physique DHT11 (température + humidité), broche de données.
// Pas 0/1 (liaison série) ni 9/10/11 (LEDs).
const int DHT_PIN = 2;

// Au démarrage : 1 = mesures réelles du DHT11 (pression simulée, le DHT11 ne la
// mesure pas), 0 = tout simulé. On bascule à tout moment depuis le moniteur série :
// « r » = capteur réel, « n / f / h » = scénario simulé, « s » = orage.
#define START_WITH_REAL_SENSOR 1

// Après ce nombre d'échecs de lecture d'affilée (5 s chacun), je bascule en
// simulation pour que la démo continue, et je le signale.
const int MAX_SENSOR_FAILURES = 3;
