// MODÈLE du fichier des secrets.
//
// 1. Copie ce fichier sous le nom « secrets.h » (dans le même dossier).
// 2. Remplis tes valeurs.
// secrets.h est exclu de Git (.gitignore) : un mot de passe ne doit JAMAIS
// se retrouver dans le dépôt.

#pragma once

// Réseau Wi-Fi : le partage de connexion de ton téléphone (2,4 GHz uniquement).
// Sur iPhone : Réglages > Partage de connexion > activer « Maximiser la compatibilité ».
#define WIFI_SSID "Nom du partage de connexion"
#define WIFI_PASS "mot de passe"

// Adresse IP du Mac qui fait tourner le broker, SUR CE MÊME RÉSEAU.
// Sur le Mac : Réglages Système > Wi-Fi > Détails du réseau > Adresse IP,
// ou dans un terminal : ipconfig getifaddr en0
#define BROKER_HOST "172.20.10.2"
#define BROKER_PORT 1883
