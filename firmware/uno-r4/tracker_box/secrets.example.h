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

// Adresse IP du Mac SUR CE MÊME RÉSEAU.
// Sur le Mac : Réglages Système > Wi-Fi > Détails du réseau > Adresse IP,
// ou dans un terminal : ipconfig getifaddr en0
//
// Mode sécurisé (SECURE_MQTT 1 dans config.h) : le service d'enrôlement tourne
// sur le Mac (backend/secure). L'adresse doit figurer dans ses certificats
// (EXTRA_SAN, voir backend/secure/TRACKER.md). L'adresse du broker n'est pas ici :
// le service l'annonce après l'approbation.
#define ENROLL_HOST "172.20.10.2"
#define ENROLL_PORT 8443

// Mode non sécurisé (SECURE_MQTT 0) : broker de développement, sans chiffrement.
#define BROKER_HOST "172.20.10.2"
#define BROKER_PORT 1883
