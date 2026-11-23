# Journal des décisions — Tracker Météo-Activité

Ce document trace les choix techniques du projet, leur justification et les alternatives écartées.
Il est mis à jour à chaque décision importante.

---

## D1 — Travailler en simulation (pas de matériel physique)
*Date : 06/11/2026*

- **Choix :** le boîtier ESP32 et ses capteurs sont simulés (Wokwi, ou un script qui publie des mesures fictives).
- **Pourquoi :** je ne dispose pas de matériel. La carte du module autorise explicitement « firmware ou simu » comme device de test.
- **Alternative écartée :** acheter un ESP32 + BME280 : coût et délai, sans bénéfice pour l'évaluation.
- **Conséquence :** les valeurs peuvent être pilotées à la main (potentiomètres), ce qui permet de déclencher une alerte à volonté pendant la démo live.

## D2 — Liaison boîtier en Wi-Fi plutôt qu'en BLE
*Date : 06/11/2026*

- **Choix :** l'ESP32 se connecte directement au broker MQTT en Wi-Fi. Scénario réel visé : boîtier porté par le sportif, connecté au partage de connexion du téléphone.
- **Pourquoi :** le simulateur ne permet pas une liaison BLE avec un vrai téléphone ; le BLE impose aussi de quitter Expo Go (development build obligatoire).
- **Alternative écartée :** BLE ESP32 ↔ téléphone, le téléphone servant de passerelle vers MQTT. Plus réaliste sur le terrain, mais incompatible avec la simulation et plus coûteux en temps.
- **Conséquence :** le rythme cardiaque via une ceinture BLE passe en fonctionnalité bonus.

## D3 — Broker MQTT : Mosquitto (Docker)
*Date : 06/11/2026*

- **Choix :** Eclipse Mosquitto 2, lancé en conteneur Docker (configuration fournie en cours).
- **Pourquoi :** broker de référence, léger, open source, imposé par le cours. Il expose deux ports : 1883 (MQTT/TCP) pour l'ESP32, 9001 (WebSocket) pour l'app mobile.
- **Alternative écartée :** HiveMQ Cloud : TLS clé en main, mais dépendance à un service externe et écart avec le cours.
- **Conséquence :** configuration actuelle non sécurisée (accès anonyme, pas de TLS) ; elle sera durcie en séance 7 (authentification, ACL, TLS) et documentée dans `securite.md`.

## D4 — Protocole : MQTT
*Date : 06/11/2026*

- **Choix :** MQTT en publication/abonnement.
- **Pourquoi :** léger, adapté à l'IoT, temps réel, bidirectionnel (mesures montantes, commandes et seuils descendants). Il offre la QoS, les messages retained et le Last Will pour détecter un boîtier hors ligne.
- **Alternative écartée :** API REST : pas de push serveur → client, pas pensé pour le temps réel.

## D5 — Application mobile : React Native avec Expo, testée dans Expo Go
*Date : 06/11/2026*

- **Choix :** React Native + Expo, exécuté sur téléphone via Expo Go.
- **Pourquoi :** framework JS déjà connu (M1) ; Expo Go permet de tester sur un vrai téléphone sans compiler d'app native. Tout le MVP est compatible : MQTT via WebSocket, GPS app ouverte, notifications locales, stockage local.
- **Alternatives écartées :** Flutter / KMP : nouveau langage à apprendre (Dart / Kotlin) dans un volume de 45 h.
- **Conséquence :** passage à un *development build* seulement si on développe les bonus (BLE, push app fermée, GPS en arrière-plan).

## D6 — Vert / orange / rouge réservés à l'état de sécurité
*Date : 06/11/2026*

- **Choix :** dans l'interface, le vert, l'orange et le rouge servent uniquement à indiquer le niveau de sécurité, comme les LEDs du boîtier. Les éléments décoratifs utilisent des neutres (gris, bleu).
- **Pourquoi :** un code couleur qui a un sens ne doit pas être dilué ; une carte verte « décorative » ferait croire à tort que les conditions sont bonnes.
- **Alternative écartée :** palette pastel multicolore des modèles d'inspiration.

