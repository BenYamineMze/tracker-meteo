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
- **Mesuré ensuite (D40) :** 45 ms de latence médiane en MQTT contre 2,5 s en moyenne pour une app qui interroge le serveur toutes les 5 s, et 4 fois moins d'octets.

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

## D13 — Suivi par les proches, dans la même app
*Date : 23/11/2026*

- **Choix :** une seule app avec deux rôles. Chaque utilisateur peut être **sportif** (il partage sa sortie) et **proche** (il suit d'autres personnes), y compris **mutuellement** entre deux utilisateurs de l'app. Un proche sans boîtier peut aussi suivre quelqu'un depuis la **version navigateur** de l'app, sans rien installer.
- **Mise en relation par code de partage :** chaque utilisateur a un code aléatoire (ex. `K7Q2-M9XA`) qu'il transmet à ses proches. Le proche saisit ce code pour suivre la personne. Pour retirer l'accès à tout le monde, l'utilisateur génère un nouveau code.
- **Topics dédiés au partage :** l'app du sportif publie un résumé dans `share/{code}/...`, séparé des topics du boîtier (`tracker/{id}/...`). Le proche ne lit **que** ce résumé, jamais les données brutes du boîtier, et ne peut rien piloter (principe du moindre privilège).
- **Ce que voit le proche :** activité en cours et depuis quand, niveau de sécurité, fraîcheur des nouvelles, heure de retour prévue et retard éventuel, distance et temps estimé jusqu'à la maison, position (selon D14), alertes et SOS.
- **Alternative écartée :** une app ou une page séparée pour les proches : deux bases de code à maintenir pour un gain nul, puisque la version navigateur d'Expo couvre le cas « proche sans l'app ».

## D14 — Partage de la position choisi par l'utilisateur
*Date : 23/11/2026*

- **Choix :** un réglage à trois valeurs : **jamais**, **en cas d'alerte** (valeur par défaut), **pendant toute la sortie**. En mode « en cas d'alerte », la position est envoyée automatiquement aux proches dès qu'une alerte (orage ou SOS) est déclenchée, puis jusqu'à la fin de la sortie.
- **Pourquoi :** la position est une donnée personnelle ; le partage doit être un choix explicite de la personne (consentement, RGPD). La valeur par défaut protège la vie privée en temps normal tout en garantissant que les proches savent où chercher en cas de problème.
- **Minimisation :** aucune position n'est publiée en dehors d'une sortie. L'**adresse de la maison ne quitte jamais le téléphone** : l'app calcule elle-même la distance et le temps de retour et ne publie que ces résultats.

## D15 — Périmètre complet du suivi par les proches
*Date : 23/11/2026*

- **Choix :** toutes les priorités sont retenues :
  1. statut de sortie partagé, alertes relayées avec position ;
  2. heure de retour prévue (le proche voit le retard), distance et temps pour rentrer ;
  3. bouton **SOS** et bouton **« Tout va bien »**.
- **Pourquoi :** du temps de travail est disponible en dehors des cours.
- **Ordre :** la sortie réelle (GPS, début et fin) d'abord, car le suivi partage ses données ; puis le suivi par les proches ; puis l'historisation en base ; Wokwi dès que l'outil du cours est prêt.
- **Hors périmètre, documenté comme évolution :** les notifications aux proches quand leur app est fermée. Elles demandent des notifications push envoyées par un serveur (development build + service côté back-end).
- **Retard détecté chez le proche :** c'est l'app du proche qui compare l'heure actuelle à l'heure de retour prévue. Le retard est donc signalé même si le téléphone du sportif est éteint ou sans réseau.

## D16 — Sortie réelle : GPS, mode démo et maison locale
*Date : 23/11/2026*

- **Choix :** une sortie se prépare dans une feuille « Nouvelle sortie » (activité, heure de retour prévue), puis l'app suit la position avec `expo-location`, publie le début et la fin (T7, QoS 1) et chaque point (T8, QoS 0). La logique est dans `mobile/src/context/SessionContext.tsx`.
- **Deux sources de position, même format :** le GPS du téléphone, ou un **parcours de démo** (boucle de 2,6 km rejouée à environ 9 km/h) pour la présentation en salle et les tests dans le navigateur. Le reste de l'app ne sait pas d'où vient la position.
- **Maison et réglages stockés sur le téléphone** (`AsyncStorage`) : ils survivent au redémarrage et ne sont jamais publiés (D14).
- **Retour :** l'écran Sortie affiche le temps restant avant l'heure prévue, puis le retard ; la distance à vol d'oiseau jusqu'à la maison et un temps estimé (× 1,3 pour les détours, vitesse mesurée ou vitesse type de l'activité).
- **Pression corrigée de l'altitude** pendant la sortie (écran Sortie et surveillance d'orage). L'altitude est lissée sur une minute, et la même correction est appliquée à toute la série : mélanger pressions brutes et corrigées créerait un faux saut de plusieurs hPa.
- **Limites :** le GPS ne fonctionne qu'app ouverte et écran allumé dans Expo Go (le suivi en arrière-plan demande un development build) ; l'altitude GPS est imprécise (± 10 m environ, soit ± 1,2 hPa) ; les sorties terminées ne sont gardées qu'en mémoire en attendant la base de données.
- **Vérifié** dans la version web en mode démo : maison et mode conservés après rechargement, début de sortie publié avec l'heure de retour, 14 positions publiées en 40 s, fin publiée, sortie ajoutée à l'historique.

## D17 — Le faux boîtier s'arrête s'il détecte un doublon d'identifiant
*Date : 23/11/2026*

- **Constat :** à deux reprises, deux faux boîtiers ont tourné avec le même identifiant. Le broker les déconnecte à tour de rôle (« session taken over ») ; leurs mesures arrivent mélangées dans l'app, la tendance de pression n'a plus de sens et une fausse alerte orage a été déclenchée.
- **Choix :** si sa connexion tombe moins de 5 s après avoir été acceptée, 3 fois en 30 s, le faux boîtier s'arrête avec un message expliquant le conflit et comment le résoudre (`DEVICE_ID=box-02`).
- **Vérifié** avec deux boîtiers de test sur un identifiant dédié : le premier s'arrête en 2 s, le second continue normalement.
- **À retenir pour le vrai boîtier :** chaque boîtier doit avoir un identifiant unique ; en séance 7, l'authentification par boîtier l'imposera.

## D18 — Suivi par les proches : mise en œuvre et garde-fous multi-appareils
*Date : 23/11/2026*

- **Mise en œuvre :** `ShareContext` (côté sportif : code, prénom, réglage de position, statut T9, relais des alertes, SOS et « Tout va bien » en T10) ; `FollowContext` (côté proche : liste des codes suivis, notifications) ; onglet **Proches** ; route `/suivre/{code}` = **écran à la maison** grand format, ouvert depuis un lien.
- **Code de partage :** 8 caractères tirés par le générateur **cryptographique** du téléphone (`expo-crypto`), alphabet sans caractères ambigus (0/O, 1/I/L). `Math.random()` est prévisible : un code devinable donnerait accès à la sortie de quelqu'un.
- **SOS :** appui long d'une seconde, pour éviter un déclenchement dans la poche. Il rend la position visible jusqu'à la fin de la sortie (en mode « en cas d'alerte »). Publié sur T10 uniquement.
- **Messages des autres vérifiés :** le proche valide chaque statut et chaque alerte reçus (`isShareStatus`, `isShareAlert`), y compris la longueur du prénom et du message affichés.
- **Garde-fous multi-appareils** (plusieurs appareils peuvent ouvrir l'app en même temps : téléphone du sportif, tablette d'un proche, deuxième appareil du sportif) :
  - le profil de seuils (T5) n'est publié que par l'appareil où l'utilisateur l'a choisi ou qui mène une sortie ;
  - la surveillance d'orage (D12) ne tourne que sur l'appareil qui mène une sortie ;
  - « pas de sortie en cours » (T9) n'est publié qu'à la fin d'une sortie sur cet appareil ou après une action de l'utilisateur, jamais à la simple connexion.
- **Vérifié** dans le navigateur avec deux onglets (sportif + écran à la maison) : prénom et sortie affichés, « Tout va bien » et SOS reçus en quelques secondes avec lien vers la carte, retard et absence de nouvelles détectés chez le proche, aucun écrasement du statut par le second onglet.
- **Limites :** le lien de suivi ne fonctionne que sur le même Wi-Fi que le Mac (développement) ; pour un proche à l'extérieur, il faudrait héberger l'app web et un broker sécurisé (TLS, authentification). Les notifications du proche ne s'affichent qu'app ouverte (pas de push). Tant que le broker est ouvert, un abonnement à `share/#` verrait tous les partages : à fermer par les ACL en séance 7.

## D19 — Vraie carte sur téléphone, dessin dans le navigateur
*Date : 24/11/2026*

- **Constat :** sur téléphone, la trace s'affichait comme un dessin sur fond blanc, sans rues ni chemins ; immobile ou à l'intérieur, on ne voyait qu'un point noir, sans explication.
- **Choix :**
  - sur téléphone, une vraie carte avec `react-native-maps` (Plans sur iPhone, Google Maps sur Android), qui fonctionne dans Expo Go sans clé : `mobile/src/components/TrackMap.tsx` ;
  - dans le navigateur (cette bibliothèque n'y fonctionne pas), le dessin SVG est conservé : `TrackMap.web.tsx`. L'outil de compilation choisit le bon fichier selon la plateforme ;
  - sous la trace, un message sur l'état du GPS : recherche du signal, précision insuffisante (points écartés, fréquent à l'intérieur), position trouvée mais pas encore de déplacement, ou précision et nombre de points.
- **Conséquence :** pour une publication sur les stores, Android demandera une clé Google Maps (à configurer dans `app.json`) ; ce n'est pas nécessaire pour Expo Go.

## D20 — Vrai boîtier : Arduino UNO R4 WiFi à la place de Wokwi
*Date : 26/11/2026*

- **Contexte :** un boîtier physique a été fourni ; la simulation Wokwi n'est plus nécessaire (D1 est remplacée pour la partie « objet » ; le faux boîtier Node.js reste l'outil de test sans matériel).
- **Matériel :** Arduino **UNO R4 WiFi**. Le firmware tourne sur le Renesas RA4M1 ; le module ESP32-S3 n'est que la puce Wi-Fi / Bluetooth. Matrice de 12 × 8 LEDs intégrée, connecteur Qwiic (I2C).
- **Langage :** Arduino (C++), imposé de fait par la carte (question « Firmware » tranchée).
- **Outils :** `arduino-cli` (outil officiel, support de la carte maintenu par Arduino), plutôt que PlatformIO. Sur Mac Apple Silicon, Rosetta 2 est nécessaire pour le compilateur et l'outil de téléversement.
- **Réseau :** Wi-Fi 2,4 GHz uniquement ; le boîtier et le Mac se connectent au partage de connexion du téléphone, ce qui correspond au scénario de D2.
- **Premier test validé :** texte défilant sur la matrice, compteur reçu sur le port série.
- **À obtenir :** un capteur BME280 (pression, température, humidité), idéalement au format Qwiic / STEMMA QT, et trois LEDs (vert, orange, rouge) avec résistances de 220 Ω. Sans LEDs de couleur, la matrice affichera une icône par niveau.

## D21 — Firmware `tracker_box` : même contrat, mesures simulées en attendant le capteur
*Date : 26/11/2026*

- **Choix :** le firmware (`firmware/uno-r4/tracker_box/`) reprend exactement le contrat et la logique du faux boîtier : mesures (T1), état en ligne avec Last Will (T2), couleur publiée seulement quand elle change (T3), commandes avec expiration et anti-doublon (T4), seuils validés (T5), règle du niveau le plus grave.
- **Bibliothèques :** `WiFiS3` (fournie avec la carte), `ArduinoMqttClient` (officielle Arduino), `ArduinoJson`.
- **Heure :** les messages doivent porter l'heure Unix ; la carte n'a pas d'horloge réglée, elle demande l'heure au réseau à la connexion (`WiFi.getTime()`) puis l'entretient. Sans heure, les mesures ne sont pas publiées (elles seraient datées de 1970).
- **Secrets :** nom et mot de passe Wi-Fi, adresse du broker dans `secrets.h`, exclu de Git ; seul le modèle `secrets.example.h` est versionné.
- **Affichage :** icône du niveau sur la matrice (coche, !, croix), alternant avec « ... » sans réseau ; LEDs externes sur les broches 9, 10 et 11 dès qu'elles seront branchées.
- **Mesures simulées dans la carte** tant que le BME280 n'est pas branché, pilotables depuis le moniteur série (n, f, h, s) ; seule la fonction de lecture changera.
- **Même identifiant de client MQTT** pour le vrai et le faux boîtier (`box-01`) : s'ils tournent en même temps, le conflit est visible (le faux boîtier s'arrête, le vrai patiente 30 s) au lieu de mélanger silencieusement leurs mesures.
- **Vérifié :** compilation (34 % de la mémoire programme, 27 % de la RAM), téléversement, mesures et calcul local sans réseau, tentatives de reconnexion.

