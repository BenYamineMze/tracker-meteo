# Tracker Météo-Activité

Un boîtier et une app qui préviennent le sportif d'extérieur (course, randonnée, pêche), et ses
proches, quand la météo devient dangereuse.

- Le **boîtier** (Arduino UNO R4 WiFi, capteur DHT11, trois LED) mesure la météo sur place et
  affiche le niveau de sécurité : vert, orange ou rouge.
- L'**app iPhone** (React Native / Expo) suit la sortie, détecte l'orage à la **chute de la
  pression** et alerte le sportif.
- Un **proche** suit la sortie depuis un simple lien web. Il voit que tout va bien, pas où l'on est,
  sauf si on l'a choisi.

Projet du module « Applications mobiles et connectées (IoT) », M2 Développement Full Stack.
Auteur : Benyamine Mze Hamadi.

## Architecture

```
Boîtier UNO R4 ──MQTT + certificat (mTLS)──▶ ┌───────────── VPS ─────────────┐
                                             │ Broker Mosquitto (ACL)        │
App iPhone ─────MQTT sur WebSocket (WSS)───▶ │   └─▶ historien ─▶ InfluxDB   │
Proche (web) ───MQTT sur WebSocket (WSS)───▶ │        API ─── Grafana        │
                                             └───────────────────────────────┘
```

Le boîtier et l'app ne se parlent jamais directement : tout passe par le broker. Le détail des
topics et des messages est dans [`docs/architecture.md`](docs/architecture.md).

## Par où commencer

| Pour comprendre… | Lire |
|---|---|
| **toute la chaîne et la sécurité, expliquées simplement** | [`docs/explications.md`](docs/explications.md) |
| pourquoi chaque choix a été fait (44 décisions datées) | [`docs/decisions.md`](docs/decisions.md) |
| la sécurité et le RGPD, menace par menace | [`docs/securite.md`](docs/securite.md) |
| le contrat MQTT (topics, QoS, messages retenus) | [`docs/architecture.md`](docs/architecture.md) |
| les mesures et les tests d'attaque (résultats bruts) | [`docs/mesures/`](docs/mesures) |
| le déroulé de la démo | [`docs/demo.md`](docs/demo.md) |
| la fiche du module, point par point | [`docs/bilan-module.md`](docs/bilan-module.md) |

## Organisation du dépôt

| Dossier | Contenu |
|---|---|
| [`firmware/uno-r4/`](firmware/uno-r4) | Firmware du vrai boîtier (`tracker_box`), et les petits programmes de prise en main |
| [`firmware/simulator/`](firmware/simulator) | Faux boîtier en Node.js, pour tester sans matériel |
| [`mobile/`](mobile) | App iPhone et page de suivi des proches (React Native / Expo, TypeScript) |
| [`backend/secure/`](backend/secure) | Broker sécurisé et enrôlement des boîtiers par CSR, à partir du lab du cours |
| [`backend/history/`](backend/history) | Historique : InfluxDB, API et Grafana |
| [`backend/web/`](backend/web) | Petit serveur HTTPS de la page de suivi, pour la démo sur le Mac |
| [`deploy/`](deploy) | Mise en ligne sur le VPS (Docker Compose, Caddy) |
| [`scripts/`](scripts) | Démarrage de la démo, mesures MQTT contre HTTP, tests d'intrusion |
| [`.github/workflows/`](.github/workflows) | CI : tests de l'app, du back-end, compilation du firmware, puis mise en ligne |

## Lancer

Tout passe par le `Makefile` : `make` affiche la liste des commandes.

```bash
make test                 # toutes les vérifications, comme la CI
make vps-status           # état du serveur en ligne et du boîtier
make upload && make monitor   # firmware sur le boîtier, puis son moniteur série
make install-ios APPLE_TEAM_ID=...   # app sur l'iPhone branché
make start                # secours : tous les services sur le Mac
```

Le détail de chaque commande est dans le [mémo des commandes](docs/memo-commandes.md).

Les secrets (clés, mots de passe, certificats) ne sont **jamais** dans le dépôt : ils sont créés
sur chaque machine (voir `deploy/init-secrets.sh` et les fichiers `*.example.h`).

## Autres documents

- [Publication sur le Play Store](docs/play-store.md) · [Politique de confidentialité](docs/politique-confidentialite.md)
- [Faux boîtier](firmware/simulator/README.md) · [Firmware](firmware/uno-r4/README.md) · [Historique](backend/history/README.md)