## D7 — Règles de sécurité sur deux niveaux
*Date : 06/11/2026*

**Choix :**
- **Sur l'ESP32 :** couleur des LEDs calculée localement à partir de seuils instantanés (température, humidité…). Les seuils sont modifiables depuis l'app via MQTT.
- **Côté app / serveur :** détection d'orage par la tendance de pression, ramenée au niveau de la mer grâce à l'altitude GPS. En cas d'alerte, envoi d'une commande « rouge » au boîtier et d'une notification.
- **Pourquoi :** les LEDs fonctionnent même sans réseau. La pression baisse d'environ 12 hPa par 100 m de dénivelé : sans correction d'altitude, une montée serait confondue avec un orage.

## D8 — Interface d'abord, avec des données simulées
*Date : 06/11/2026*

- **Choix :** les écrans de l'app sont construits avant le branchement MQTT, à partir de données simulées (`mobile/src/mocks`).
- **Pourquoi :** séparer la difficulté « interface » de la difficulté « temps réel ». Les données simulées ont exactement la forme des messages du contrat (`mobile/src/types/mqtt.ts`) : le branchement MQTT remplacera la source des données sans modifier les écrans.
- **Conséquence :** tout écart entre les mocks et le contrat est détecté par TypeScript à la compilation.

## D9 — Seuils de sécurité propres à chaque activité
*Date : 06/11/2026*

