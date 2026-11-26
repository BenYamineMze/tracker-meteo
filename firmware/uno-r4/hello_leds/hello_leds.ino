// Test des LEDs externes, avant de les confier au vrai firmware (tracker_box).
//
// But : vérifier mon câblage, une LED à la fois.
//   - j'allume vert, puis orange, puis rouge, 1 seconde chacune, puis les trois ensemble ;
//   - j'écris sur le port série quelle LED DEVRAIT être allumée : si ce n'est pas
//     celle que je vois, je sais exactement quel fil ou quelle LED vérifier.
//
// Câblage attendu (le même que dans tracker_box/config.h) :
//   broche 9  → résistance ou fil → LED verte
//   broche 10 → LED jaune (« orange » dans le projet)
//   broche 11 → LED rouge
//   patte longue de la LED (+, anode) côté broche, patte courte (−, cathode) côté GND,
//   une résistance en série dans chaque LED, et un fil GND de la carte vers la ligne − .

const int PIN_LED_GREEN = 9;
const int PIN_LED_ORANGE = 10;
const int PIN_LED_RED = 11;

// Je range les broches et leurs noms dans le même ordre pour les parcourir en boucle.
const int pins[] = {PIN_LED_GREEN, PIN_LED_ORANGE, PIN_LED_RED};
const char* names[] = {"VERTE (broche 9)", "ORANGE (broche 10)", "ROUGE (broche 11)"};
const int COUNT = 3;

// J'éteins tout avant d'allumer la suivante : une seule LED à la fois pour le diagnostic.
void allOff() {
  for (int i = 0; i < COUNT; i++) {
    digitalWrite(pins[i], LOW);
  }
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < COUNT; i++) {
    pinMode(pins[i], OUTPUT);
  }
  allOff();
  Serial.println("Test des LEDs : vert, orange, rouge, puis les trois.");
}

void loop() {
  for (int i = 0; i < COUNT; i++) {
    allOff();
    digitalWrite(pins[i], HIGH);
    Serial.print("Allumee : LED ");
    Serial.println(names[i]);
    delay(1000);
  }

  // Les trois ensemble : vérifie que le GND commun tient la charge.
  for (int i = 0; i < COUNT; i++) {
    digitalWrite(pins[i], HIGH);
  }
  Serial.println("Allumees : les trois");
  delay(1000);
  allOff();
  delay(500);
}
