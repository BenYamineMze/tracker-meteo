# Historique : InfluxDB + Grafana

Adapté du lab du cours « flux-data-influxdb » (dossier à la racine du dépôt, gardé comme référence).

```
Boîtier ──mTLS──▶ Broker sécurisé ──WSS──▶ App (direct, inchangé)
                       │
                       └──mTLS──▶ historian.py ──▶ InfluxDB ──▶ Grafana (tableaux de bord)
                          (lecture seule)            │
                                                     └──▶ api.py ──HTTPS──▶ App, onglet Historique
```

La base est **à côté** du flux en direct : si elle ou `historian.py` s'arrête, le boîtier et l'app
continuent de fonctionner. On perd seulement l'enregistrement pendant ce temps.

## Lancer

Prérequis : le broker sécurisé tourne (`backend/secure`), et l'identité `historian` existe
(`backend/secure/mosquitto/tls/gen-historian.sh`, une seule fois).

```bash
cd backend/history
cp .env.example .env              # la première fois : remplacer chaque valeur
docker compose up -d              # InfluxDB (8086) + Grafana (3001)
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # la première fois
.venv/bin/python historian.py     # Ctrl+C pour arrêter
.venv/bin/python api.py           # API de l'onglet Historique (autre terminal)
```

- Grafana : http://localhost:3001, tableau de bord « Tracker Météo » (compte dans `.env`).
- InfluxDB : http://localhost:8086 (compte dans `.env`).

Les deux ne sont accessibles **que depuis le Mac** (`127.0.0.1`), pas depuis le Wi-Fi.

## Ce qui est enregistré

| Topic MQTT | Measurement | Tags (index, pour filtrer) | Fields (valeurs) | Bucket |
|---|---|---|---|---|
| `telemetry` | `telemetry` | device | temp_c, hum_pct, press_hpa | `meteo` (30 j) |
| `status` | `status` | device | online, fw | `meteo` |
| `state` | `led_state` | device, source | level (0 vert, 1 orange, 2 rouge), reasons | `meteo` |
| `alert` | `alerts` | device, type, level | id, message, press_drop_hpa, window_min | `meteo` |
| `session` | `sessions` | device, event, activity | session_id, lat, lon, reason, expected_return_ts | `meteo` |
| `cmd` | `commands` | device, level | id, reason, duration_s | `meteo` |
| `position` | `positions` | device | session_id, lat, lon, acc_m, alt_m | **`positions` (7 j)** |

**Non enregistré :** `share/…` (messages destinés aux proches) et `config/thresholds`.

`session_id` est un **field** et non un tag : il change à chaque sortie, et un tag aux valeurs
toujours nouvelles ferait grossir l'index sans fin.

## Résumés de sortie et API Historique (D28)

À la fin de chaque sortie, `historian.py` enregistre son **résumé** (`session_summaries`, 30 jours) :
durée, distance (calculée sur les positions de la sortie), température moyenne, niveau le plus grave,
fin normale ou sur alerte. Les positions disparaissent au bout de 7 jours, le résumé reste.

```bash
.venv/bin/python historian.py rebuild     # recalcule tous les résumés (31 derniers jours)
```

`api.py` sert ces résumés à l'app :

| Route | Authentification | Réponse |
|---|---|---|
| `GET /v1/health` | aucune | `{"ok": true}` |
| `GET /v1/sessions?since=<ts>` | compte du broker (Basic, en HTTPS) | `{"sessions": [...]}`, format `SessionSummary` de l'app |
| `GET /v1/sessions/<id>` | compte du broker | détail : résumé, trace GPS (si moins de 7 jours), mesures moyennées, alertes (D29) |

- HTTPS sur `8445`, avec le certificat du broker (même CA, déjà approuvée sur le téléphone).
- Même compte que le broker (fichier `passwd` de Mosquitto, haché) et mêmes droits (`acl-app`) :
  `mze` voit `box-01`, `proche` n'a pas d'historique (403).
- 5 mots de passe faux en 5 minutes depuis une même adresse → 429.

```bash
curl --cacert ../secure/mosquitto/tls/certs/ca.crt https://localhost:8445/v1/health
```

## Sécurité

- `historian.py` se connecte en **mTLS** avec sa propre identité (`CN=historian`) ; il vérifie le
  broker (CA du lab **et** nom du certificat).
- ACL : `topic read devices/#` **seulement**. Vérifié : ses publications sur `cmd` et `alert` sont
  refusées par le broker.
- Secrets (token InfluxDB, mots de passe) dans `.env`, **jamais versionné** ; aucun secret dans le
  code ni dans la configuration de Grafana (elle lit le token dans l'environnement du conteneur).
- Durées de conservation : 30 jours pour les mesures, **7 jours pour les positions GPS** (donnée
  personnelle : minimisation, RGPD).

## Requêtes utiles (Flux)

```
// Dernière température
from(bucket: "meteo") |> range(start: -1h)
  |> filter(fn: (r) => r._measurement == "telemetry" and r._field == "temp_c") |> last()

// Moyenne de l'humidité par tranches de 5 min
from(bucket: "meteo") |> range(start: -1h)
  |> filter(fn: (r) => r._measurement == "telemetry" and r._field == "hum_pct")
  |> aggregateWindow(every: 5m, fn: mean)

// Tendance de pression en hPa par heure (orage sous -2)
from(bucket: "meteo") |> range(start: -1h)
  |> filter(fn: (r) => r._measurement == "telemetry" and r._field == "press_hpa")
  |> aggregateWindow(every: 1m, fn: mean, createEmpty: false)
  |> derivative(unit: 1h, nonNegative: false)
```

À lancer dans l'explorateur de Grafana, ou en ligne de commande :

```bash
set -a; . ./.env; set +a
docker exec tracker-influxdb influx query --org "$INFLUX_ORG" --token "$INFLUX_TOKEN" '<requête>'
```

## Différences avec le lab du cours

| Lab | Ici |
|---|---|
| broker anonyme sur 1883 | broker sécurisé, mTLS, identité `historian` en lecture seule |
| un seul capteur, un seul topic | tous les boîtiers (`devices/+/…`), 7 topics |
| `ts` écrit tel quel | `WritePrecision.S` : nos horodatages sont en secondes (sinon datés de 1970) |
| un bucket, 72 h | deux buckets : 30 j et 7 j (positions) |
| token et mots de passe dans le code | `.env` non versionné |
| ports ouverts sur le réseau | `127.0.0.1` seulement |
| exemples de requêtes en InfluxQL (v1) | Flux (InfluxDB 2.7) |
