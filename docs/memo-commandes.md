# Mémo des commandes

Les commandes du quotidien, dans l'ordre où on les utilise. Tous les chemins partent de la racine du
dépôt (`~/tracker-meteo`). Les explications détaillées sont dans les README de chaque dossier et dans
[`explications.md`](explications.md).

> Les secrets (mots de passe, jeton admin, token InfluxDB) ne figurent jamais ici : on les **lit** dans
> leur fichier quand on en a besoin, sans les copier ailleurs.

---

## 0. Serveur en ligne (VPS, D35)

Les services tournent en permanence sur https://vps125300.serveur-vps.net : rien à démarrer sur le Mac.

| Commande | Effet |
|---|---|
| `make vps-status` | état des services, boîtiers approuvés, disque |
| `make vps-deploy` | envoie la dernière version à la main (d'habitude, la CI le fait seule, D38) |
| `make vps-compte NOM=mze` | crée ou change un mot de passe (12 caractères au moins) |
| `make vps-tunnel` | ouvre Grafana (13001), InfluxDB (18086) et la page admin (18444) sur le Mac |
| `make mesure-protocoles` | mesure MQTT contre HTTP sur le VPS : latence et octets (3 min, mot de passe demandé, D40) |
| `make pentest-vps` | test d'intrusion du VPS vu d'Internet (mot de passe demandé ; bloque ton IP 5 min sur l'historique ; une fois par heure au plus, D41) |
| `make test-acl` | copie jetable du broker : un abonnement à `#` ne livre rien d'interdit (Docker, D41) |
| `make capture-lab-prod` | ce qu'un espion voit : lab du cours en clair contre VPS chiffré (le lab doit tourner, D41) |
| `make vps-comptes-admin` | affiche les comptes d'administration et le jeton |
| `make vps-approuver EMPREINTE=…` | approuve un boîtier pour 48 h, **après avoir comparé l'empreinte** |
| `make vps-revoquer` | révoque `box-01` (certificat expiré, perte) |
| `make box-vps` ou `make box-mac`, puis `make upload` | choisit le serveur du boîtier |

Connexion directe : `ssh root@vps125300.serveur-vps.net` (par clé seulement : sauvegarder `~/.ssh/id_ed25519`).
Expo Go utilise le Mac ; pour le VPS : `EXPO_PUBLIC_SERVER_HOST=vps125300.serveur-vps.net npx expo start`.
L'hébergeur du VPS ne laisse entrer que 22, 80 et 443 : le boîtier s'enrôle par le 443 et parle au broker par le 80 (D37).

---

## 1. Démarrer toute la chaîne sur le Mac (secours)

**En une commande** (recommandé), depuis la racine du dépôt :

| Commande | Effet |
|---|---|
| `make` | liste toutes les commandes |
| `make start` | démarre ce qui manque, puis affiche l'état de santé |
| `make start-web` | idem, en refaisant la version web (après un changement de l'app) |
| `make status` | état de santé seulement (ne démarre rien) |
| `make links` | liens web utiles avec leur état : Grafana, InfluxDB, page admin, API, **pages de suivi avec les vrais codes** |
| `make open` | ouvre Grafana et les pages de suivi dans le navigateur |
| `make stop` / `make stop-all` | arrête les services Python / et aussi les conteneurs |
| `make logs` | suit les journaux des services |
| `make test` | toutes les vérifications, comme la CI |
| `make install-ios APPLE_TEAM_ID=…` | installe l'app sur l'iPhone branché |
| `make build-android` | construit l'AAB pour le Play Store |
| `make firmware` / `make upload` / `make monitor` | compile / téléverse le firmware / moniteur série |

Les cibles appellent `scripts/start-demo.sh` et `scripts/stop-demo.sh`, utilisables aussi directement.

Le script vérifie le réseau, lance Docker si besoin, démarre les conteneurs et les services
(sans jamais afficher de secret), puis contrôle chaque port, la connexion du boîtier et **le temps
restant avant l'expiration de son certificat**. Journaux : `.run/logs/`.

Le détail, si on veut tout faire à la main :

Avant tout : le Mac et le boîtier sont sur le **partage de connexion de l'iPhone**, avec « Optimiser la
compatibilité » activé (le boîtier ne capte que le 2,4 GHz). Adresse du Mac attendue : `172.20.10.2`.

```bash
ipconfig getifaddr en0                       # doit afficher 172.20.10.2
```

| Ordre | Quoi | Commande (un terminal chacun) |
|---|---|---|
| 1 | Broker sécurisé | `cd backend/secure/mosquitto && docker compose up -d` |
| 2 | Service d'enrôlement | `cd backend/secure/enrollment_service && M2DFS_MQTT_HOST=172.20.10.2 ../.venv/bin/python enroll.py serve` |
| 3 | Historique (InfluxDB + Grafana) | `cd backend/history && docker compose up -d` |
| 4 | Service d'historique | `cd backend/history && .venv/bin/python historian.py` |
| 4 bis | API de l'onglet Historique | `cd backend/history && .venv/bin/python api.py` |
| 4 ter | Page du lien de suivi (HTTPS 8447) | `python3 backend/web/serve_web.py` (après `cd mobile && npx expo export --platform web --output-dir dist-web`) |
| 5 | App mobile | `cd mobile && npx expo start` |
| 6 | Boîtier | brancher la carte en USB (il se connecte seul en 20 à 40 s) |
| 7 | Moniteur série (optionnel) | `arduino-cli monitor -p /dev/cu.usbmodemE83DC1ECC3B02 -c baudrate=115200` |

Vérifier que tout tourne :

```bash
docker ps --format '{{.Names}}  {{.Status}}'   # m2dfs-secured-v3, tracker-influxdb, tracker-grafana
```

---

## 2. Broker sécurisé (`backend/secure/mosquitto`)

```bash
cd backend/secure/mosquitto
docker compose up -d                           # démarrer
docker compose down                            # arrêter
docker logs -f m2dfs-secured-v3                # journaux (connexions, refus)
docker kill -s HUP m2dfs-secured-v3            # relire ACL et mots de passe sans couper les clients
```

| Port (Mac) | Pour qui | Sécurité |
|---|---|---|
| `8884` | boîtiers, `historian`, outils du lab | mTLS (certificat client) |
| `9443` | apps (téléphone, navigateur) | WSS + identifiant / mot de passe |

**Comptes de l'app** (port 9443) :

```bash
cd backend/secure/mosquitto
./add-app-user.sh mze                          # créer ou changer un mot de passe (saisi au clavier)
```

Les droits de chaque compte se règlent dans `acl-app`, puis `docker kill -s HUP m2dfs-secured-v3`.

---

## 3. Enrôlement des boîtiers (`backend/secure/enrollment_service`)

```bash
cd backend/secure/enrollment_service
M2DFS_MQTT_HOST=172.20.10.2 ../.venv/bin/python enroll.py serve   # service (8443) + page admin (8444)
../.venv/bin/python enroll.py list                                 # demandes et boîtiers approuvés
../.venv/bin/python enroll.py approve <début de l'empreinte>       # approuver (8 h par défaut)
../.venv/bin/python enroll.py approve <empreinte> --hours 48       # certificat plus long (48 h max)
../.venv/bin/python enroll.py reject <empreinte>                   # refuser une demande
../.venv/bin/python enroll.py revoke box-01                        # retirer les droits d'un boîtier
```

- Page admin : http://172.20.10.2:8444/admin, avec le **jeton admin**, à lire dans le fichier :
  `cat backend/secure/enrollment_service/admin.token`
- **Toujours** comparer l'empreinte de la page avec celle du moniteur série du boîtier avant d'approuver.

**Certificat expiré** (le moniteur affiche `! Certificat expire`) :

```bash
../.venv/bin/python enroll.py revoke box-01
```

Puis RESET du boîtier, et nouvelle approbation de son empreinte (la même, puisque la clé est conservée).

**Changement d'adresse IP du Mac** (autre réseau) : voir `backend/secure/TRACKER.md` (regénérer les
certificats du serveur avec `EXTRA_SAN`).

---

## 4. Boîtier (Arduino UNO R4 WiFi, `firmware/uno-r4`)

```bash
cd firmware/uno-r4
arduino-cli board list                                             # trouver le port de la carte
arduino-cli compile --fqbn arduino:renesas_uno:unor4wifi tracker_box
arduino-cli compile --fqbn arduino:renesas_uno:unor4wifi -u -p /dev/cu.usbmodemE83DC1ECC3B02 tracker_box   # compiler + téléverser
arduino-cli monitor -p /dev/cu.usbmodemE83DC1ECC3B02 -c baudrate=115200                                   # moniteur série (Ctrl+C pour quitter)
```

**Touches dans le moniteur série** (taper la lettre puis Entrée) :

| Touche | Effet |
|---|---|
| `r` | mesures **réelles** du DHT11 (pression simulée, stable) |
| `n` | scénario simulé normal |
| `f` | scénario simulé froid |
| `h` | scénario simulé chaud et humide |
| `s` | orage : la pression chute (en mode réel, température et humidité restent réelles) |
| `c` | efface la commande reçue de l'app (retour au calcul du boîtier) |

**Sketchs de test** (remplacent temporairement le firmware, à remettre ensuite) :

| Sketch | Sert à |
|---|---|
| `hello_matrix` | vérifier la carte (texte qui défile) |
| `hello_leds` | vérifier le câblage des LEDs (9 vert, 10 orange, 11 rouge) |
| `hello_dht` | diagnostiquer le DHT11 sur D2 (réponse du capteur, impulsion par impulsion) |

Câblage du DHT11 : `+` → 5V, `out` → D2, `−` → GND (se fier au marquage du module, pas aux couleurs des fils).

---

## 5. Application mobile (`mobile`)

```bash
cd mobile
npx expo start                                 # puis scanner le QR code avec Expo Go
```

Dans le terminal d'Expo : `r` recharge l'app, `w` l'ouvre dans le navigateur, `j` ouvre le débogueur.

```bash
npx tsc --noEmit                               # vérifier les types
npx eslint src                                 # vérifier le code
npx expo login                                 # si Expo Go affiche une erreur de connexion
```

Connexion au broker : onglet **Réglages > Compte** (identifiant et mot de passe du compte d'app).

---

## 6. Historique (`backend/history`)

```bash
cd backend/history
docker compose up -d                           # InfluxDB (8086) + Grafana (3001)
docker compose down                            # arrêter (les données sont gardées)
.venv/bin/python historian.py                  # enregistrer les messages MQTT dans InfluxDB
.venv/bin/python historian.py rebuild          # recalculer les résumés de sortie
.venv/bin/python api.py                        # API HTTPS de l'onglet Historique (port 8445)
curl --cacert ../secure/mosquitto/tls/certs/ca.crt https://localhost:8445/v1/health   # l'API répond ?
```

- Grafana : http://localhost:3001, tableau de bord « Tracker Météo ».
  Le compte est dans `.env` : `grep GRAFANA backend/history/.env`
- InfluxDB : http://localhost:8086 (compte dans `.env`).

**Requête Flux en ligne de commande :**

```bash
cd backend/history
set -a; . ./.env; set +a
docker exec tracker-influxdb influx query --org "$INFLUX_ORG" --token "$INFLUX_TOKEN" \
  'from(bucket:"meteo") |> range(start:-1h) |> filter(fn:(r) => r._measurement == "telemetry" and r._field == "temp_c") |> last()'
```

---

## 7. Outils de développement (sans matériel)

```bash
# broker non sécurisé du cours (1883 / 9001) : docker compose up -d dans le dossier du lab, hors dépôt
cd firmware/simulator && npm start             # faux boîtier sur ce broker
SCENARIO=storm npm start                       # faux boîtier qui démarre en orage
```

Le faux boîtier et le vrai utilisent le même identifiant (`box-01`) : n'en lancer **qu'un seul** à la fois,
sinon le broker les déconnecte à tour de rôle.

---

## 8. Vérifier la sécurité

```bash
cd backend/secure/scripts
M2DFS_MQTT_HOST=localhost ../.venv/bin/python acl_check.py box-test     # droits d'un boîtier
../.venv/bin/python app_access_check.py <mdp de mze> <mdp de proche>    # droits des comptes d'app
```

`app_access_check.py` prend les mots de passe en argument : ils restent dans l'historique du terminal.
L'effacer ensuite (`history -c`) ou taper un espace avant la commande.

---

## 5 bis. App installée (D33)

Expo Go reste le mode de développement : `cd mobile && npx expo start`, comme avant.

```bash
APPLE_TEAM_ID=<ton équipe> npm run install:ios   # iPhone branché ET déverrouillé (compte gratuit : 7 jours)
cd mobile && npm run build:android        # AAB signé pour le Play Store
SERVER_HOST=192.168.1.20 npm run build:android   # si le Mac a une autre adresse
```

- `APPLE_TEAM_ID` : identifiant de ta Personal Team (Xcode > Settings > Accounts, ou `defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier`)
- Première installation sur un iPhone : **Réglages > Général > VPN et gestion de l'appareil > faire confiance**, puis autoriser l'accès au **réseau local** au premier lancement
- AAB produit : `mobile/android/app/build/outputs/bundle/release/app-release.aab`
- Clé d'envoi Android : `mobile/credentials/android/` (jamais versionnée, **à sauvegarder**)
- Fiche et formulaires du Play Store : [`play-store.md`](play-store.md)
- À chaque envoi sur le Play Store : augmenter `versionCode` dans `mobile/app.config.js`

---

## 8 bis. Tests et intégration continue (D32)

```bash
cd mobile && npm test                     # tests de l'app (Vitest)
cd mobile && npm run typecheck && npm run lint
cd backend/history && .venv/bin/pip install -r requirements-dev.txt   # la première fois
cd backend/history && .venv/bin/python -m pytest -q tests            # tests du back-end
gh run list --limit 5                     # derniers passages de la CI sur GitHub
gh run view --web                         # ouvrir le dernier passage dans le navigateur
```

La CI (`.github/workflows/ci.yml`) tourne à chaque `git push`. Sur `main`, les artefacts
(version web, binaire du firmware) se téléchargent depuis l'onglet **Actions** du dépôt.

**Déploiement continu (D38) :** sur `main`, si les trois vérifications sont vertes, le job
« Mise en ligne sur le VPS » envoie le back-end et la page de suivi, vérifie que tout répond
et remet la version précédente sinon. Plus besoin de `make vps-deploy`, qui reste le plan B.

```bash
make vps-cle-ci                           # une seule fois : clé SSH de déploiement pour GitHub
gh run watch                              # suivre le passage en cours, déploiement compris
ssh root@vps125300.serveur-vps.net cat /opt/tracker/releases/historique   # versions mises en ligne
```

---

## 9. Dépannage rapide

| Symptôme | Cause probable | Solution |
|---|---|---|
| `Serial port busy` au téléversement | le moniteur série est ouvert | `Ctrl+C` dans le moniteur, puis relancer |
| `No device found` au téléversement | le pont USB de la carte est bloqué | débrancher l'USB 5 s, rebrancher, relancer |
| `! Wi-Fi injoignable` | partage en 5 GHz, ou écran du partage fermé | « Optimiser la compatibilité » + ouvrir l'écran Partage de connexion, puis RESET |
| `Service injoignable` (enrôlement) | le Mac a changé de réseau | `ipconfig getifaddr en0` doit donner `172.20.10.2` |
| `! Certificat expire` | certificat de 8 h dépassé | `revoke box-01`, RESET, réapprouver |
| LED clignote, fausses alertes | deux boîtiers avec le même identifiant | arrêter le faux boîtier |
| LED rouge alors que tout est calme | commande de l'app encore active (30 min) | touche `c`, ou attendre, ou RESET |
| `! DHT11 : lecture impossible` | câblage du capteur | vérifier `+` 5V / `out` D2 / `−` GND, puis `r` |
| L'app affiche « Déconnecté » | broker arrêté, compte absent, ou CA non approuvée sur l'iPhone | `docker ps`, Réglages > Compte, profil de la CA |
| Le lien de suivi ne s'ouvre pas | `serve_web.py` arrêté, ou version web pas exportée | `cd mobile && npx expo export --platform web --output-dir dist-web`, puis `python3 backend/web/serve_web.py` |
| Lien de suivi : « Connexion requise » | le navigateur n'a pas de compte | entrer le compte `proche` |
| Lien de suivi : « certificat non reconnu » | l'appareil du proche ne connaît pas la CA du lab | approuver `ca.crt` sur cet appareil (profil iOS, ou trousseau macOS) |
| Grafana vide | `historian.py` arrêté | le relancer (les données manquantes sont perdues) |
| Plus rien ne se connecte après un arrêt de Docker | le conteneur du broker sécurisé s'est arrêté avec Docker | `docker start m2dfs-secured-v3`, puis relancer enrôlement, `historian.py`, `api.py` |
| App installée (iPhone) « Déconnecté » sans message | accès au réseau local refusé | Réglages > Confidentialité et sécurité > Réseau local > Tracker Meteo |
| App installée : la demande de position répond « pas de sortie » | aucune sortie en cours ; souvent la **position** n'est pas autorisée pour cette app (elle n'hérite pas des autorisations d'Expo Go) | Réglages > Confidentialité et sécurité > Service de localisation > Tracker Meteo > « Lorsque l'app est active », puis démarrer une sortie |
| Le proche ne reçoit rien de l'app installée | l'app installée a **son propre code de suivi**, différent de celui d'Expo Go | renvoyer au proche le lien de l'onglet Proches de l'app installée |
| `npm run install:ios` : « needs to be unlocked » | iPhone verrouillé | le déverrouiller (verrouillage automatique sur « Jamais » le temps de la compilation) |
| Historique de l'app : « Serveur d'historique injoignable » | `api.py` arrêté, ou pare-feu du Mac | lancer `api.py` ; autoriser Python dans le pare-feu |
| Une sortie manque dans l'historique | `historian.py` arrêté à la fin de la sortie | `historian.py rebuild` |

---

## 10. Git

```bash
git status                                     # avant chaque commit : aucun secret dans la liste
git add <fichiers> && git commit -m "type: message"
```

Ne jamais commiter : `secrets.h`, `ca_pin.h`, `passwd`, `tls/private`, `tls/certs`, `admin.token`,
`state_store.json`, `.env`, `.venv`. Les `.gitignore` les excluent déjà : vérifier quand même.
