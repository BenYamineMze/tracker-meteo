// Diagnostic du capteur DHT11 seul (sans Wi-Fi ni MQTT).
//
// Toutes les 3 s :
//   1. je réveille le capteur (ligne à 0 pendant 20 ms, puis relâchée) ;
//   2. j'enregistre pendant 10 ms chaque changement de la ligne et sa durée.
// Un DHT11 qui fonctionne produit environ 84 changements : sa réponse
// (80 µs à 0, 80 µs à 1), puis 40 bits (50 µs à 0, puis 27 µs ou 70 µs à 1).
//   - 0 changement : le capteur ne répond pas (alimentation, broche, capteur HS) ;
//   - quelques changements : il répond mais la lecture est trop lente ou parasitée ;
//   - ~84 : tout va bien, je décode la mesure.

const int DHT_PIN = 2;
const int MAX_EDGES = 100;

void setup() {
  Serial.begin(115200);
  delay(1500);
  pinMode(DHT_PIN, INPUT_PULLUP);
  Serial.println("Diagnostic DHT11 sur la broche 2");
}

void loop() {
  delay(3000);  // le DHT11 ne supporte pas plus d'une lecture par seconde

  unsigned long durations[MAX_EDGES];
  int levels[MAX_EDGES];
  int edges = 0;

  // 1. Réveil.
  pinMode(DHT_PIN, OUTPUT);
  digitalWrite(DHT_PIN, LOW);
  delay(20);
  pinMode(DHT_PIN, INPUT_PULLUP);

  // 2. J'enregistre les changements pendant 10 ms.
  unsigned long start = micros();
  unsigned long lastEdge = start;
  int last = digitalRead(DHT_PIN);
  while (micros() - start < 10000 && edges < MAX_EDGES) {
    int v = digitalRead(DHT_PIN);
    if (v != last) {
      unsigned long now = micros();
      levels[edges] = last;               // niveau qui vient de se terminer
      durations[edges] = now - lastEdge;  // et sa durée
      edges++;
      lastEdge = now;
      last = v;
    }
  }

  Serial.print("Changements : ");
  Serial.println(edges);
  if (edges == 0) {
    Serial.println("  -> aucune reponse du capteur");
    return;
  }

  // Les 12 premiers paliers : niveau et durée en µs.
  Serial.print("  Debut : ");
  for (int i = 0; i < edges && i < 12; i++) {
    Serial.print(levels[i]);
    Serial.print("/");
    Serial.print(durations[i]);
    Serial.print(" ");
  }
  Serial.println();

  // Décodage : les paliers à 1 après la réponse codent les bits (long = 1).
  // Paliers : [0] 1 (avant réponse), [1] 0 80µs, [2] 1 80µs, puis par bit : 0 50µs, 1 x µs.
  if (edges < 83) {
    Serial.println("  -> reponse incomplete");
    return;
  }
  uint8_t data[5] = {0, 0, 0, 0, 0};
  for (int bit = 0; bit < 40; bit++) {
    unsigned long high = durations[4 + bit * 2];
    data[bit / 8] <<= 1;
    if (high > 45) data[bit / 8] |= 1;
  }
  bool ok = (uint8_t)(data[0] + data[1] + data[2] + data[3]) == data[4];
  Serial.println("  Humidite " + String(data[0]) + " %, temperature " + String(data[2]) + "." +
                 String(data[3]) + " C" + (ok ? "  (somme de controle OK)" : "  (somme de controle FAUSSE)"));
}