## D22 — Sécurité du flux MQTT : enrôlement par CSR et mTLS (lab du cours)
*Date : 26/11/2026*

- **Choix :** reprendre le lab **lab-secured-v3** du cours (`backend/secure/`) : chaque boîtier génère sa clé P-256, envoie un CSR en HTTPS, un administrateur approuve l'**empreinte** lue sur le boîtier, le service signe un **certificat court** (8 h par défaut), puis le boîtier se connecte au broker en **mTLS** (port 8884). Le broker refuse tout accès anonyme et applique une **ACL par identité** (tout est interdit par défaut). La révocation retire l'ACL.
- **Contrat MQTT aligné sur le lab :** préfixe `devices/{id}/…` au lieu de `tracker/{id}/…`, et commande de LED sur `devices/{id}/cmd` au lieu de `cmd/led`. Modifié dans l'app, le faux boîtier, le firmware et `architecture.md`. L'espace `share/…` est inchangé.
- **ACL étendue au projet :** le boîtier publie `telemetry`, `status`, `state` et lit `cmd`, `config/thresholds` ; l'app lit `devices/#`, publie `cmd`, `config/thresholds`, `alert`, `session`, `position` et lit/écrit `share/#`.
- **Réseau local :** les certificats peuvent inclure l'IP du Mac (`EXTRA_SAN`), puisque le boîtier se connecte par cette IP.
- **Vérifié en local** (Docker + Python sur le Mac) : parcours complet du lab (`flux.py` : demande, approbation, mTLS, mesure montante, commande descendante) ; droits d'un boîtier (`acl_check.py` : `telemetry` et `state` autorisés ; `config/thresholds`, un autre boîtier et `share/` refusés ; seuils reçus depuis l'app) ; révocation.
- **Limites assumées** (pour le dossier sécu) : sur la UNO R4 WiFi, l'élément sécurisé est logiciel (clé en clair dans la flash du module ESP32-S3) ; la page admin est en HTTP (jeton en clair sur le réseau) ; la CA du lab n'est pas reconnue par les téléphones.
- **Reste à faire :** enrôlement et mTLS dans le firmware `tracker_box` ; accès WSS authentifié pour l'app mobile et les proches (le broker sécurisé n'a qu'un port TCP avec certificat client, inutilisable depuis React Native).
- **Origine du code :** lab du cours, auteur Baptiste Boussemart (« tous droits réservés ») ; adaptations marquées `[Tracker Météo]`. Versionnement dans le dépôt du projet à confirmer avec l'auteur.

## D23 — Enrôlement et mTLS dans le firmware du boîtier
*Date : 26/11/2026*

