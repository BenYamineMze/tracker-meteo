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

## À faire, dans l'ordre

### A. Sortie réelle — reste à vérifier
- [ ] Test sur téléphone avec le vrai GPS (dehors, quelques minutes de marche)

### D. Suivi par les proches (D13, D14, D15)
- [ ] Code de partage (génération, affichage, renouvellement)
- [ ] Réglage du partage de position : jamais / en cas d'alerte (défaut) / toujours
- [ ] Publication du statut partagé (T9) : activité, niveau, maison, position
- [ ] Onglet « Proches » : ajouter un code, liste des personnes suivies, statut, retard
- [ ] Alertes relayées aux proches (T10), avec position
- [ ] Boutons SOS et « Tout va bien »
- [ ] Vérification dans la version navigateur (proche sans l'app)

### B. Historisation
- [ ] Choix de la base (TimescaleDB ou InfluxDB)
- [ ] Service qui écoute MQTT et enregistre mesures, sorties, positions, alertes
- [ ] Onglet Historique alimenté par les vraies sorties
- [ ] Durée de conservation des positions

### W. Firmware ESP32 dans Wokwi (dès que l'outil du cours est prêt)
- [ ] Installation (PlatformIO + Wokwi), circuit : DHT22, BMP180, 3 LEDs
- [ ] Wi-Fi, MQTT, Last Will, mesures
- [ ] Seuils, commandes, LEDs (même logique que le faux boîtier)
- [ ] Démo : chute de pression du BMP180 → alerte

### S. Sécurité (séance 7) et livrables
- [ ] Authentification, ACL (proches en lecture seule sur `share/`, pas d'abonnement générique), TLS
- [ ] `docs/securite.md` : risques, mesures en place, RGPD (position, consentement, conservation)
- [ ] Sources pour les seuils de sécurité
- [ ] Doc technique finale et préparation de la démo

## Évolutions possibles (hors périmètre)

- Notifications aux proches et alertes orage app fermée (notifications push via un serveur)
- Rythme cardiaque via HealthKit / Health Connect (development build)
- Calcul d'itinéraire réel pour le temps de retour (service de cartographie)
