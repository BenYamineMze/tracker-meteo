// Mesures SIMULÉES, en attendant le capteur BME280.
//
// Même principe que le faux boîtier (firmware/simulator/src/weather.js) :
// chaque mesure part de la précédente (marche aléatoire), et le scénario choisi
// attire doucement les valeurs vers une cible. Je change de scénario en tapant
// une lettre dans le moniteur série : n (normal), f (froid), h (humide), s (orage).
// Quand le BME280 sera branché, seule la fonction de lecture changera.
#pragma once

struct Measure {
  float tempC;
  float humPct;
  float pressHpa;
};

enum Scenario { NORMAL, COLD, HUMID, STORM };

inline const char* scenarioName(Scenario s) {
  switch (s) {
    case COLD: return "froid";
    case HUMID: return "chaud et humide";
    case STORM: return "orage (accelere)";
    default: return "normal";
  }
}

class SimWeather {
 public:
  void setScenario(Scenario s) { scenario = s; }
  Scenario getScenario() const { return scenario; }

  Measure next() {
    float targetTemp = 17, targetHum = 60, pressureTrend = 0;
    switch (scenario) {
      case COLD: targetTemp = 3; targetHum = 75; break;
      case HUMID: targetTemp = 28; targetHum = 88; pressureTrend = -0.01; break;
      // Orage ACCÉLÉRÉ pour la démo : -0,05 hPa toutes les 5 s (dans la réalité : 1 à 3 hPa par heure).
      case STORM: targetTemp = 15; targetHum = 92; pressureTrend = -0.05; break;
      default: break;
    }
    const float pull = 0.1;  // 10 % de l'écart à la cible à chaque mesure
    current.tempC = constrain(current.tempC + (targetTemp - current.tempC) * pull + noise(0.15), -30, 50);
    current.humPct = constrain(current.humPct + (targetHum - current.humPct) * pull + noise(0.8), 0, 100);
    current.pressHpa = constrain(current.pressHpa + pressureTrend + noise(0.01), 950, 1050);
    return current;
  }

 private:
  Scenario scenario = NORMAL;
  Measure current = {17, 60, 1015};

  /** Nombre aléatoire entre -amplitude et +amplitude. */
  static float noise(float amplitude) { return (random(-1000, 1001) / 1000.0f) * amplitude; }
};