- **Choix :** `tracker_box` s'enrôle comme le sketch R4 du lab (clé P-256 générée et gardée dans l'élément sécurisé du module ESP32-S3, CSR signé par lui, demande HTTPS avec la CA épinglée, approbation de l'empreinte), puis se connecte au broker en mTLS (`WiFiSSLClient` + `setEccSlot`). Le reste du firmware (contrat, logique, affichage) est inchangé ; la bibliothèque MQTT reste `ArduinoMqttClient`.
- **Amélioration par rapport au lab : la clé est conservée** d'un démarrage à l'autre. Une coupure de courant n'oblige pas à refaire approuver le boîtier : il renvoie la même demande et le service lui rend son certificat. Vérifié : même empreinte après redémarrage. `FORCE_NEW_KEY` permet de repartir d'une nouvelle clé.
- **Contrôles côté boîtier :** le nom approuvé et les topics annoncés doivent correspondre exactement à sa configuration, sinon il refuse le paquet ; un certificat expiré n'est pas présenté (message explicite) ; sans heure juste, aucune connexion TLS n'est tentée.
- **Interrupteur `SECURE_MQTT`** : 1 (défaut) pour le broker sécurisé, 0 pour le broker de développement, tant que l'app n'a pas d'accès au broker sécurisé.
- **Affichage :** cadenas sur la matrice pendant l'enrôlement ; empreinte réaffichée toutes les 30 s sur le moniteur série.
- **Mémoire :** 41 % du programme, 57 % de la RAM (tampons des certificats et de la réponse HTTPS).
- **Vérifié de bout en bout sur la carte**, via le partage de connexion de l'iPhone : génération de la clé dans l'élément sécurisé, clé conservée après redémarrage, demande HTTPS reçue par le service, approbation de l'empreinte sur la page admin, connexion mTLS (le broker identifie le boîtier par son certificat : `u'box-01'`), mesures toutes les 5 s, commande rouge appliquée dans la seconde (`source: remote`) puis expirée après 20 s.
- **Piège rencontré :** la bibliothèque TLS de la puce Wi-Fi compare l'adresse du serveur comme un **nom**. Le certificat doit donc contenir l'IP du Mac en `IP:` **et** en `DNS:` ; sinon le boîtier refuse le serveur. Un diagnostic a été ajouté au firmware : il distingue « serveur injoignable » de « certificat refusé ».
- **Autre piège :** le Mac s'était reconnecté tout seul au Wi-Fi de l'école ; il doit rester sur le même réseau que le boîtier (désactiver la connexion automatique pendant les tests).
- **Limite :** le certificat dure 8 h par défaut (48 h au plus) ; une fois expiré, il faut révoquer puis réapprouver (le boîtier l'indique).

## D24 — Accès des apps au broker sécurisé : WSS, mot de passe, ACL par rôle
*Date : 26/11/2026*

- **Problème :** le broker sécurisé n'acceptait que des boîtiers en mTLS sur une connexion TCP ; une app React Native ne sait ni ouvrir de TCP brut ni présenter un certificat client.
- **Choix :** un **second port** sur le même broker (`per_listener_settings`) : **9443, MQTT sur WebSocket chiffré (WSS)**, avec **identifiant + mot de passe** (fichier `passwd` haché par `mosquitto_passwd`, jamais versionné) et une **ACL propre aux apps** (`backend/secure/mosquitto/acl-app`). Le port des boîtiers (8884, mTLS) est inchangé.
- **Rôles (moindre privilège) :**
  - **sportif** (`mze`) : lit et pilote **uniquement son boîtier** `box-01` (`cmd`, `config/thresholds`, `alert`, `session`, `position`), lit et écrit `share/#` (partage et suivi mutuel) ;
  - **proche** (`proche`) : **lecture seule** de `share/#`, aucune donnée brute de boîtier, aucune publication.
- **App :** connexion à `wss://<IP du Mac>:9443` ; le compte se saisit dans Réglages et est rangé dans le **stockage chiffré** du téléphone (`expo-secure-store` : trousseau iOS, Keystore Android), jamais dans le code ni dans une variable `EXPO_PUBLIC_*`. Erreurs lisibles : mot de passe refusé (l'app cesse alors de réessayer), broker injoignable ou certificat non reconnu.
- **Confiance :** le certificat du broker est signé par la CA du lab ; le téléphone doit l'installer comme profil de confiance. Sans elle, la connexion est refusée (vérifié).
- **Vérifié** (`scripts/app_access_check.py` et un test avec la bibliothèque `mqtt.js` de l'app) : mauvais mot de passe refusé ; le sportif reçoit les mesures de son vrai boîtier, le commande, publie son partage, mais ne commande pas un autre boîtier et ne peut pas publier à sa place ; le proche ne voit pas les données du boîtier et ne publie rien.
- **Vérifié sur iPhone** (Expo Go, partage de connexion) : CA du lab installée comme profil de confiance (téléchargée depuis Safari, empreinte contrôlée), compte saisi dans Réglages, connexion acceptée par le broker sous l'identité `mze`.
- **Limites :** la CA du lab, installée sur un téléphone, pourrait signer un certificat pour n'importe quel site : la retirer après le projet (et protéger `ca.key`). Un proche peut s'abonner à `share/#` et donc voir tous les partages : l'ACL de Mosquitto ne sait pas limiter un compte aux codes qu'il connaît (il faudrait des droits par utilisateur, par exemple le plugin de sécurité dynamique). Les comptes sont créés à la main par l'administrateur. Dans un navigateur, le compte est gardé dans le stockage local, moins protégé.


## D25 — Risque d'orage orange envoyé au boîtier, scénarios instantanés
*Date : 26/11/2026*

- **Constat (test sur le vrai boîtier) :** l'app affichait un risque d'orage **orange** (chute de pression entre 1 et 2 hPa/h), mais n'envoyait de commande au boîtier qu'au **rouge**. Le boîtier, qui ne calcule que sur la température et l'humidité, passait donc directement du vert au rouge : l'app et les LEDs n'affichaient pas la même chose.
- **Choix :** l'app (`StormWatch`) envoie aussi une **commande orange** (15 min, renvoyée tant que la pression baisse) avec une notification discrète. **Pas d'alerte T6** ni d'écran plein écran pour l'orange : les proches ne sont pas prévenus et la position n'est pas partagée pour un simple avertissement. Le rouge ne change pas (alerte, commande 30 min, écran d'alerte, relais aux proches).
- **Garde-fous :** l'app n'envoie pas d'orange tant qu'une commande rouge est active ; le boîtier **ignore** une commande moins grave qu'une commande encore active. Un orange ne peut donc jamais adoucir une alerte rouge.
- **Démo :** dans le firmware, changer de scénario (`n`, `f`, `h`, `s`) est **instantané** (température et humidité sautent à leur cible, mesure publiée aussitôt) ; la touche `c` efface la commande reçue ; chaque ligne du moniteur série affiche la **couleur réelle** de la LED et sa cause (`local` ou `app`). L'orage reste progressif : l'app a besoin d'au moins 60 s de mesures pour calculer une tendance de pression.


## D26 — Capteur physique DHT11, simulation gardée pour la démo
*Date : 26/11/2026*

- **Matériel disponible :** un module **DHT11** (température 0 à 50 °C ± 2 °C, humidité 20 à 90 % ± 5 %), branché sur la broche **D2**, en 5 V. Il **ne mesure pas la pression**, alors que c'est la chute de pression qui annonce l'orage.
- **Choix :** mesures **hybrides**. En mode réel, la température et l'humidité viennent du DHT11 et la **pression reste simulée**. Le contrat MQTT ne change pas : l'app ne voit aucune différence.
- **Démo :** on bascule à tout moment depuis le moniteur série : `r` capteur réel, `n` / `f` / `h` scénario entièrement simulé, `s` orage (en mode réel : vraie température et vraie humidité, pression qui chute). Chaque ligne indique la source (`DHT11`, `DHT11 + orage simule`, `simule : …`).
- **Fiabilité :** une lecture ratée n'invente pas de valeur (je garde la dernière vraie mesure) ; après 3 échecs d'affilée (capteur débranché), le boîtier passe en simulation et le signale, pour que la démo continue.
- **Vérifié sur la carte :** mesures réelles reçues (le capteur réagit quand on souffle dessus). Piège rencontré : sur ce module, les broches sont gravées `+  out  −` et les **couleurs des fils ne suivent pas l'usage** (le noir était le +). Un premier câblage inversé (+ sur D2, out sur 5V) a été détecté par un diagnostic (`firmware/uno-r4/hello_dht`, qui enregistre la réponse du capteur) ; le premier module ne répondait plus ensuite et a été remplacé.
- **Limite :** le DHT11 est peu précis ; un BME280 (température, humidité **et pression**) permettrait une vraie détection d'orage. Seul `real_sensor.h` changerait.


## D27 — Historique : InfluxDB + Grafana, alimentés par un abonné en lecture seule
*Date : 26/11/2026*

- **Choix :** **InfluxDB 2.7** (base de séries temporelles) et **Grafana**, comme dans le lab du cours « flux-data-influxdb », plutôt que TimescaleDB. Nos données sont presque toutes des mesures datées : InfluxDB est fait pour ça (durées de conservation, agrégations dans le temps), et on suit l'outillage vu en cours.
- **Architecture :** `backend/history/historian.py` est un **abonné MQTT de plus**, qui recopie les messages dans InfluxDB. La base est **à côté** du flux en direct : si elle tombe, le boîtier et l'app continuent.
- **Sécurité :** connexion au broker en **mTLS** avec une identité dédiée `historian` (certificat signé par la CA du lab, nom du broker vérifié) et une ACL **en lecture seule** sur `devices/#` (vérifié : ses publications sur `cmd` et `alert` sont refusées). Secrets dans `.env` non versionné ; InfluxDB et Grafana ouverts seulement sur le Mac (`127.0.0.1`).
- **Données :** 7 measurements (`telemetry`, `status`, `led_state`, `alerts`, `sessions`, `commands`, `positions`). `share/…` n'est pas enregistré (vie privée des proches). Horodatages en **secondes** (`WritePrecision.S`). `session_id` en field, pas en tag (index).
- **Conservation (RGPD) :** bucket `meteo` 30 jours ; bucket `positions` **7 jours**.
- **Grafana :** tableau de bord « Tracker Météo » (http://localhost:3001) : dernières valeurs, boîtier en ligne, frise de la couleur des LEDs, courbes, tendance de pression avec les seuils d'orage, alertes, sorties, carte des traces GPS. Chaque requête vérifiée par l'API de Grafana.
- **Reste à faire :** l'onglet Historique de l'app. L'app ne parlera **pas** directement à InfluxDB (le token serait extractible de l'app) : il faudra une petite API en lecture seule.

## D28 — Onglet Historique : résumé calculé en fin de sortie, API HTTPS en lecture seule
*Date : 26/11/2026*

- **Résumé de sortie :** à la fin de chaque sortie, `historian.py` calcule son résumé (durée, distance, température moyenne, niveau le plus grave, fin normale ou sur alerte) et l'enregistre (`session_summaries`, 30 jours). Raison : les positions ne sont gardées que 7 jours ; calculée à la demande, la distance des sorties plus anciennes serait perdue. **On garde le chiffre, pas la trace.** `historian.py rebuild` recalcule tous les résumés (service arrêté pendant une fin de sortie, correction du calcul).
- **API :** `backend/history/api.py`, `GET /v1/sessions?since=…`, en **lecture seule**. L'app ne parle pas à InfluxDB (le token serait extractible de l'app).
- **Sécurité, sans nouveau compte :** HTTPS avec le certificat du broker (CA du lab, déjà approuvée sur le téléphone) ; authentification avec le **même compte** que le broker, vérifiée dans le fichier `passwd` haché de Mosquitto (PBKDF2-SHA512, comparaison en temps constant) ; autorisation avec les **mêmes droits** que `acl-app` (`mze` → `box-01` ; `proche` → aucun boîtier → 403) ; blocage après 5 mots de passe faux en 5 minutes (429) ; réponses `no-store`. Lieu affiché : l'heure de départ, jamais l'adresse.
- **Vérifié** (copie de l'API avec des comptes temporaires) : bon compte → 200 et les 4 sorties réelles ; sans identifiants ou mauvais mot de passe → 401 ; compte sans boîtier → 403 ; paramètre invalide → 400 ; 5 échecs → 429 ; route inconnue → 404.
- **Vérifié sur iPhone :** l'onglet Historique affiche les 4 sorties réelles du serveur, et elles restent après fermeture et réouverture de l'app.
- **App :** l'écran fusionne les sorties du serveur et celles du téléphone (affichées tout de suite, et en repli si le serveur est injoignable, avec un message). Rechargement à l'affichage de l'onglet, après connexion, après chaque fin de sortie, et en tirant la liste. Les sorties d'exemple (`mockHistory`) sont supprimées.

## D29 — Détail d'une sortie
*Date : 26/11/2026*

- **Écran :** en touchant une sortie de l'Historique (`app/sorties/[id].tsx`) : en-tête (activité, horaires, niveau le plus grave, fin sur alerte), distance et température moyenne, **trace GPS** sur la carte, **courbes** de température, d'humidité et de pression (avec minimum et maximum), **alertes** de la sortie.
- **API :** `GET /v1/sessions/<id>`. Mesures moyennées côté serveur (au plus ~150 points par courbe). Trace GPS vide au-delà de 7 jours : l'app explique qu'elle a été **effacée pour protéger la vie privée**, et le résumé reste.
- **Sécurité :** l'identifiant doit avoir la forme `s-<chiffres>` (pas d'injection possible dans la requête Flux) ; une sortie d'un **autre compte** donne la même réponse qu'une sortie inexistante (404) : on ne révèle pas son existence. Vérifié avec des comptes temporaires.
- **Vérifié sur iPhone :** le détail s'ouvre en touchant une sortie (trace, courbes, alertes).
- **Sortie tout juste terminée :** son résumé n'est peut-être pas encore calculé ; l'écran invite à réessayer quelques secondes plus tard.

## D30 — Lien de suivi : connexion avec le compte « proche »
*Date : 27/11/2026*

- **Constat :** depuis la sécurisation du broker (D24), il faut un compte pour se connecter. Un navigateur qui ouvrait le lien de suivi n'en avait pas : l'écran restait sur « Connexion en cours… », sans explication. Deuxième obstacle : le navigateur ne connaît pas la CA du lab, il refuse donc la connexion chiffrée au broker (`WebSocket … failed`), et ce refus ne déclenchait aucun message.
- **Choix :** l'écran de suivi demande le **compte « proche »** que le sportif donne avec le lien (lecture seule de l'espace de partage, D24). Formulaire commun avec Réglages (`components/LoginForm.tsx`) ; lien « Changer de compte » si la connexion échoue.
- **Messages :** une connexion fermée avant d'aboutir affiche maintenant « Broker injoignable, ou certificat non reconnu : la CA du lab doit être approuvée sur cet appareil » (un mot de passe refusé garde son propre message). Une déconnexion voulue n'affiche plus de fausse erreur.
- **Prérequis pour l'appareil du proche :** approuver la CA du lab, comme sur l'iPhone (profil iOS, trousseau macOS…). Sans elle, la connexion est refusée : c'est la protection contre un faux broker, pas un bug.
- **Vérifié dans un navigateur :** formulaire affiché, message explicite sans la CA, retour au formulaire avec « Changer de compte ».
- **Vérifié sur le Mac (27/11) :** CA approuvée dans le trousseau, compte `proche`, suivi en direct de la sortie lancée sur l'iPhone.

