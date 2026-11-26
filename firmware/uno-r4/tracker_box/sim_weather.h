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
  /**
   * Change de scénario INSTANTANÉMENT : la température et l'humidité sautent
   * directement à leur valeur cible. Pour une démo, l'effet doit se voir tout de
   * suite (sinon il faut attendre une minute que les valeurs « glissent »).
   * La pression, elle, n'a pas de cible : c'est sa TENDANCE qui compte (une chute
   * signale l'orage), elle continue donc d'évoluer mesure après mesure.
   */
  void setScenario(Scenario s) {
    scenario = s;
    Target t = targetFor(s);
    current.tempC = t.temp;
    current.humPct = t.hum;
  }
  Scenario getScenario() const { return scenario; }

  Measure next() {
    Target t = targetFor(scenario);
    const float pull = 0.1;  // 10 % de l'écart à la cible à chaque mesure
    current.tempC = constrain(current.tempC + (t.temp - current.tempC) * pull + noise(0.15), -30, 50);
    current.humPct = constrain(current.humPct + (t.hum - current.humPct) * pull + noise(0.8), 0, 100);
    current.pressHpa = constrain(current.pressHpa + t.pressureTrend + noise(0.01), 950, 1050);
    return current;
  }

 private:
  /** Valeurs vers lesquelles chaque scénario attire les mesures. */
  struct Target {
    float temp, hum, pressureTrend;
  };
  static Target targetFor(Scenario s) {
    switch (s) {
      case COLD: return {3, 75, 0};
      case HUMID: return {28, 88, -0.01};
      // Orage ACCÉLÉRÉ pour la démo : -0,05 hPa toutes les 5 s (dans la réalité : 1 à 3 hPa par heure).
      case STORM: return {15, 92, -0.05};
      default: return {17, 60, 0};
    }
  }

  Scenario scenario = NORMAL;
  Measure current = {17, 60, 1015};

  /** Nombre aléatoire entre -amplitude et +amplitude. */
  static float noise(float amplitude) { return (random(-1000, 1001) / 1000.0f) * amplitude; }
};