- **Choix :** chaque activité (course, randonnée, pêche) a son propre profil de seuils. L'utilisateur choisit son activité sur l'écran d'accueil ; l'app évalue les conditions pour cette activité, et affiche aussi un aperçu pour les autres. Au choix d'une activité, l'app envoie le profil correspondant au boîtier (T5, retained, avec un champ `activity`) : les LEDs reflètent donc toujours l'activité en cours.
- **Pourquoi :** les mêmes conditions n'ont pas le même risque selon l'activité. 4 °C conviennent à une course (effort intense, on se réchauffe) mais exposent au froid un pêcheur immobile pendant des heures ; 27 °C humides posent un risque de coup de chaleur en course, pas à la pêche.
- **Alternative écartée :** un seul jeu de seuils commun : soit trop strict pour la course, soit trop permissif pour la pêche.
- **Règle commune :** un orage (chute de pression) est **rouge pour toutes les activités**. Il est même particulièrement dangereux à la pêche (canne en carbone conductrice, bord de l'eau).
- **Conséquence :** la même fonction d'évaluation (`mobile/src/lib/safety.ts`) sert de référence au firmware, qui devra donner les mêmes résultats avec les mêmes seuils.

## D10 — Faux boîtier en Node.js avant le firmware Wokwi
*Date : 23/11/2026*

- **Choix :** un script Node.js (`firmware/simulator/`) joue le rôle du boîtier : il publie les mesures, l'état en ligne et la couleur des LEDs, applique les seuils et obéit aux commandes, en respectant le contrat MQTT.
- **Pourquoi :** il se connecte directement au broker local (Wokwi dans le navigateur ne peut pas joindre `localhost`) ; il utilise la même bibliothèque `mqtt` que l'app ; il se pilote au clavier (orage, froid, chaleur, coupure) pour les tests et la démo.
- **Alternative reportée :** firmware ESP32 dans Wokwi. Il reste un livrable à faire ; il reprendra le même contrat, donc aucun changement côté app.
- **Points vérifiés :** Last Will publié par le broker sur coupure brutale ; arrêt propre annoncé par le boîtier lui-même ; doublons de commande (QoS 1) ignorés ; messages invalides ignorés sans plantage ; expiration des commandes.
- **Limite :** le scénario « orage » fait baisser la pression environ 30 fois plus vite que dans la réalité, pour que l'alerte arrive en une minute pendant la démo.

## D11 — Connexion de l'app au broker
*Date : 23/11/2026*

- **Choix :** l'app se connecte au broker en MQTT sur WebSocket (port 9001) avec la bibliothèque `mqtt`, dans un contexte React partagé par tous les écrans (`mobile/src/context/MqttContext.tsx`). Un seul abonnement `tracker/{id}/#` en QoS 1.
- **Adresse du broker :** en développement, l'app réutilise l'adresse du Mac fournie par Expo (celle du serveur Metro) avec le port 9001 ; sur le téléphone, `localhost` désignerait le téléphone lui-même. On peut forcer une autre adresse avec `EXPO_PUBLIC_BROKER_URL`.
- **Messages reçus vérifiés :** chaque message est contrôlé (`mobile/src/lib/validate.ts`) avant d'être affiché : un message hors contrat est ignoré. TypeScript ne vérifie rien à l'exécution, et le broker est encore ouvert à tous.
- **Profil envoyé au boîtier :** à la connexion, au changement d'activité et à chaque modification des seuils, l'app publie le profil de l'activité choisie sur T5 (retained, QoS 1).
- **Fraîcheur :** l'accueil affiche l'âge de la dernière mesure, pour qu'une valeur ancienne (boîtier coupé) ne passe pas pour actuelle.
- **Limite :** en mode tunnel (`npx expo start --tunnel`), l'adresse fournie par Expo n'est pas celle du Mac : il faut alors renseigner `EXPO_PUBLIC_BROKER_URL`.
- **Vérifié de bout en bout** avec le faux boîtier : mesures affichées en direct ; changement d'activité → nouveau profil reçu par le boîtier → nouvelle couleur de LED affichée ; coupure brutale → « Hors ligne » via le Last Will.

## D12 — Alerte orage déclenchée par l'app
*Date : 23/11/2026*

- **Choix :** un composant sans affichage (`mobile/src/components/StormWatch.tsx`), placé à la racine de l'app, analyse la pression à chaque mesure. Si le risque d'orage est rouge, il publie une alerte (T6), force les LEDs du boîtier au rouge pendant 30 min (T4), affiche une notification locale et ouvre l'écran d'alerte.
- **Tendance sur fenêtre glissante :** seules les mesures des 2 dernières minutes comptent (`TREND_WINDOW_S`), sinon une chute récente serait « diluée » par l'historique stable. Valeur de démo ; en réalité, une heure.
- **Anti-répétition :** pas de nouvelle alerte pendant 10 min après la précédente, qu'elle vienne de ce téléphone ou d'un autre (elle arrive alors par le broker).
- **Notifications locales :** elles fonctionnent dans Expo Go, mais seulement app ouverte. Une alerte app fermée demandera des notifications push envoyées par un serveur (development build + service back-end).
- **Règle d'état du boîtier affinée :** une commande au moins aussi grave que le calcul local devient la source de la couleur (`remote`), et les causes sont fusionnées en cas d'égalité (« orage + humidité »). Avec une comparaison stricte, la cause affichée alternait à chaque mesure.
- **Vérifié de bout en bout** avec le faux boîtier en scénario orage : alerte publiée une seule fois, commande rouge appliquée par le boîtier, écran d'alerte ouvert automatiquement avec les vraies valeurs.

---

## Questions ouvertes

- **Rétention :** InfluxDB (avec Telegraf, peu de code) ou TimescaleDB (Postgres : sorties + mesures + traces dans une même base) ?
- **Firmware :** Arduino (C++) ou MicroPython ?
- **Simulation :** faux boîtier Node.js en place (D10) ; le firmware Wokwi reste à faire.
- **Seuils vert / orange / rouge :** valeurs provisoires par activité dans `mobile/src/constants/activities.ts` ; sources à trouver pour les justifier.