## D31 — Suivi enrichi : carte intégrée, plus d'informations, demande de position
*Date : 27/11/2026*

- **Carte intégrée :** la fiche d'une personne suivie affiche directement sa **dernière position** sur une carte, au lieu d'un lien : Plans sur téléphone (`PositionMap.tsx`), OpenStreetMap intégré dans un navigateur (`PositionMap.web.tsx`). Un cercle montre la précision du GPS. Seule la dernière position est montrée, jamais la trace.
- **Plus d'informations dans le statut (T9) :** météo sur place mesurée par le boîtier (température, humidité, tendance de la pression), distance parcourue, vitesse moyenne, boîtier connecté ou non. Champs optionnels : un statut d'une ancienne version reste lisible.
- **Nom de la personne :** les proches voient le prénom choisi, sinon le **nom du compte** (`mze` → « Mze »), plus jamais « Sportif ».
- **Demande de position (T11, T12) :** si la position n'est pas partagée, le proche peut la **demander**. Le sportif reçoit une fenêtre et une notification, et **décide** : accepter (position visible jusqu'à la fin de la sortie, arrêt possible à tout moment dans Proches) ou refuser.
- **Sécurité :**
  - ACL : le compte `proche` obtient **une seule** écriture, `share/+/request`. Vérifié sur un broker de test avec le même fichier `acl-app` : demande autorisée ; statut, alerte, réponse et commande du boîtier refusés ;
  - demandes **validées** à la réception (prénom de 1 à 40 caractères, champs attendus) ;
  - **anti-harcèlement** : une seule demande affichée à la fois, demandes d'un proche refusé ignorées pendant 10 min ;
  - sans sortie en cours, réponse automatique « pas de sortie » : aucune position n'est envoyée, le sportif n'est pas dérangé.
- **Vérifié (27/11) :** demande envoyée depuis le Mac (compte `proche`), acceptée sur l'iPhone, carte affichée chez le proche.
- **RGPD :** le consentement au partage de la position devient aussi possible **au cas par cas**, limité à une sortie. OpenStreetMap reçoit la zone affichée par la carte du navigateur, comme Plans sur l'iPhone.

## D32 — Tests automatisés et intégration continue (GitHub Actions)
*Date : 27/11/2026*

