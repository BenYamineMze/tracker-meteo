// Enrôlement du boîtier auprès du service du lab sécurisé (décision D22).
//
// Principe (même que le lab du cours, lab-secured-v3) :
//   1. ma clé privée P-256 naît dans l'élément sécurisé du module ESP32-S3 et
//      n'en sort jamais ; je calcule l'empreinte de ma clé publique ;
//   2. j'envoie mon nom et une demande de certificat (CSR) en HTTPS, en
//      vérifiant le serveur avec la CA épinglée (ca_pin.h) ;
//   3. un administrateur compare l'empreinte affichée sur mon moniteur série
//      avec celle de la page admin, et approuve ;
//   4. je reçois mon certificat (court), la CA et l'adresse du broker ;
//   5. je me connecte au broker en mTLS : mon certificat + ma clé.
//
// Différence avec le sketch du lab : je GARDE ma clé d'un démarrage à l'autre.
// Après une coupure de courant, je renvoie la même demande et le service me
// rend directement mon certificat déjà approuvé : pas besoin de refaire
// approuver l'empreinte. Pour repartir de zéro (nouvelle clé), mettre
// FORCE_NEW_KEY à 1 dans config.h, téléverser, puis le remettre à 0.
#pragma once

#include <Arduino_SecureElement.h>
#include <ArduinoJson.h>
#include <WiFiS3.h>
#include <WiFiSSLClient.h>
#include <utility/SElementCSR.h>

#include "ca_pin.h"
#include "config.h"
#include "secrets.h"

namespace enrollment {

enum class Step { NEED_KEY, NEED_REQUEST, AWAITING, APPROVED, REJECTED };

// Le firmware de la puce Wi-Fi convertit le certificat en PEM dans un tampon de
// 1024 octets : au-delà d'environ 714 octets en DER, setEccSlot échoue (noté dans le lab).
const size_t CERT_DER_MAX = 714;

Step step = Step::NEED_KEY;
char fingerprint[65] = "";
char csrPem[700] = "";
byte certDer[CERT_DER_MAX];
size_t certDerLen = 0;
char caPem[2048] = "";
char mqttHost[64] = "";
int mqttPort = 0;
unsigned long expiresAt = 0;  // heure Unix d'expiration du certificat
char rejection[64] = "";

// Réponse HTTP brute : tampon statique, pour ne pas fragmenter la mémoire (32 Ko de RAM).
char rx[6144];

// ---------------------------------------------------------------------------
// Petits outils
// ---------------------------------------------------------------------------

int base64Value(char c) {
  if (c >= 'A' && c <= 'Z') return c - 'A';
  if (c >= 'a' && c <= 'z') return c - 'a' + 26;
  if (c >= '0' && c <= '9') return c - '0' + 52;
  if (c == '+') return 62;
  if (c == '/') return 63;
  return -1;
}

/** Le certificat arrive en PEM (texte base64) ; la puce Wi-Fi le veut en DER (binaire). */
bool pemToDer(const char* pem, byte* out, size_t outMax, size_t& outLen) {
  const char* begin = strstr(pem, "-----BEGIN CERTIFICATE-----");
  const char* end = strstr(pem, "-----END CERTIFICATE-----");
  if (begin == nullptr || end == nullptr) return false;
  begin = strchr(begin, '\n');
  if (begin == nullptr || end < begin) return false;
  uint32_t acc = 0;
  int bits = 0;
  outLen = 0;
  for (const char* p = begin; p < end && *p != '='; p++) {
    int v = base64Value(*p);
    if (v < 0) continue;  // retours à la ligne
    acc = (acc << 6) | (uint32_t)v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      if (outLen >= outMax) return false;
      out[outLen++] = (byte)((acc >> bits) & 0xFF);
    }
  }
  return outLen > 0;
}

