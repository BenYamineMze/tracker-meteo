# Broker sécurisé — adaptation au projet Tracker Météo

Ce dossier reprend le lab **lab-secured-v3** du cours (dépôt `noematic-eu/secured-mqtt-lab`,
auteur Baptiste Boussemart). Le fonctionnement d'origine est décrit dans `README.md` et
`PROVISION_FLOW.md`. Ce fichier ne décrit que **ce qui a été adapté** et **comment le lancer
sur un Mac** pour le projet.

## Principe en une phrase

Chaque boîtier génère sa propre clé, demande un certificat (CSR), un administrateur approuve
son empreinte, puis le boîtier se connecte au broker en **mTLS** (port 8884) et le broker
n'autorise que les topics de **son** identité (ACL).

## Ce qui a été adapté (marqué `[Tracker Météo]` dans le code)

| Fichier | Changement |
|---|---|
| `mosquitto/tls/gen-server.sh`, `gen-enroll.sh` | Variable `EXTRA_SAN` : ajoute l'adresse IP du Mac dans les certificats (le boîtier se connecte par cette IP sur le réseau local) |
| `enrollment_service/enroll.py` | ACL étendue au contrat du projet : le boîtier publie aussi `state` et lit `config/thresholds` ; l'app publie `config/thresholds`, `alert`, `session`, `position` et lit/écrit `share/#`. La réponse d'enrôlement annonce aussi les topics `state` et `thresholds` |
| `scripts/acl_check.py` | **Ajouté** : enrôle un boîtier de test et vérifie ses droits (autorisés et refusés) |
| `.gitignore` | Exclut tout le matériel secret : clés, certificats, état, jeton admin, `ca_pin.h`, `.venv` |

Le contrat MQTT du projet a, lui, adopté le préfixe du lab : `devices/{id}/…`, et la commande
de LED est sur `devices/{id}/cmd` (décision D22).

## Lancer sur le Mac

Une seule fois : l'environnement Python.

```bash
cd backend/secure
python3 -m venv .venv
.venv/bin/pip install -r scripts/requirements.txt
```

Générer la CA et les certificats (une fois, ou quand l'IP du Mac change). Remplacer l'IP par
celle du Mac sur le réseau du boîtier (`ipconfig getifaddr en0`) :

```bash
cd backend/secure/mosquitto/tls
SAN="IP:172.20.10.2,DNS:172.20.10.2"
./gen-ca.sh && EXTRA_SAN="$SAN" ./gen-server.sh && EXTRA_SAN="$SAN" ./gen-enroll.sh && ./gen-app.sh
```

**L'adresse doit figurer deux fois** : en `IP:` (vérifiée par les ordinateurs et les téléphones) et en
`DNS:` (la bibliothèque TLS de la puce Wi-Fi de la UNO R4 compare l'adresse comme un nom : sans
l'entrée `DNS:`, le boîtier refuse le certificat — constaté en test).

Si l'IP change ensuite : `FORCE=1 EXTRA_SAN="IP:<IP>,DNS:<IP>" ./gen-server.sh` et
`FORCE=1 EXTRA_SAN="IP:<IP>,DNS:<IP>" ./gen-enroll.sh`, puis relancer `serve`. La CA ne change pas :
le firmware n'a pas à être recompilé.

Publier la CA pour les sketches, démarrer le broker, puis le service d'enrôlement :

```bash
cd backend/secure/enrollment_service
../.venv/bin/python enroll.py pin-ca
cd ../mosquitto && docker compose up -d
cd ../enrollment_service
M2DFS_MQTT_HOST=172.20.10.2 ../.venv/bin/python enroll.py serve
```

`M2DFS_MQTT_HOST` est l'adresse annoncée aux boîtiers après l'accord (`localhost` pour un test
depuis le Mac lui-même). Le jeton admin s'affiche au démarrage et reste dans `admin.token`
(jamais versionné).

- Enrôlement (HTTPS) : port 8443 — Page admin (HTTP) : port 8444 — Broker MQTTS : port 8884
- Approuver en ligne de commande : `../.venv/bin/python enroll.py list`, puis `approve <début de l'empreinte>`
- Révoquer : `revoke <nom>`

## Vérifier

```bash
cd backend/secure/scripts
M2DFS_MQTT_HOST=localhost ../.venv/bin/python flux.py --name sensor-flux
M2DFS_MQTT_HOST=localhost ../.venv/bin/python acl_check.py box-test
```

Chaque script affiche une empreinte et attend l'accord (page admin ou `enroll.py approve`).

## Ce qui reste à faire

- **L'app mobile** : ce broker n'a qu'un port TCP avec certificat client ; une app React Native ne peut pas l'utiliser. Il faudra un port WebSocket sécurisé (WSS) avec une authentification par mot de passe ou jeton et ses propres règles d'ACL.
- Les avertissements de Mosquitto sur les droits du fichier `acl` (lisible par tous) : sans effet aujourd'hui, à corriger avant une version plus récente de Mosquitto.
