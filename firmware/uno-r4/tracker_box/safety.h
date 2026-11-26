// Calcul local du niveau de sécurité (décision D7 : les LEDs marchent même sans réseau).
//
// IMPORTANT : même règle que l'app (mobile/src/lib/safety.ts) et que le faux
// boîtier (firmware/simulator/src/safety.js). Si je change la règle ici, je dois
// la changer aux deux autres endroits.
#pragma once

#include <ArduinoJson.h>

enum Level { GREEN = 0, ORANGE = 1, RED = 2 };

inline const char* levelName(Level level) {
  return level == RED ? "red" : level == ORANGE ? "orange" : "green";
}

/** Convertit "green" / "orange" / "red" ; renvoie false si le texte est inconnu. */
inline bool parseLevel(const char* text, Level& out) {
  if (text == nullptr) return false;
  if (strcmp(text, "green") == 0) { out = GREEN; return true; }
  if (strcmp(text, "orange") == 0) { out = ORANGE; return true; }
  if (strcmp(text, "red") == 0) { out = RED; return true; }
  return false;
}

inline Level worstLevel(Level a, Level b) { return a >= b ? a : b; }

/** Bornes d'une grandeur. NAN = borne absente (non contrôlée). */
struct Bounds {
  float redBelow = NAN;
  float orangeBelow = NAN;
  float orangeAbove = NAN;
  float redAbove = NAN;
};

/** Profil de seuils d'une activité (topic T5). */
struct Thresholds {
  int version = 0;
  char activity[12] = "run";
  Bounds temp;
  Bounds hum;
};

/** Profil au démarrage, tant que l'app n'a pas envoyé le sien (= profil « course »). */
inline Thresholds defaultThresholds() {
  Thresholds t;
  t.temp.redBelow = -15; t.temp.orangeBelow = -5; t.temp.orangeAbove = 25; t.temp.redAbove = 30;
  t.hum.orangeAbove = 80; t.hum.redAbove = 90;
  return t;
}

/** Résultat d'une évaluation : niveau + causes (au plus 3). */
struct Evaluation {
  Level level = GREEN;
  const char* reasons[3];
  int reasonCount = 0;
  void addReason(const char* reason) { if (reasonCount < 3) reasons[reasonCount++] = reason; }
};

/** Quelle borne a été franchie : -1 en dessous, +1 au-dessus, 0 aucune. */
inline Level check(float value, const Bounds& b, int& crossed) {
  crossed = 0;
  if (!isnan(b.redBelow) && value < b.redBelow) { crossed = -1; return RED; }
  if (!isnan(b.redAbove) && value > b.redAbove) { crossed = 1; return RED; }
  if (!isnan(b.orangeBelow) && value < b.orangeBelow) { crossed = -1; return ORANGE; }
  if (!isnan(b.orangeAbove) && value > b.orangeAbove) { crossed = 1; return ORANGE; }
  return GREEN;
}

/** Évalue une mesure avec un profil : rouge si une borne rouge est franchie, sinon orange, sinon vert. */
inline Evaluation evaluate(float tempC, float humPct, const Thresholds& t) {
  Evaluation e;
  int crossed;
  Level temp = check(tempC, t.temp, crossed);
  if (crossed < 0) e.addReason("temp_low");
  if (crossed > 0) e.addReason("temp_high");
  Level hum = check(humPct, t.hum, crossed);
  if (crossed != 0) e.addReason("hum_high");
  e.level = worstLevel(temp, hum);
  return e;
}

// ---------------------------------------------------------------------------
// Validation des messages reçus.
// Je ne fais pas confiance aux messages du réseau : le broker est encore ouvert
// à tous. Un message mal formé ne doit ni planter le boîtier, ni lui donner des
// seuils absurdes.
// ---------------------------------------------------------------------------

/** Lit une borne facultative : absente = NAN ; présente mais pas un nombre = invalide. */
inline bool readBound(JsonObjectConst obj, const char* key, float& out) {
  JsonVariantConst v = obj[key];
  if (v.isNull()) { out = NAN; return true; }
  if (!v.is<float>()) return false;
  out = v.as<float>();
  return isfinite(out);
}

inline bool readBounds(JsonVariantConst v, Bounds& b) {
  if (!v.is<JsonObjectConst>()) return false;
  JsonObjectConst o = v.as<JsonObjectConst>();
  if (!readBound(o, "red_below", b.redBelow) || !readBound(o, "orange_below", b.orangeBelow) ||
      !readBound(o, "orange_above", b.orangeAbove) || !readBound(o, "red_above", b.redAbove)) {
    return false;
  }
  // Ordre obligatoire : rouge bas < orange bas < orange haut < rouge haut.
  float values[4] = {b.redBelow, b.orangeBelow, b.orangeAbove, b.redAbove};
  float previous = NAN;
  for (float value : values) {
    if (isnan(value)) continue;
    if (!isnan(previous) && !(previous < value)) return false;
    previous = value;
  }
  return true;
}

/** Vérifie et lit un message T5 `config/thresholds`. */
inline bool parseThresholds(JsonDocument& doc, Thresholds& out) {
  const char* activity = doc["activity"];
  if (!doc["version"].is<int>() || activity == nullptr) return false;
  if (strcmp(activity, "run") != 0 && strcmp(activity, "hike") != 0 && strcmp(activity, "fishing") != 0) {
    return false;
  }
  Thresholds t;
  t.version = doc["version"].as<int>();
  strncpy(t.activity, activity, sizeof(t.activity) - 1);
  if (!readBounds(doc["temp_c"], t.temp) || !readBounds(doc["hum_pct"], t.hum)) return false;
  out = t;
  return true;
}