/** « 2026-11-26T20:12:34+00:00 » → heure Unix (le service donne l'heure en UTC). */
unsigned long parseIsoUtc(const char* text) {
  int y, mo, d, h, mi, s;
  if (text == nullptr || sscanf(text, "%d-%d-%dT%d:%d:%d", &y, &mo, &d, &h, &mi, &s) != 6) return 0;
  // Nombre de jours depuis le 1er janvier 1970 (algorithme « days from civil »).
  y -= mo <= 2;
  long era = (y >= 0 ? y : y - 399) / 400;
  long yoe = y - era * 400;
  long doy = (153L * (mo + (mo > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  long doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  long days = era * 146097 + doe - 719468;
  return (unsigned long)(days * 86400L + h * 3600L + mi * 60L + s);
}

void reject(const char* why) {
  step = Step::REJECTED;
  strncpy(rejection, why, sizeof(rejection) - 1);
  Serial.print("! Enrolement refuse : ");
  Serial.println(why);
  Serial.println("  Corriger, puis appuyer sur RESET.");
}

// ---------------------------------------------------------------------------
// 1. Clé et demande de certificat
// ---------------------------------------------------------------------------

/** Prépare ma clé (conservée ou nouvelle), mon CSR et mon empreinte. */
bool prepareKey() {
  if (!SecureElement.begin()) {
    Serial.println("! Element securise indisponible (firmware de la puce Wi-Fi trop ancien ?)");
    return false;
  }

  // Ai-je déjà une clé dans mon emplacement ? Si oui, je la garde.
  byte xy[64];
  bool haveKey = !FORCE_NEW_KEY && SecureElement.generatePublicKey(KEY_SLOT, xy);
  Serial.println(haveKey ? "Cle existante conservee (emplacement " + String(KEY_SLOT) + ")"
                         : "Nouvelle cle P-256 generee dans l'element securise");

  ECP256Certificate csr;
  csr.begin();
  csr.setSubjectCommonName(DEVICE_ID);  // le service l'ignore et impose le nom approuvé
  if (!SElementCSR::build(SecureElement, csr, KEY_SLOT, !haveKey)) {
    Serial.println("! Generation de la cle ou signature du CSR impossible");
    return false;
  }
  String pem = csr.getCSRPEM();
  if (pem.length() == 0 || pem.length() + 1 > sizeof(csrPem)) return false;
  memcpy(csrPem, pem.c_str(), pem.length() + 1);

  // Empreinte = SHA-256 de la clé publique au format SubjectPublicKeyInfo (comme le service).
  if (!SecureElement.generatePublicKey(KEY_SLOT, xy)) return false;
  static const byte SPKI_P256_PREFIX[] = {
    0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
    0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00, 0x04};
  byte spki[sizeof(SPKI_P256_PREFIX) + 64];
  memcpy(spki, SPKI_P256_PREFIX, sizeof(SPKI_P256_PREFIX));
  memcpy(spki + sizeof(SPKI_P256_PREFIX), xy, 64);
  byte hash[32];
  if (!SecureElement.SHA256(spki, sizeof(spki), hash)) return false;
  for (int i = 0; i < 32; i++) snprintf(fingerprint + i * 2, 3, "%02x", hash[i]);
  return true;
}

/** Affiche l'empreinte à comparer par l'administrateur, en 4 blocs de 16 caractères. */
void printFingerprint() {
  Serial.println("=========================================================");
  Serial.println("  DEMANDE D'ENROLEMENT");
  Serial.print("  nom       : ");
  Serial.println(DEVICE_ID);
  Serial.print("  empreinte : ");
  for (int i = 0; i < 4; i++) {
    Serial.write(fingerprint + i * 16, 16);
    Serial.print(i < 3 ? " " : "\n");
  }
  Serial.println("  Comparer avec la page admin, puis approuver.");
  Serial.println("=========================================================");
}

// ---------------------------------------------------------------------------
// 2. Échange HTTPS avec le service d'enrôlement
// ---------------------------------------------------------------------------

/** Envoie une requête HTTPS et place la réponse dans rx. Renvoie false si le serveur est injoignable. */
bool https(const char* method, const String& path, const String& body, int& status, const char*& response) {
  WiFiSSLClient client;
  client.setCACert(ENROLL_CA_PEM);  // je n'accepte QUE le serveur signé par la CA du lab
  if (!client.connect(ENROLL_HOST, ENROLL_PORT)) {
    // Diagnostic : une simple connexion TCP sur le même port distingue
    // « le Mac est injoignable » de « le certificat du serveur est refusé ».
    WiFiClient probe;
    bool reachable = probe.connect(ENROLL_HOST, ENROLL_PORT);
    probe.stop();
    Serial.println(reachable
                       ? "! Service joignable, mais son certificat est refuse (CA, nom ou date du certificat)"
                       : "! Service d'enrolement injoignable (meme reseau ? service lance ? adresse ENROLL_HOST ?)");
    return false;
  }
  String head = String(method) + " " + path + " HTTP/1.0\r\nHost: " + ENROLL_HOST + "\r\nConnection: close\r\n";
  if (body.length() > 0) {
    head += "Content-Type: application/json\r\nContent-Length: " + String(body.length()) + "\r\n";
  }
  head += "\r\n";
  client.write(reinterpret_cast<const uint8_t*>(head.c_str()), head.length());
  if (body.length() > 0) client.write(reinterpret_cast<const uint8_t*>(body.c_str()), body.length());

  size_t length = 0;
  unsigned long lastByte = millis();
  while (millis() - lastByte < 15000) {
    int n = client.available();
    if (n > 0) {
      if (length + (size_t)n >= sizeof(rx)) {
        client.stop();
        Serial.println("! Reponse du service trop grande");
        return false;
      }
      int got = client.read(reinterpret_cast<uint8_t*>(rx) + length, (size_t)n);
      if (got > 0) {
        length += got;
        lastByte = millis();
      }
    } else if (!client.connected()) {
      break;
    } else {
      delay(10);
    }
  }
  client.stop();
  rx[length] = '\0';

  char* split = strstr(rx, "\r\n\r\n");
  if (split == nullptr || strncmp(rx, "HTTP/", 5) != 0) return false;
  const char* space = strchr(rx, ' ');
  status = space ? atoi(space + 1) : 0;
  response = split + 4;
  return true;
}

/** Lit le « paquet » reçu après l'accord : certificat, CA, broker, topics. */
void takeBundle(JsonDocument& doc) {
  const char* deviceId = doc["device_id"];
  if (deviceId == nullptr || strcmp(deviceId, DEVICE_ID) != 0) return reject("nom approuve different");

  // Les topics annoncés doivent être exactement ceux de mon contrat (config.h).
  JsonObjectConst topics = doc["mqtt"]["topics"];
  const char* expected[][2] = {{"telemetry", TOPIC_TELEMETRY}, {"status", TOPIC_STATUS},
                               {"state", TOPIC_STATE},         {"cmd", TOPIC_CMD},
                               {"thresholds", TOPIC_THRESHOLDS}};
  for (auto& pair : expected) {
    const char* announced = topics[pair[0]];
    if (announced == nullptr || strcmp(announced, pair[1]) != 0) return reject("topics annonces inattendus");
  }

  const char* cert = doc["cert_pem"];
  if (cert == nullptr || !pemToDer(cert, certDer, sizeof(certDer), certDerLen)) {
    return reject("certificat absent ou trop long");
  }
  const char* ca = doc["ca_pem"];
  const char* host = doc["mqtt"]["host"];
  mqttPort = doc["mqtt"]["port"] | 0;
  if (ca == nullptr || strlen(ca) >= sizeof(caPem) || host == nullptr || strlen(host) >= sizeof(mqttHost) ||
      mqttPort <= 0 || mqttPort > 65535) {
    return reject("configuration MQTT incomplete");
  }
  strcpy(caPem, ca);
  strcpy(mqttHost, host);
  expiresAt = parseIsoUtc(doc["expires_at"]);

  step = Step::APPROVED;
  Serial.print("Enrolement approuve : certificat de ");
  Serial.print(certDerLen);
  Serial.print(" octets, valable jusqu'a ");
  Serial.println(doc["expires_at"].as<const char*>());
  Serial.print("Broker : ");
  Serial.print(mqttHost);
  Serial.print(":");
  Serial.println(mqttPort);
}

/** Interprète la réponse du service (demande ou suivi). */
void handleResponse(int status, const char* response) {
  JsonDocument doc;
  if (deserializeJson(doc, response) != DeserializationError::Ok) {
    Serial.println("! Reponse du service illisible");
    return;
  }
  if (status == 400 || status == 409) return reject(doc["error"] | "demande refusee");
  if (status == 404) {  // demande inconnue (expirée après 30 min) : je la renvoie
    step = Step::NEED_REQUEST;
    return;
  }
  const char* decision = doc["status"];
  if (decision == nullptr) return;
  if (strcmp(decision, "pending") == 0) {
    step = Step::AWAITING;
  } else if (strcmp(decision, "approved") == 0) {
    takeBundle(doc);
  } else {
    reject(decision);  // rejected, revoked
  }
}

// ---------------------------------------------------------------------------
// 3. Avancer d'une étape (appelée régulièrement par loop())
// ---------------------------------------------------------------------------

/**
 * Fait avancer l'enrôlement. Renvoie true une fois approuvé.
 * Le Wi-Fi et l'heure doivent être prêts : sans heure juste, le certificat
 * du serveur ne peut pas être vérifié et la connexion HTTPS échoue.
 */
bool advance() {
  static unsigned long lastReminder = 0;
  switch (step) {
    case Step::NEED_KEY:
      if (!prepareKey()) {
        reject("cle ou CSR impossible");
        return false;
      }
      printFingerprint();
      step = Step::NEED_REQUEST;
      return false;

    case Step::NEED_REQUEST: {
      String body;
      JsonDocument request;
      request["name"] = DEVICE_ID;
      request["csr_pem"] = csrPem;
      serializeJson(request, body);
      int status = 0;
      const char* response = nullptr;
      if (https("POST", "/v1/enroll", body, status, response)) handleResponse(status, response);
      if (step == Step::AWAITING) {
        Serial.println("En attente de l'approbation de l'empreinte...");
        lastReminder = millis();
      }
      return step == Step::APPROVED;
    }

    case Step::AWAITING: {
      int status = 0;
      const char* response = nullptr;
      if (https("GET", String("/v1/enroll/") + fingerprint, "", status, response)) handleResponse(status, response);
      // Toutes les 30 s, je réaffiche l'empreinte : le moniteur a pu être ouvert après coup.
      if (step == Step::AWAITING && millis() - lastReminder > 30000) {
        printFingerprint();
        lastReminder = millis();
      }
      return step == Step::APPROVED;
    }

    case Step::APPROVED:
      return true;

    case Step::REJECTED:
      return false;
  }
  return false;
}

/** Vrai si le certificat a expiré (il faudra le faire réapprouver : revoke puis approve). */
bool certificateExpired(unsigned long nowUnix) { return expiresAt != 0 && nowUnix != 0 && nowUnix >= expiresAt; }

}  // namespace enrollment
