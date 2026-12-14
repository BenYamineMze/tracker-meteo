# Tracker Météo-Activité

Application mobile connectée à un boîtier intelligent (ESP32), destinée aux sportifs d'extérieur (course, randonnée, pêche).
Le boîtier mesure la météo locale en continu et affiche le niveau de sécurité sur des LEDs (vert, orange, rouge). L'application enregistre les sorties et alerte le sportif si les conditions deviennent dangereuses (orage détecté par une chute de pression, par exemple).

Projet réalisé dans le cadre du module « Applications mobiles et connectées (IoT) » — M2 Développement Full Stack.

## Architecture

```
Boîtier ESP32 (simulé) ──MQTT──▶ Broker Mosquitto ◀──MQTT/WebSocket──▶ App mobile (React Native / Expo)
                                        │
                                        ▼
                               Base de séries temporelles
```

Le détail des flux et des topics MQTT est décrit dans [`docs/architecture.md`](docs/architecture.md).

## Organisation du dépôt

| Dossier | Contenu |
|---|---|
| `firmware/` | Code du boîtier ESP32 et projet de simulation (Wokwi) : lecture des capteurs, publication MQTT, pilotage des LEDs |
| `mobile/` | Application React Native (Expo) : affichage temps réel, suivi des sorties, alertes |
| `backend/` | Infrastructure Docker : broker MQTT Mosquitto, puis base de données et services associés |
| `docs/` | Documentation technique : architecture, journal des décisions, dossier sécurité |

## Démarrage

### Prérequis

- Docker Desktop

### Lancer le broker MQTT

```bash
cd backend
docker compose up -d
```

Le broker écoute sur deux ports :

| Port | Protocole | Utilisé par |
|---|---|---|
| `1883` | MQTT (TCP) | Boîtier ESP32 |
| `9001` | MQTT sur WebSocket | Application mobile |

Afficher les logs du broker :

```bash
docker logs -f m2dfs-mosquitto
```

Arrêter le broker :

```bash
docker compose down
```

> ⚠️ La configuration actuelle est **non sécurisée** (accès anonyme, sans TLS). Elle est réservée au développement sur réseau local et sera durcie par la suite (voir `docs/decisions.md`, D3).

### Lancer le faux boîtier

Le broker doit tourner. Le simulateur publie des mesures toutes les 5 s et se pilote au clavier (voir [`firmware/simulator/README.md`](firmware/simulator/README.md)).

```bash
cd firmware/simulator
npm install      # la première fois seulement
npm start
```

### Lancer l'application mobile

```bash
cd mobile
npx expo start
```

L'app se connecte automatiquement au broker qui tourne sur le même Mac (port 9001). Le téléphone et le Mac doivent être sur le même Wi-Fi. En mode tunnel, ou si le broker est ailleurs, indiquer son adresse dans `mobile/.env.local` :

```
EXPO_PUBLIC_BROKER_URL=ws://192.168.1.20:9001
```

L'adresse utilisée et l'état de la connexion sont visibles dans l'onglet Réglages.

## Serveur en ligne

Le back-end tourne sur https://vps125300.serveur-vps.net (D35) : `make vps-status`, `make vps-deploy`.

## Démarrer la démo sur le Mac (secours)

```bash
make            # liste des commandes
make start      # tous les services du Mac + état de santé
make status     # état de santé seulement
make links      # liens web (Grafana, page admin, suivi…)
make open       # ouvre Grafana et le suivi dans le navigateur
make stop       # arrêt des services
```

Voir le [mémo des commandes](docs/memo-commandes.md) pour le détail.

## Documentation

- [**Explications : comprendre la chaîne et la sécurité**](docs/explications.md)
- [**Diapo de la soutenance**](docs/soutenance.pptx) et [**déroulé de la démo**](docs/demo.md)
- [**Mémo des commandes**](docs/memo-commandes.md)
- [**Dossier sécurité et RGPD**](docs/securite.md)
- [Bilan par rapport à la fiche du module](docs/bilan-module.md)
- [Publication sur le Play Store](docs/play-store.md) · [Politique de confidentialité](docs/politique-confidentialite.md)
- [Architecture et contrat MQTT](docs/architecture.md)
- [Journal des décisions](docs/decisions.md)
- [Plan de développement](docs/plan.md)
- [Faux boîtier](firmware/simulator/README.md)
- [Historique : InfluxDB + Grafana](backend/history/README.md)
