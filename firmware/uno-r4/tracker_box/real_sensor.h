// Capteur PHYSIQUE : DHT11 (module bleu fourni par l'école).
//
// Ce qu'il mesure : température (0 à 50 °C, ± 2 °C) et humidité (20 à 90 %, ± 5 %).
// Ce qu'il NE mesure PAS : la pression. Or c'est la chute de pression qui annonce
// l'orage. La pression reste donc SIMULÉE (sim_weather.h), même en mode réel :
//   - mode réel   : température + humidité du DHT11, pression simulée ;
//   - mode simulé : les trois grandeurs simulées (démo pilotée au clavier).
// Avec un BME280 (qui mesure aussi la pression), seul ce fichier changerait.
//
// Bibliothèque : « DHT sensor library » d'Adafruit (+ « Adafruit Unified Sensor »).
#pragma once

#include <DHT.h>

#include "config.h"

class RealSensor {
 public:
  RealSensor() : dht(DHT_PIN, DHT11) {}

  void begin() { dht.begin(); }

  /**
   * Lit le DHT11. Renvoie false si la lecture échoue (capteur débranché, fil
   * mal enfoncé, lecture trop rapprochée) : je ne publie jamais une valeur inventée
   * en la faisant passer pour une vraie mesure.
   */
  bool read(float& tempC, float& humPct) {
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    if (isnan(t) || isnan(h)) {
      failures++;
      return false;
    }
    failures = 0;
    tempC = t;
    humPct = h;
    return true;
  }

  /** Nombre d'échecs de lecture d'affilée (remis à zéro à la première réussite). */
  int consecutiveFailures() const { return failures; }

 private:
  DHT dht;
  int failures = 0;
};
