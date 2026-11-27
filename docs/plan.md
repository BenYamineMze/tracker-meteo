# Plan de développement

État au 23/11/2026. Mis à jour à chaque étape terminée.

## Terminé

- [x] Structure du dépôt, broker Mosquitto (Docker), journal des décisions
- [x] Contrat MQTT (`architecture.md`)
- [x] Interface : accueil, sortie, historique, alerte, réglages (D6, D8)
- [x] Seuils par activité : course, randonnée, pêche (D9)
- [x] Faux boîtier Node.js (D10)
- [x] App connectée au broker en temps réel (D11)
- [x] Alerte orage automatique : alerte, commande rouge, notification, écran d'alerte (D12)
- [x] Sortie réelle : GPS, début et fin (T7) avec heure de retour, positions (T8), trace réelle, pression corrigée de l'altitude, maison sur le téléphone, mode démo (D16)
- [x] Faux boîtier : arrêt en cas de doublon d'identifiant (D17)
- [x] Suivi par les proches : code et lien de suivi, réglage de position, statut partagé, onglet Proches, écran à la maison, alertes relayées, SOS et « Tout va bien », garde-fous multi-appareils (D13 à D15, D18)

## À faire, dans l'ordre

### Reste à vérifier sur téléphone
- [ ] Test sur téléphone avec le vrai GPS (dehors, quelques minutes de marche)
- [x] Test du suivi : téléphone (sportif) + navigateur du Mac (proche), compte `proche` (D30)
- [ ] Test du SOS par appui long, vu depuis l'écran du proche

### B. Historisation
- [x] Choix de la base : InfluxDB + Grafana (D27)
- [x] Service qui écoute MQTT et enregistre mesures, sorties, positions, alertes (`backend/history/historian.py`)
- [x] Onglet Historique alimenté par les vraies sorties (API HTTPS en lecture seule, D28)
- [x] Durée de conservation : 30 j (mesures), 7 j (positions)

### W. Firmware du vrai boîtier (Arduino UNO R4 WiFi, D20)
- [x] Outils (`arduino-cli`, Rosetta 2) et premier programme : texte sur la matrice, port série
- [x] Capteur DHT11 (température, humidité ; pression simulée) et LEDs (D26)
- [x] Wi-Fi (partage de connexion du téléphone), MQTT, Last Will, mesures
- [x] Seuils, commandes, LEDs et icônes sur la matrice
- [ ] Terrain : reconnexion automatique, alimentation sur batterie
- [x] Démo : chute de pression → alerte orage → LEDs orange puis rouges (D25)

### S. Sécurité (séance 7) et livrables
- [x] Broker sécurisé du cours (mTLS, enrôlement par CSR, ACL) importé dans `backend/secure/`, adapté au contrat (préfixe `devices/`), vérifié en local (D22)
- [x] Enrôlement et mTLS dans le firmware `tracker_box`, vérifiés sur la carte (D23)
- [x] Accès WSS authentifié pour l'app mobile et les proches, ACL par rôle (D24)
- [x] Test de l'app sur iPhone avec la CA du lab installée : connexion WSS avec le compte du sportif
- [x] Authentification, ACL par rôle, TLS / mTLS (D22 à D24)
- [x] `docs/securite.md` : risques, mesures en place, vérifications, RGPD, procédures, limites
- [ ] Sources pour les seuils de sécurité
- [ ] Doc technique finale et préparation de la démo

## Évolutions possibles (hors périmètre)

- Notifications aux proches et alertes orage app fermée (notifications push via un serveur)
- Rythme cardiaque via HealthKit / Health Connect (development build)
- Calcul d'itinéraire réel pour le temps de retour (service de cartographie)