- **Tests de l'app** (Vitest, `mobile/src/lib/__tests__`, 33 tests) : détection d'orage (seuils, tendance, 60 s minimum, correction d'altitude), distances et temps de retour, validation des messages reçus (T1, T9, T11, T12). `npm test`.
- **Tests du back-end** (pytest, `backend/history/tests`, 21 tests) : conversion des messages en points InfluxDB (horodatage en secondes, `session_id` en field, positions dans leur bucket), distances, mots de passe au format Mosquitto, droits par compte, identifiants piégés refusés. `python -m pytest tests`.
- **Bug trouvé par les tests :** la correction d'altitude lissait l'altitude GPS par une **moyenne** sur ±60 s. Pour les dernières mesures, il n'y a pas encore de point « après » : pendant une montée, l'altitude calculée était en retard, ce qui créait une **fausse baisse de pression**. Un randonneur montant à 300 m/h déclenchait une **fausse alerte orage** (−9 hPa/h après correction). Correction : régression linéaire locale (la droite qui passe au plus près des points proches, lue au bon instant). Après : 0 hPa/h pour toute montée régulière ; un GPS bruité (±10 m) ne donne pas d'alerte ; un vrai orage pendant une montée est toujours détecté. Ces cas sont maintenant des tests.
- **CI** (`.github/workflows/ci.yml`) : à chaque envoi et pull request, trois jobs en parallèle : app (types, lint, tests), back-end (tests), firmware (compilation du firmware et des sketchs de test, versions des bibliothèques figées). Sur `main`, la version web de l'app et le binaire du firmware sont gardés 30 jours en artefacts.
- **Secrets :** aucun dans la CI. Le firmware est compilé avec des secrets **factices** (`firmware/uno-r4/ci-secrets.sh`, qui n'écrase jamais les vrais) ; le binaire produit n'a donc ni Wi-Fi ni CA. Droits du workflow réduits à la lecture du code.
- **CD :** pas de déploiement automatique (le back-end tourne sur le Mac, D27) ; les artefacts sont les livrables. Un déploiement de l'app (EAS) ou du back-end pourra s'ajouter ensuite.

## D33 — App installée (iPhone, Android / Play Store) à côté d'Expo Go
*Date : 27/11/2026*

- **Deux façons de lancer l'app, qui cohabitent :** Expo Go pour le développement (**inchangé** : `npx expo start`), et une **app installée** construite sur le Mac. `app.config.js` complète `app.json` avec ce que seule l'app installée utilise : identifiant `fr.benyamine.trackermeteo` (définitif sur le Play Store), nom « Tracker Météo », versions, plugins natifs. Expo Go ignore ces réglages.
- **Adresse du serveur :** Expo Go la trouve grâce au serveur Expo du Mac ; une app installée n'en a pas, l'adresse est donc écrite dans l'app (`extra.serverHost`, par défaut `172.20.10.2`, modifiable avec `SERVER_HOST=…` à la construction).
- **iPhone, compte Apple gratuit** (« Personal Team ») : installation par câble depuis Xcode, app valable **7 jours**. Plugin `withoutPushEntitlement` : retire le droit « notifications push », refusé par un compte gratuit (l'app n'utilise que des notifications locales). Prérequis : Xcode installé.
- **Android :** construction **sur le Mac** (Android SDK, rien d'envoyé à l'extérieur), fichier **AAB** pour le Play Store.
  - Plugin `withLabCa` : depuis Android 7, une app ne fait pas confiance aux certificats installés par l'utilisateur ; le certificat **public** de la CA du lab est donc intégré à l'app (`certs/lab-ca.crt`) comme autorité de confiance, en plus de celles du système. Aucun trafic en clair.
  - Plugin `withReleaseSigning` : signature avec la **clé d'envoi**, générée sur le Mac (mots de passe aléatoires), dans `mobile/credentials/` **non versionné** ; Google re-signe l'app (Play App Signing).
  - **Permissions réduites** au strict nécessaire (position, internet, notifications, vibration) ; position en arrière-plan, micro, superposition et stockage **retirés**.
  - **Cartes :** react-native-maps passe par Google Maps sur Android, qui exige une clé payante. Sur Android, la position partagée s'affiche avec **OpenStreetMap** (WebView) et la trace avec le **dessin SVG** de la version web. L'iPhone garde Plans.
  - Plugin `withKeepRules` : l'optimiseur R8 renommait une classe de WorkManager (utilisé par le module de notifications) et l'app **plantait au démarrage** en release. Trouvé en testant l'APK release sur l'émulateur Android **avant tout envoi** ; règles de conservation ajoutées.
- **Vérifié sur émulateur Android (Pixel 10 Pro) :** l'app release démarre, demande l'autorisation des notifications, affiche l'accueil, et utilise l'adresse écrite dans l'app (`wss://172.20.10.2:9443`). La connexion réelle reste à tester sur un téléphone, broker démarré.
- **Vérifié sur iPhone 15 Pro (27/11) :** app installée par câble avec la Personal Team gratuite, ouverte sans Expo Go, connectée au broker sécurisé.
  - **Accès au réseau local (iOS 14+)** : l'app installée ne joignait pas le broker du Mac, sans message d'erreur. Expo Go avait déjà cette autorisation ; notre app devait la demander. Ajout du texte `NSLocalNetworkUsageDescription` : iOS pose la question, l'utilisateur autorise, la connexion passe.
  - **Signature** : `expo run:ios` ne laisse pas Xcode créer le profil gratuit ; le script `mobile/scripts/install-ios.sh` appelle `xcodebuild -allowProvisioningUpdates`, puis installe avec `devicectl`. L'équipe Apple est lue dans `APPLE_TEAM_ID` (pas dans le code). Après un `expo prebuild`, il faut relancer `pod install` (le script le fait).
- **Play Store : abandonné (27/11)** : publication non poursuivie (serveur local, politique de confidentialité à héberger publiquement). L'AAB signé reste constructible et testé sur émulateur.
- *Historique de la décision :* publication en **production** demandée. Documents préparés : `docs/politique-confidentialite.md`, `docs/play-store.md` (fiche, formulaire « Sécurité des données », justification des permissions). **Bloquants identifiés** : URL publique de la politique de confidentialité, serveur joignable par l'examinateur de Google (aujourd'hui sur le réseau local du Mac), test fermé souvent imposé aux nouveaux comptes. Conseil : test interne d'abord, puis promotion en production.

## D34 — Page du lien de suivi servie en HTTPS, indépendamment d'Expo
*Date : 27/11/2026*

- **Constat :** le lien de suivi ouvrait la version web de l'app servie par le serveur de **développement** d'Expo (`npx expo start`, port 8081, HTTP). En passant à l'app installée, ce serveur n'était plus lancé : le lien ne marchait plus, et l'app installée ne pouvait même pas le fabriquer (elle n'a pas de serveur Expo).
- **Choix :** la version web est **exportée** comme un site autonome (`web.output: "single"`, `npx expo export --platform web --output-dir dist-web`) et servie par un petit serveur **HTTPS** sur le Mac (`backend/web/serve_web.py`, port **8447**), avec le certificat du broker. Toute adresse inconnue (`/suivre/<code>`) renvoie la page de l'app, qui affiche le bon écran.
- **Lien :** `https://<IP du Mac>:8447/suivre/<code>`, le même depuis Expo Go et depuis l'app installée (adresse prise au serveur Expo, sinon écrite dans l'app, D33).
- **Vérifié (27/11) :** lien généré par l'app installée sur l'iPhone, ouvert dans le navigateur du Mac, suivi en direct avec le compte `proche`.
- **Sécurité :** le lien est maintenant **chiffré** (limite L9 du dossier sécurité réduite) ; aucun fichier hors du site n'est accessible (tentative de lecture de `.env` vérifiée : refusée) ; en-têtes `nosniff` et `no-referrer` (le code de suivi n'est pas transmis à la carte OpenStreetMap). La page ne contient aucune donnée : elle se connecte ensuite au broker avec le compte du proche (D30).

## D35 — Back-end en ligne sur le VPS de l'école
*Date : 14/12/2026*

