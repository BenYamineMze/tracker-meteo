// Premier programme sur le vrai boîtier (Arduino UNO R4 WiFi) : « Hello World ».
//
// But : vérifier que toute la chaîne fonctionne (compilation, téléversement,
// exécution) avant d'écrire le vrai firmware.
//   - je fais défiler « Tracker Meteo » sur la matrice de 12 × 8 LEDs ;
//   - j'écris un message toutes les secondes sur le port série (USB), que je
//     lis sur mon Mac avec : arduino-cli monitor -p <port> -c baudrate=115200
//
// ArduinoGraphics (bibliothèque à installer) sait dessiner du texte ;
// elle doit être incluse AVANT Arduino_LED_Matrix (fournie avec la carte).

#include "ArduinoGraphics.h"
#include "Arduino_LED_Matrix.h"

ArduinoLEDMatrix matrix;

// Compteur de messages : il me prouve que la boucle tourne bien.
unsigned long counter = 0;

void setup() {
  // Port série à 115 200 bauds : la vitesse doit être la même côté Mac.
  Serial.begin(115200);
  matrix.begin();
  Serial.println("Tracker Meteo : la carte demarre");
}

void loop() {
  // Un message sur le port série à chaque tour de boucle.
  counter++;
  Serial.print("Boucle n");
  Serial.println(counter);

  // Défilement du texte sur la matrice. endText(SCROLL_LEFT) ne rend la main
  // qu'une fois le texte entièrement passé : un tour de boucle dure donc
  // quelques secondes.
  matrix.beginDraw();
  matrix.stroke(0xFFFFFFFF);
  matrix.textScrollSpeed(60);
  matrix.textFont(Font_5x7);
  matrix.beginText(0, 1, 0xFFFFFF);
  matrix.println("   Tracker Meteo   ");
  matrix.endText(SCROLL_LEFT);
  matrix.endDraw();
}
