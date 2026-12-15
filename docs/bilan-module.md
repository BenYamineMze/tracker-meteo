# Bilan par rapport à la fiche du module

Module « Applications mobiles et connectées (IoT) ». Ce document compare la fiche du module avec ce
que le projet fait, et liste ce qui reste. **À mettre à jour à chaque point traité.**

Légende : ✅ fait · ⚠️ partiel ou à argumenter · ❌ pas fait.

*Dernière mise à jour : 27/11/2026 (tests et CI, app installée, Play Store abandonné).*

---

## Appli mobile multiplateforme

| Attendu | État | Ce qu'on a |
|---|---|---|
| **Portable** | ✅ | Une seule base de code React Native / Expo : iPhone et navigateur, testés en vrai. Android non testé. |
| **Performant** | ⚠️ | Mesures en QoS 0 (rien ne bloque), historique moyenné côté serveur (150 points au plus par courbe), points GPS imprécis écartés. **Mesuré sur le VPS (D40)** : 45 ms de latence médiane en MQTT contre 2,5 s en interrogeant toutes les 5 s, et 4 fois moins d'octets. Pas mesuré : temps de chargement, mémoire. |
| **Maintenable** | ✅ | TypeScript strict, ESLint, contextes séparés, code commenté, décisions documentées. **62 tests automatisés** (app et back-end) et **intégration continue** GitHub Actions à chaque envoi (D32). Les tests ont trouvé un vrai bug (fausse alerte orage en montée), corrigé. |
| **Prod, QoS** | ✅ | QoS choisie par message (0 mesures, 1 alertes et commandes ; la QoS 1 mesurée deux fois plus lente et 70 % plus lourde, D40), `retained` pour les états, Last Will, comptes, TLS. |
| **Usage batterie** | ⚠️ | GPS toutes les 10 s ou 10 m, seulement pendant une sortie. Mais haute précision demandée, consommation **non mesurée**, boîtier sur batterie **non testé**. |

## Dialogue IoT

| Attendu | État | Ce qu'on a |
|---|---|---|
| **Temps réel** | ✅ | MQTT sur WebSocket chiffré ; mesures toutes les 5 s ; alertes et suivi des proches en direct. |
| **Capteurs / mesures** | ✅ | DHT11 réel (température, humidité), pression simulée, scénarios de démo au clavier (D26). |
| **Contrôle** | ✅ | Commandes de LEDs (orange, rouge) avec expiration ; une commande ne peut jamais adoucir le calcul du boîtier (D25). |
| **Configuration** | ✅ | Seuils par activité envoyés au boîtier (`retained`, relus au redémarrage). |
| **Mise à jour, coupures** | ⚠️ | **Coupures** gérées : calcul local, Last Will, reconnexion, retard calculé chez le proche, historique à côté du flux direct. **Mise à jour du firmware** : par USB seulement (pas d'OTA). |

## Natif pur abordé

| Attendu | État | Ce qu'on a |
|---|---|---|
| **Killing** (app tuée par le système) | ✅ | Écran éteint, l'app reste active pendant une sortie. Si elle est tuée, iOS prévient en 2 minutes au plus, et la sortie reprend à la réouverture (D36). Testé dans le simulateur et sur iPhone. |
| **Swift iOS** | ✅ | Module Swift `mobile/modules/outing-guard` : CoreLocation en arrière-plan et notification programmée (D36). Autre natif, par bibliothèques : Plans (MapKit), trousseau (Keychain). |

## Déploiement Arduino et ESP32

| Attendu | État | Ce qu'on a |
|---|---|---|
| Déploiement | ✅ | Vrai boîtier Arduino UNO R4 WiFi (ESP32-S3 pour le Wi-Fi), `arduino-cli` (D20, D21). |
| **Mise à jour** | ⚠️ | Par USB seulement. |

## Fil rouge

| Attendu | État |
|---|---|
| Lire en temps réel les données d'un capteur via MQTT | ✅ |
| Les afficher | ✅ accueil, sortie, historique, détail d'une sortie, Grafana |
| Alerter en cas de seuil dépassé | ✅ seuils par activité, orage par tendance de pression, LED orange puis rouge, notification, relais aux proches |
| Synchroniser avec un back-end **cloud** | ✅ broker, InfluxDB, API et Grafana **en ligne sur le VPS de l'école**, certificat public (D35) ; iPhone connecté, reste à y basculer le boîtier |
| Démo live et discussion des choix | ⚠️ déroulé, pitch et plan de secours écrits (`demo.md`) ; **à répéter** |

## Livrable

| Attendu | État |
|---|---|
| Code source | ✅ dépôt GitHub privé, intégration continue (types, lint, tests, compilation du firmware) |
| **Application déployée sur un device de test** | ✅ **installée sur l'iPhone 15 Pro** (compte Apple gratuit, à réinstaller tous les 7 jours), connectée au broker sans Expo Go ; AAB Android signé, testé sur émulateur (D33). Expo Go gardé pour le développement |
| Firmware IoT (ou simulateur) | ✅ les deux (`firmware/uno-r4`, `firmware/simulator`) |
| Documentation technique | ✅ `architecture.md`, `decisions.md`, `explications.md`, `memo-commandes.md`, README ; synthèse finale à faire |
| Dossier sécurité | ✅ `securite.md` : 19 risques, mesures, vérifications, RGPD, procédures, limites |

---

## Au-delà de la fiche

- Sécurité du lab du cours adaptée au projet : enrôlement par CSR, mTLS, ACL par rôle (D22 à D24).
- Suivi par les proches : lien de suivi, SOS, carte intégrée, demande de position avec accord (D13 à D18, D30, D31).
- Historique InfluxDB + Grafana, API sécurisée, onglet Historique et détail des sorties (D27 à D29).
- Dossier RGPD : minimisation, durées de conservation, droits des personnes.

## Ce qui reste, par priorité

| # | Point | Pourquoi | État |
|---|---|---|---|
| 1 | **App installée sur l'iPhone** | livrable explicite | ✅ iPhone (D33). Play Store **abandonné** (27/11) : l'AAB signé reste disponible (`make build-android`, artefact de la CI) comme preuve de déploiement Android |
| 2 | **Natif et « killing »** : module Swift, suivi écran éteint, alerte si l'app est tuée, reprise de la sortie | lignes « Killing » et « Swift iOS » | ✅ D36, testé sur iPhone |
| 3 | **Tests automatisés** (détection d'orage, validation des messages, distances) | « Maintenable » | ✅ 62 tests + CI (D32) |
| 4 | **Back-end cloud** | « back-end cloud » | ✅ déployé (D35) ; iPhone connecté, bascule du boîtier à faire |
| 5 | **Batterie** : mesurer, puis ajuster le GPS ; boîtier sur batterie | « Usage batterie » | ⚠️ |
| 6 | **Mise à jour du firmware** : limite assumée, ou OTA | « Mise à jour » | ⚠️ |
| 7 | **Démo** : déroulé, pitch, vérifications avant de passer | « Présentation en démo live » | ⚠️ démarrage et vérifications en une commande (`scripts/start-demo.sh`) ; déroulé et pitch écrits (`demo.md`) ; à répéter |
| 8 | Sources des seuils ; tests SOS, GPS dehors | crédibilité | ⚠️ |