- **Besoin :** la grille demande un back-end **cloud**, et la démo ne marchait que sur le partage de connexion du Mac.
- **Serveur :** VPS `vps125300.serveur-vps.net` (hébergeur LWS, Debian 12, 2 cœurs, 4 Go). Tout tourne dans Docker (`deploy/compose.yml`), envoyé depuis le Mac par `make vps-deploy`. L'installation du Mac reste intacte, en **secours**.
- **Un vrai certificat :** Caddy obtient et renouvelle un certificat **Let's Encrypt**. L'app, l'API et la page de suivi passent toutes par le port 443 ; les proches n'ont **plus aucune CA à installer**. Cela corrige les limites L3 et L9 du dossier sécurité.
- **Boîtiers :** ils gardent l'enrôlement (8443) et le mTLS (8884), avec une **nouvelle CA réservée au VPS**. La clé de la CA doit être sur le serveur pour signer ; celle du Mac n'y a pas été copiée, car l'iPhone et le Mac lui font confiance.
- **Non publics :** Grafana, InfluxDB et la page admin n'écoutent que sur `127.0.0.1` ; on y accède par tunnel SSH (`make vps-tunnel`).
- **Durcissement :** SSH par clé seulement, pare-feu, fail2ban, conteneurs en lecture seule et sans privilèges, un jeton InfluxDB par service (écriture pour l'historique, lecture pour l'API et Grafana : corrige L7).
- **Corrigé avant la mise en ligne :** une connexion muette bloquait tout le service d'enrôlement ; le nom `historian` pouvait être demandé par un boîtier ; l'API voyait tous les clients avec l'adresse du proxy ; le jeton admin partait dans les journaux. Le service d'enrôlement n'a pas accès à Docker : c'est le broker qui surveille ses droits et se recharge.
- **App :** un nom de domaine désigne le VPS (port 443), une adresse IP désigne le Mac (un port par service) : `mobile/src/lib/server.ts`.
- **Vérifié depuis l'extérieur**, avec des comptes et un boîtier temporaires : ports privés fermés, certificat public, mauvais mot de passe refusé, droits de `mze` et `proche`, boîtier refusé sans certificat, enrôlement, mesure reçue par l'app et enregistrée dans InfluxDB, jeton de lecture qui ne peut pas écrire, retour complet après redémarrage du VPS.
- **Vérifié sur iPhone :** app réinstallée, réglée sur le VPS, connectée au broker avec le compte `mze`. **Reste :** basculer le boîtier (`make upload`, puis approbation de l'empreinte).
- **Limite :** certains réseaux (écoles, entreprises) bloquent 8443 et 8884. L'app et la page de suivi (443) n'ont pas ce problème ; le boîtier doit passer par le partage de connexion du téléphone.

---

### D36 : surveiller écran éteint, et prévenir si iOS tue l'app (module Swift)

*Date : 14/12/2026*

- **Problème :** iOS endort une app quelques secondes après sa mise en arrière-plan. Téléphone en poche, il n'y avait plus ni GPS, ni connexion au broker, ni détection d'orage : la promesse de l'app tombait au moment où on en a besoin.
- **Décision :** un module natif en **Swift**, `mobile/modules/outing-guard` (API Expo Modules), actif seulement pendant une sortie :
  - **Rester en vie :** suivi de position en arrière-plan (`CLLocationManager`, `allowsBackgroundLocationUpdates`, mode `location`). Tant que la position est suivie, iOS laisse tourner l'app, donc aussi MQTT et la détection d'orage.
  - **Prévenir si l'app meurt quand même (« killing ») :** une app morte ne peut rien envoyer. Je confie donc à iOS, à l'avance, une notification « Ta sortie n'est plus surveillée » dans 2 minutes, repoussée toutes les 30 secondes. Si l'app meurt, personne ne la repousse et iOS l'affiche. **Même principe que le Last Will du boîtier.**
- **Reprise :** la sortie en cours est enregistrée sur le téléphone (`src/lib/activeOuting.ts`). À la réouverture, elle reprend (chrono, trace, retour prévu) et l'app **dit** combien de temps rien n'a été surveillé. Au-delà de 6 h, elle est oubliée.
- **Vie privée :** l'autorisation reste « **Lorsque l'app est active** », pas « Toujours » : le suivi ne peut commencer qu'app ouverte, et iOS montre à l'utilisateur que sa position est utilisée. La sortie enregistrée est effacée à la fin.
- **Pourquoi pas une notification push ?** Il faudrait un compte Apple payant et un serveur qui surveille chaque sortie. La notification programmée marche **sans réseau**.
- **Ailleurs :** dans Expo Go, sur Android et dans le navigateur, le module n'existe pas ; l'app suit la sortie tant qu'elle est ouverte, comme avant.
- **Corrigé au passage :** dans le simulateur, l'app restait bloquée sur l'écran de lancement ; `_layout.tsx` le masque maintenant lui-même.
- **Vérifié dans le simulateur (iOS 27.2) :** écran verrouillé, les points continuent d'arriver ; app tuée (`kill -9`), la notification s'affiche environ 2 minutes après le dernier battement ; réouverture, la sortie reprend et le GPS repart.
- **Vérifié sur iPhone (14/12/2026) :** essai fait par moi sur le vrai téléphone, concluant.
- **Limites :** si l'utilisateur ferme l'app, elle ne se relance pas seule ; il doit la rouvrir. Le GPS écran éteint consomme de la batterie (à mesurer).

### D37 : le boîtier passe par les ports 443 et 80 du VPS

*Date : 15/12/2026*

- **Problème :** sur le VPS, le boîtier n'arrivait pas à s'enrôler (« service d'enrôlement injoignable »), même par le partage de connexion de l'iPhone. Les ports 8443 (enrôlement) et 8884 (broker) étaient pourtant ouverts dans le pare-feu du serveur.
- **Diagnostic :** ces deux ports passent vers un autre serveur de test (portquiz.net), donc ni l'iPhone ni le réseau ne les bloquent. Une capture (`tcpdump`) sur la carte réseau du VPS ne voit **aucune** tentative arriver : l'hébergeur filtre en amont et ne laisse entrer que **22, 80 et 443**.
- **Décision :** je n'attends pas l'école, j'utilise les ports ouverts :
  - **Enrôlement par le 443 :** Caddy transmet `/v1/enroll*` au service, en HTTPS interne vérifié avec la CA du projet. Le boîtier vérifie le certificat Let's Encrypt de Caddy : `serveur.sh vps` épingle les deux racines **ISRG Root X1 et X2** (prises dans le trousseau de macOS) et règle `ENROLL_PORT 443`.
  - **Broker des boîtiers sur le 80 :** le port 80 de l'hôte mène au port 8884 de Mosquitto, toujours en **TLS mutuel**. Le service d'enrôlement annonce ce port au boîtier (`M2DFS_MQTT_PUBLIC_PORT`) ; le port interne ne change pas.
  - **Caddy perd le port 80 :** plus de redirection HTTP → HTTPS (l'app et les liens sont déjà en `https://`). Le certificat se renouvelle par le défi TLS-ALPN, sur le 443.
- **Ce qui ne change pas :** la clé reste dans le boîtier, l'empreinte est toujours approuvée à la main, le broker exige toujours un certificat client. Seuls les numéros de port changent.
- **Vérifié par le partage de connexion (15/12/2026) :** l'enrôlement répond sur le 443, le broker accepte la connexion TLS sur le 80 avec la CA du projet, l'API et la page de suivi répondent toujours.
- **Limite :** du TLS sur le port 80 surprend ; un réseau qui inspecte ce port (proxy d'entreprise) pourrait le couper. Si les ports 8443 et 8884 sont ouverts un jour, revenir à eux ne demande que de changer les ports dans `compose.yml` et `serveur.sh`.

### D38 : déploiement continu du back-end sur le VPS

*Date : 15/12/2026*

- **Avant :** la CI (D32) testait l'app, le back-end et le firmware, mais la mise en ligne restait à la main (`make vps-deploy` depuis mon Mac). Rien n'empêchait d'envoyer une version dont les tests échouent, ni de casser le serveur sans s'en rendre compte.
- **Décision :** un 4ᵉ job « Mise en ligne sur le VPS » dans `.github/workflows/ci.yml`. Il ne tourne que sur `main`, **après** les trois vérifications, et seulement si elles sont toutes vertes.
  1. **Archive :** les fichiers suivis par Git (`deploy/fichiers.sh`, la même liste que depuis le Mac) et la page de suivi **exportée par le job mobile** : on déploie exactement ce qui a été testé. Aucun secret dedans.
  2. **Envoi :** par SSH, avec l'empreinte du serveur fixée (`VPS_KNOWN_HOSTS`) : GitHub refuse de parler à une autre machine.
  3. **Mise en place (`deploy/receive.sh`, sur le VPS) :** un seul déploiement à la fois (`flock`), sauvegarde de la version en place, copie de la nouvelle, redémarrage (`remote-up.sh`).
  4. **Vérification (`deploy/sante.sh`) :** par les ports publics et le vrai nom du serveur, donc Caddy et les certificats compris : API 200, enrôlement 400 (empreinte invalide, attendu), page de suivi 200, broker des boîtiers en TLS avec la CA du projet, 7 services en marche. Jusqu'à 90 s d'attente.
  5. **Retour arrière :** si la vérification échoue, la version précédente est remise et redémarrée, et le job passe au rouge.
  6. **Contrôle final depuis Internet** par GitHub, et l'environnement `production` garde l'historique des mises en ligne. Sur le VPS, `/opt/tracker/releases/historique` note chaque version (SHA du commit).
- **Sécurité de la clé :** une clé SSH propre à GitHub (`make vps-cle-ci`), créée sur le Mac, envoyée directement dans les secrets du dépôt puis effacée. Sur le VPS, elle a une **commande forcée** (`restrict,command="sh …/receive.sh"`) : pas de shell, pas de tunnel, elle ne peut que livrer une archive. Le SHA reçu n'est accepté que s'il ne contient que des chiffres hexadécimaux.
- **Un seul chemin :** `make vps-deploy` passe maintenant aussi par `receive.sh`, avec la même vérification et le même retour arrière. Il reste le plan B si GitHub est en panne.
- **Ce qui n'est pas déployé automatiquement :** le firmware (il faut un câble USB, le binaire reste un artefact) et l'app iPhone (signée par Xcode). Les secrets du VPS ne sont jamais touchés.
- **Limites, honnêtement :**
  - le retour arrière remet les fichiers, pas les données : une future migration de la base InfluxDB devrait se faire à la main ;
  - la clé tourne en `root` sur le VPS. Un compte dédié devrait de toute façon piloter Docker, ce qui revient presque aux mêmes droits ; la commande forcée est la vraie protection ;
  - quelqu'un qui pourrait pousser sur `main` pourrait livrer du code sur le serveur : c'est le principe du déploiement continu. Le dépôt est privé et je suis seul à y écrire.
- **Vérifié (15/12/2026) :**
  - `make vps-deploy` par le nouveau chemin : « API 200, enrôlement 400, page 200, broker TLS ok, 7 services en marche » ;
  - **retour arrière :** j'ai envoyé exprès un Caddyfile cassé. Caddy redémarre en boucle, la vérification voit « API 000, page 000, 6 services », remet la version précédente, puis voit de nouveau « API 200, enrôlement 400, page 200, broker TLS ok, 7 services ». Coupure de la page d'environ une minute ; le boîtier, qui passe par Mosquitto, n'a pas été coupé.

### D39 : le boîtier ne publie plus pendant la réception d'un message

*Date : 15/12/2026*

- **Symptôme :** en revenant sur l'app pendant une sortie, « mesure reçue il y a plusieurs minutes » alors que le boîtier est allumé et connecté. Seul un RESET du boîtier relançait tout.
- **Diagnostic (journaux du broker) :** « Client box-01 has exceeded timeout, disconnecting » : le broker n'a rien reçu pendant 15 s (1,5 × keep-alive de 10 s), alors que le boîtier mesure toutes les 5 s. Ces coupures suivent de peu une connexion de l'app, ou la reconnexion du boîtier lui-même. Le boîtier met ensuite de 1 à 5 minutes à revenir.
- **Cause :** quand l'app revient au premier plan pendant une sortie, elle republie le profil de seuils (QoS 1, retained) ; le broker le renvoie aussi au boîtier juste après chaque connexion. Le boîtier le traite dans `onMqttMessage`, qui appelait `updateState()`, donc **publiait l'état en QoS 1 pendant la réception**. Or `endMessage()` d'ArduinoMqttClient 0.1.8 attend l'accusé du broker en rappelant `poll()`, qui ne lit plus rien tant que la réception en cours n'est pas finie : la boucle restait figée jusqu'au délai d'attente (**30 s par défaut**). Plus de mesures, plus de pings : le broker coupait. Ensuite, chaque envoi QoS 1 sur la connexion morte refigeait la boucle 30 s, ce qui retardait la détection de la coupure.
- **Correction (firmware 0.2.1) :**
  - pendant la réception, les LED changent tout de suite mais la publication de l'état est seulement notée (`statePending`) ; `loop()` la fait juste après `mqtt.poll()` ;
  - délai d'attente du broker ramené à 5 s (`MQTT_TIMEOUT_MS`), sous les 15 s au bout desquelles le broker coupe.
- **Ce qui ne change pas :** les mesures restent en QoS 0, l'état et la présence en QoS 1 retained, le contrat MQTT est le même.
- **Leçon :** une bibliothèque « simple » peut bloquer en silence. Ce sont les journaux du broker (horodatés) qui ont montré que le boîtier se taisait, et pas l'app.

### D40 : MQTT plutôt que HTTP, mesuré sur le serveur en ligne

*Date : 15/12/2026*

- **Question :** D4 choisit MQTT « parce que c'est fait pour le temps réel », sans chiffre. Je compare donc avec ce qu'aurait fait une app en HTTP : interroger le serveur toutes les P secondes (polling).
- **Méthode :** `make mesure-protocoles` (`scripts/mesure-protocoles.mjs`), depuis le Mac (Wi-Fi), vers le VPS. Le script ouvre deux connexions WSS avec la bibliothèque MQTT de l'app, l'une pour jouer le boîtier et l'autre le téléphone. Il envoie 100 mesures de la même forme que celles du boîtier, en QoS 0 puis en QoS 1, puis attend 65 s sans rien envoyer. Côté HTTP : 100 requêtes HTTPS vers l'API du même serveur avec la connexion gardée ouverte, puis 20 avec une nouvelle connexion à chaque fois. Les octets sont comptés sur la connexion TCP, chiffrement, en-têtes et cadrage compris. Résultats complets dans `docs/mesures/protocoles-2026-12-15-15-16.md`.
- **Résultats (côté téléphone) :**

  | | MQTT QoS 0 (poussé) | MQTT QoS 1 | HTTP, interrogation toutes les 5 s |
  |---|---|---|---|
  | Latence boîtier → app | **45 ms** médiane (p95 142 ms) | 97 ms (p95 362 ms) | 2,5 s en moyenne, 5,1 s au pire (attente + aller-retour de 28 ms) |
  | Octets par mesure | **128** | 217 (+ l'accusé PUBACK) | 524 par requête, même sans nouveauté |
  | Octets par heure de sortie | **96 Ko** | — | 368 Ko (connexion gardée), 5,1 Mo (nouvelle connexion à chaque fois : 7,3 Ko de négociation TLS par requête) |
  | Au repos (rien à envoyer) | **6 Ko par heure** (ping toutes les 30 s) | — | inchangé : 368 Ko par heure |

- **Lecture :**
  - pour une même fréquence de 5 s, HTTP arrive **environ 50 fois plus tard** et consomme **environ 4 fois plus** pendant une sortie, **60 fois plus** au repos. Pour s'approcher de la latence de MQTT, il faudrait interroger chaque seconde : 1,8 Mo par heure, et toujours une demi-seconde de retard en moyenne ;
  - **QoS :** la QoS 1 double la latence et coûte 70 % d'octets en plus (l'accusé repart du téléphone). Ça confirme le choix par message : QoS 0 pour les mesures, remplacées 5 s plus tard ; QoS 1 seulement pour l'état, les alertes et les commandes, qu'on ne doit pas perdre (D11, D39) ;
  - ouvrir une connexion coûte cher dans les deux cas (7,8 Ko et 0,5 s pour MQTT) : MQTT la paie **une fois**, un polling qui laisse la radio se mettre en veille la paierait à chaque requête.
- **Limites de la mesure :**
  - un seul réseau (le Wi-Fi du Mac), un seul moment ; en 4G la latence et le coût d'une connexion seraient plus élevés, ce qui avantage encore MQTT ;
  - le « boîtier » du test passe par WSS comme l'app, alors que le vrai boîtier utilise MQTT sur TLS (port 8883) ;
  - la réponse HTTP de test (`/v1/health`) est **plus petite** qu'une vraie mesure et sans mot de passe : HTTP est avantagé ;
  - les octets comptés ne sont pas la batterie : je n'ai pas mesuré la consommation du téléphone ; je m'appuie sur le fait que la radio reste active tant qu'elle émet ou reçoit ;
  - HTTP/1.1 (client Node) ; HTTP/2 réduirait un peu les en-têtes, sans changer l'attente due au polling.
- **Ce que j'améliorerais :** refaire la mesure en 4G depuis l'iPhone, et mesurer la batterie sur une sortie d'une heure (MQTT contre polling).

### D41 : la sécurité prouvée depuis Internet (pentest, capture, ETSI)

*Date : 15 et 16/12/2026*

- **Pourquoi :** le dossier sécurité décrivait les protections, mais beaucoup de vérifications dataient de l'installation du Mac. Le serveur est maintenant sur Internet : je l'attaque comme le ferait un inconnu, et je garde chaque résultat.
- **Trois scripts, rejouables :**
  - `make pentest-vps` : 36 tests depuis Internet (ports, versions TLS, identités, entrées piégées, routes d'administration, force brute, SSH, puis droits du compte « mze ») ;
  - `make test-acl` : copie jetable du broker (même image 2.0.20, même `acl-app`) pour vérifier ce qui est **livré** ;
  - `make capture-lab-prod` : un relais entre le client et le broker recopie les octets, comme un espion sur le même Wi-Fi.
- **Résultats (`docs/mesures/`) :**
  - pentest : **33/33 conformes**. Seuls 22, 80 et 443 sont ouverts. TLS 1.0 et 1.1 sont refusés. Le port des boîtiers coupe la connexion sans certificat (« certificate required »). Les routes d'administration sont introuvables depuis Internet. Le 6e mauvais mot de passe reçoit un 429. Le SSH n'accepte que les clés. « mze » ne peut ni publier de fausses mesures, ni se déclarer « en ligne » à la place du boîtier, ni commander un autre boîtier ;
  - **surprise, analysée :** « mze » **obtient** l'abonnement à `#` et à `devices/#`. Mosquitto 2 accepte un abonnement large, puis vérifie les droits **à chaque message livré**. Sur la copie du broker, aucun message de box-02 ni d'un autre topic n'est livré à « mze ». Ce n'est donc pas une fuite, mais une protection placée ailleurs que là où je l'attendais ;
  - capture : sur le lab du cours (1883), le compte, le mot de passe, le topic et la mesure sont **lisibles** ; sur le VPS, rien n'est lisible, sauf le nom du serveur (SNI) ;
  - **effet imprévu :** un scan large de 1 041 ports, refait vingt minutes plus tard, a fait bloquer l'adresse du Mac sur **tous** les ports du VPS pendant **environ 10 minutes**. Ni fail2ban ni le pare-feu du VPS n'ont rien enregistré : c'est la protection de l'hébergeur, en amont. Pendant ce temps, le serveur restait joignable en 4G, et le boîtier aussi (il passe par le partage de connexion de l'iPhone). Le scan est désormais limité à 29 ports sensibles ;
  - ETSI EN 303 645 (`securite.md` § 9) : **7 règles respectées, 6 partielles, 1 non faite** (5.2, signalement des failles).
- **Limites :**
  - je teste depuis Internet, sans accès au code du serveur : ce n'est pas un audit complet (pas de revue des dépendances, ni de test de l'app elle-même) ;
  - la force brute sur le **broker** n'est toujours pas limitée par adresse (L5) : seule l'API bloque ;
  - le compte « proche » n'a pas été retesté depuis Internet (il l'a été sur un broker de test, D31) ;
  - la capture montre ce que voit un espion **sur le chemin**, pas une attaque sur le serveur lui-même.
- **Ce que j'améliorerais :** limiter les essais de mot de passe sur le broker (plugin ou fail2ban sur ses journaux), publier un `/.well-known/security.txt` (règle 5.2), rejouer le pentest dans la CI après chaque déploiement, en version courte.

### D42 : nouveau design de l'app, l'état de sécurité en grand

*Date : 16/12/2026*

- **Problème :** l'ancien accueil laissait beaucoup de vide (gros titre « Prêt pour ta sortie ? », carte du boîtier très haute) et ne montrait ni la tendance de pression ni les sorties passées.
- **Méthode :** j'ai d'abord dessiné des maquettes, puis d'autres inspirées d'apps de santé et de sport. J'ai choisi la combinaison « G1 » : la grande carte colorée d'une maquette, avec la structure en raccourcis d'une autre.
- **Choix :**
  - en haut, une grande carte dans la couleur PLEINE du niveau (vert, orange, rouge), avec la température en gros, la cause, un conseil et la prochaine borne (« passe au rouge à 30 °C ») ; le choix d'activité se fait dans la carte ;
  - des raccourcis (Démarrer, Historique, Proches, Boîtier) ;
  - une carte Pression avec la courbe et la tendance, calculées par la même fonction que la surveillance d'orage (`analyzePressure`, D7) : l'écran et l'alerte ne peuvent pas se contredire ;
  - deux tuiles (Humidité, Boîtier avec la couleur réelle des LEDs et l'âge de la mesure), puis la dernière sortie (serveur + téléphone, comme l'Historique, D28).
- **Règle D6 respectée :** la grande carte est la seule surface verte, orange ou rouge ; les tuiles utilisent des teintes bleu et violet.
- **Même style sur les autres onglets :**
  - Sortie : le chrono passe dans la grande carte de couleur, tuiles pastel, carte Pression bleue, SOS en rouge plein ;
  - Historique : grande carte sombre avec les kilomètres des 7 derniers jours en barres, temps total, température moyenne, badge « OK / Vigilance / Alerte » par sortie ;
  - Proches : le code de suivi dans une carte bleue, le choix « Qui voit ma position ? » en trois cartes à icônes ;
  - Réglages : le compte en haut, et les seuils dessinés en barre rouge / orange / vert au-dessus des boutons − / +.
  La logique ne change pas : seule la présentation est refaite (composants communs `Tile` et `IconSquare`).
- **Testé :** la prochaine borne (`nextTempLimit`), le découpage de la barre des seuils (`thresholdSegments`) et les statistiques de l'historique (`lib/stats.ts`), soit 11 tests de plus ; les écrans vérifiés en version web avec les vraies données du VPS, sauf la sortie en cours.

### D43 : un QR code pour suivre une sortie

*Date : 16/12/2026*

- **Problème :** pour suivre une sortie, un proche devait recevoir le lien par message, ou recopier le code. Quand il est à côté de moi (au départ, à la maison), c'est plus long que nécessaire.
- **Choix :** un bouton « QR code » dans la carte de partage (onglet Proches) affiche le QR code du **lien de suivi**. Le proche le scanne avec l'appareil photo de son téléphone : la page de suivi s'ouvre dans son navigateur, sans compte ni application.
- **Sécurité :** le QR code contient exactement le même lien que « Envoyer le lien » : rien de plus n'est partagé. « Nouveau code » rend aussi l'ancien QR code inutile.
- **Bibliothèque :** `react-native-qrcode-svg`, en JavaScript seul ; elle dessine avec `react-native-svg`, déjà présent. Pas de module natif à compiler.
- **Correction au passage :** l'anneau décoratif des grandes cartes déborde volontairement du coin. Sur le web, toucher un bouton de la carte la faisait défiler de côté pour « montrer » ce débordement. L'anneau est maintenant rangé dans son propre cadre (`HeroRing`).

### D44 : « Jamais » veut dire jamais (bug de partage de position corrigé)

*Date : 17/12/2026*

- **Problème trouvé en répétition :** réglage « Qui voit ma position ? » sur **Jamais**, orage simulé : le message d'alerte envoyé aux proches contenait quand même ma position.
- **Cause :** pour l'alerte orage et le SOS, l'app appelait `sharedPosition(true)`. Ce `true` servait à dire « une alerte part maintenant » (l'état « alerte en cours » n'est à jour qu'au rendu suivant), mais il passait **avant** le réglage, y compris « jamais ». Le statut envoyé en continu, lui, respectait bien le réglage.
- **Correction :** la règle est sortie dans une fonction pure, `canSharePosition` (`mobile/src/lib/sharePolicy.ts`), seul endroit où l'on décide :
  - une demande de position acceptée à la main pour la sortie (D31) l'emporte : c'est un consentement explicite ;
  - **jamais** : aucune position, même pendant une alerte ou un SOS ;
  - **toute la sortie** : toujours ;
  - **en cas d'alerte** : seulement après une alerte ou un SOS.
- **Testé :** 4 tests, dont « jamais + alerte = pas de position ».
- **Portée de la fuite :** le message d'alerte n'est pas conservé par le broker (pas de `retain`) et l'historien n'enregistre pas `share/…`. La position n'a été vue que par une page de suivi ouverte à ce moment-là.
- **Ce que j'en retiens :** une règle de vie privée ne doit pas être recopiée dans plusieurs appels avec des options qui la contournent ; elle doit vivre dans une seule fonction testée.

---

## Questions ouvertes

- ~~**Rétention :** InfluxDB ou TimescaleDB ?~~ → InfluxDB (D27).
- **Firmware :** Arduino (C++) ou MicroPython ?
- **Simulation :** faux boîtier Node.js en place (D10) ; le firmware Wokwi reste à faire.
- **Seuils vert / orange / rouge :** valeurs provisoires par activité dans `mobile/src/constants/activities.ts` ; sources à trouver pour les justifier.