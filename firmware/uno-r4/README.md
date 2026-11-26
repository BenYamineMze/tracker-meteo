# Firmware du vrai boîtier — Arduino UNO R4 WiFi

Le boîtier fourni est une **Arduino UNO R4 WiFi** :

- microcontrôleur principal **Renesas RA4M1** : c'est lui qui exécute le firmware ;
- module **ESP32-S3** utilisé uniquement comme puce **Wi-Fi / Bluetooth** (bibliothèque `WiFiS3`) ;
- **matrice de 12 × 8 LEDs** rouges intégrée (bibliothèque `Arduino_LED_Matrix`) ;
- connecteur **Qwiic** (I2C, 3,3 V) pour brancher un capteur sans soudure ;
- Wi-Fi **2,4 GHz uniquement**.

Le firmware respecte le même contrat MQTT que le faux boîtier (`docs/architecture.md`).
⚠️ Ne jamais faire tourner le faux boîtier et le vrai avec le même identifiant (`box-01`).

## Installation (une seule fois)

Sur un Mac Apple Silicon, les outils Arduino (compilateur, téléversement) sont des programmes Intel : il faut Rosetta 2.

```bash
softwareupdate --install-rosetta --agree-to-license
brew install arduino-cli
arduino-cli core install arduino:renesas_uno
arduino-cli lib install ArduinoGraphics
```

## Compiler et téléverser

Brancher la carte en USB-C, puis trouver son port :

```bash
arduino-cli board list
```

Depuis `firmware/uno-r4/` (remplacer le port par celui affiché) :

```bash
arduino-cli compile --fqbn arduino:renesas_uno:unor4wifi hello_matrix
arduino-cli upload -p /dev/cu.usbmodemXXXX --fqbn arduino:renesas_uno:unor4wifi hello_matrix
```

Lire les messages de la carte (Ctrl+C pour quitter) :

```bash
arduino-cli monitor -p /dev/cu.usbmodemXXXX -c baudrate=115200
```

## Programmes

| Dossier | Rôle |
|---|---|
| `hello_matrix/` | Premier test : texte qui défile sur la matrice, compteur sur le port série |
| `tracker_box/` | **Le firmware du boîtier** : Wi-Fi, MQTT, Last Will, seuils, commandes, LEDs et icônes |

## Firmware `tracker_box`

Bibliothèques à installer une fois :

```bash
arduino-cli lib install ArduinoMqttClient ArduinoJson
```

Avant la première compilation, créer le fichier des secrets (exclu de Git) et le remplir :

```bash
cp tracker_box/secrets.example.h tracker_box/secrets.h
```

- `WIFI_SSID` / `WIFI_PASS` : le partage de connexion du téléphone (sur iPhone, activer « Maximiser la compatibilité » pour le 2,4 GHz) ;
- `BROKER_HOST` : l'adresse IP du Mac **sur ce même réseau** (`ipconfig getifaddr en0`).

Compiler et téléverser :

```bash
arduino-cli compile --fqbn arduino:renesas_uno:unor4wifi tracker_box
arduino-cli upload -p /dev/cu.usbmodemXXXX --fqbn arduino:renesas_uno:unor4wifi tracker_box
```

| Fichier | Rôle |
|---|---|
| `tracker_box.ino` | Connexion Wi-Fi et MQTT, Last Will, réception des messages, boucle de mesure |
| `config.h` | Identifiant, topics, rythmes, broches des LEDs |
| `safety.h` | Calcul du niveau (même règle que l'app et le faux boîtier) et validation des messages |
| `real_sensor.h` | Capteur physique DHT11 sur D2 (température, humidité ; bibliothèque « DHT sensor library » d'Adafruit) |
| `sim_weather.h` | Mesures simulées en attendant le BME280 et pression (le DHT11 ne la mesure pas) ; touches r réel, n / f / h simulé, s orage, c efface la commande de l'app |
| `matrix_icons.h` | Icônes de la matrice : coche (vert), ! (orange), croix (rouge), « ... » (hors ligne) |
| `secrets.example.h` | Modèle du fichier des secrets |
| `enrollment.h` | Enrôlement sécurisé : clé dans l'élément sécurisé, CSR, échange HTTPS, réception du certificat |
| `ca_pin.h` | CA du lab épinglée (copiée depuis `backend/secure/wokwi/ca_pin.h`, exclue de Git) |

### Mode sécurisé (par défaut, `SECURE_MQTT 1` dans `config.h`)

Le boîtier s'enrôle auprès du service du lab (`backend/secure/`, voir `TRACKER.md`) puis se connecte au broker en **mTLS** :

1. Au démarrage, il prépare sa clé P-256 **dans l'élément sécurisé** du module ESP32-S3 (emplacement 210) et affiche son **empreinte** sur le moniteur série (et un cadenas sur la matrice).
2. Il envoie sa demande en HTTPS à `ENROLL_HOST:8443`, en vérifiant le serveur avec `ca_pin.h`.
3. L'administrateur compare l'empreinte et approuve (page admin ou `enroll.py approve`).
4. Il reçoit son certificat, la CA et l'adresse du broker, puis se connecte en mTLS.

**La clé est conservée** d'un démarrage à l'autre : après une coupure, le service renvoie le certificat déjà approuvé, sans nouvelle approbation. Pour une nouvelle clé : `FORCE_NEW_KEY 1`, téléverser, puis remettre à `0`.

Préparer avant de téléverser :

```bash
cp ../../backend/secure/wokwi/ca_pin.h tracker_box/ca_pin.h
```

et remplir `ENROLL_HOST` dans `secrets.h` avec l'IP du Mac. Elle doit figurer dans les certificats du lab **en `IP:` et en `DNS:`** (voir `backend/secure/TRACKER.md`).

Diagnostic en cas d'échec (moniteur série) : « injoignable » = pas le même réseau, service arrêté ou mauvaise adresse ; « joignable, mais son certificat est refusé » = CA, nom ou date du certificat.

Mode non sécurisé (broker de développement sur le port 1883) : mettre `SECURE_MQTT 0`.

LEDs externes (facultatives) : vert sur la broche 9, orange sur la 10, rouge sur la 11, chacune avec une résistance de 220 Ω vers GND.
