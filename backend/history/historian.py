#!/usr/bin/env python3
"""historian.py — enregistre l'historique du Tracker Météo (MQTT → InfluxDB).

Adapté du `bridge.py` du lab « flux-data-influxdb ». Même idée : un abonné MQTT
de plus, qui recopie ce qu'il reçoit dans InfluxDB. Le flux en direct (boîtier ↔ app)
ne passe PAS par ici : si ce service ou la base tombe, le direct continue.

Ce qui change par rapport au lab :
  - je me connecte au broker SÉCURISÉ en mTLS, avec ma propre identité « historian »
    (certificat signé par la CA du lab) ; l'ACL ne me donne que la LECTURE de devices/# :
    je ne peux ni commander un boîtier ni publier une fausse alerte ;
  - j'écoute TOUS les boîtiers (devices/+/…) et TOUS les topics utiles, pas seulement
    la température d'un seul capteur ;
  - nos horodatages sont en SECONDES Unix : je le dis à InfluxDB (WritePrecision.S),
    sinon il les lirait comme des nanosecondes et tout serait daté de 1970 ;
  - les positions GPS vont dans un bucket à part, conservé 7 jours seulement (RGPD) ;
  - les secrets (token InfluxDB) viennent du fichier .env, jamais du code.

Lancer (depuis backend/history) :
    python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
    .venv/bin/python historian.py            # enregistrer en continu
    .venv/bin/python historian.py rebuild    # recalculer les résumés de sortie
"""

import json
import logging
import math
import os
import signal
import ssl
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import paho.mqtt.client as mqtt
from influxdb_client import InfluxDBClient, Point, WritePrecision
from influxdb_client.client.write_api import SYNCHRONOUS

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("historian")

HERE = Path(__file__).resolve().parent
TLS = HERE.parent / "secure" / "mosquitto" / "tls"


def load_env(path: Path) -> None:
    """Lit le fichier .env (clé=valeur) sans dépendance supplémentaire."""
    if not path.exists():
        # Sans .env, les variables peuvent venir de l'environnement (ex. intégration continue).
        if "INFLUX_TOKEN" in os.environ:
            return
        sys.exit(f"Fichier {path} introuvable : copier .env.example en .env et le remplir.")
    for line in path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())


load_env(HERE / ".env")

INFLUX_URL = os.environ.get("INFLUX_URL", "http://localhost:8086")
INFLUX_TOKEN = os.environ["INFLUX_TOKEN"]
INFLUX_ORG = os.environ["INFLUX_ORG"]
BUCKET_MAIN = os.environ["INFLUX_BUCKET_MAIN"]
BUCKET_POSITIONS = os.environ["INFLUX_BUCKET_POSITIONS"]
MQTT_HOST = os.environ.get("MQTT_HOST", "localhost")
MQTT_PORT = int(os.environ.get("MQTT_PORT", "8884"))

# Topics enregistrés. Je n'enregistre PAS share/… (les messages destinés aux proches) :
# les garder n'apporterait rien, sinon un risque pour la vie privée.
TOPICS = [
    "devices/+/telemetry",
    "devices/+/status",
    "devices/+/state",
    "devices/+/alert",
    "devices/+/session",
    "devices/+/position",
    "devices/+/cmd",
]

# Niveau de LED en nombre : Grafana sait tracer un nombre (0 vert, 1 orange, 2 rouge).
LEVELS = {"green": 0, "orange": 1, "red": 2}


def now_s() -> int:
    return int(time.time())


# ---------------------------------------------------------------------------
# Conversion message MQTT → point InfluxDB
#
# Rappel du vocabulaire InfluxDB :
#   - measurement = la « table » (telemetry, alerts…) ;
#   - tag         = colonne INDEXÉE, pour filtrer (device, niveau…). Peu de valeurs
#                   différentes, sinon l'index explose ;
#   - field       = la valeur mesurée (température, latitude…) ;
#   - time        = l'horodatage, la clé de chaque ligne.
# Chaque fonction renvoie (bucket, point), ou None si le message est inutilisable.
# ---------------------------------------------------------------------------


def telemetry(device: str, msg: dict):
    point = (
        Point("telemetry")
        .tag("device", device)
        .field("temp_c", float(msg["temp_c"]))
        .field("hum_pct", float(msg["hum_pct"]))
        .field("press_hpa", float(msg["press_hpa"]))
        .time(int(msg["ts"]), WritePrecision.S)
    )
    return BUCKET_MAIN, point


def status(device: str, msg: dict):
    # Le Last Will ({"online": false}) n'a pas d'horodatage : il a été confié au broker
    # à la connexion du boîtier. Je le date de sa réception.
    point = (
        Point("status")
        .tag("device", device)
        .field("online", bool(msg["online"]))
        .time(int(msg.get("ts") or now_s()), WritePrecision.S)
    )
    if "fw" in msg:
        point = point.field("fw", str(msg["fw"]))
    return BUCKET_MAIN, point


def state(device: str, msg: dict):
    point = (
        Point("led_state")
        .tag("device", device)
        .tag("source", msg["source"])  # local (calcul du boîtier) ou remote (commande de l'app)
        .field("level", LEVELS[msg["level"]])
        .field("reasons", ",".join(msg.get("reasons", [])))
        .time(int(msg["ts"]), WritePrecision.S)
    )
    return BUCKET_MAIN, point


def alert(device: str, msg: dict):
    data = msg.get("data", {})
    point = (
        Point("alerts")
        .tag("device", device)
        .tag("type", msg["type"])
        .tag("level", msg["level"])
        .field("id", str(msg["id"]))
        .field("message", str(msg["message"]))
        .field("press_drop_hpa", float(data.get("press_drop_hpa", 0)))
        .field("window_min", int(data.get("window_min", 0)))
        .time(int(msg["ts"]), WritePrecision.S)
    )
    return BUCKET_MAIN, point


def session(device: str, msg: dict):
    # session_id est un FIELD, pas un tag : il change à chaque sortie, et un tag
    # aux valeurs toujours nouvelles ferait grossir l'index sans fin.
    point = (
        Point("sessions")
        .tag("device", device)
        .tag("event", msg["event"])  # start / end
        .field("session_id", str(msg["session_id"]))
        .field("lat", float(msg["lat"]))
        .field("lon", float(msg["lon"]))
        .time(int(msg["ts"]), WritePrecision.S)
    )
    if msg["event"] == "start":
        point = point.tag("activity", msg["activity"])
        if msg.get("expected_return_ts") is not None:
            point = point.field("expected_return_ts", int(msg["expected_return_ts"]))
    else:
        point = point.field("reason", str(msg["reason"]))  # user / alert
    return BUCKET_MAIN, point


def position(device: str, msg: dict):
    point = (
        Point("positions")
        .tag("device", device)
        .field("session_id", str(msg["session_id"]))
        .field("lat", float(msg["lat"]))
        .field("lon", float(msg["lon"]))
        .field("acc_m", float(msg["acc_m"]))
        .time(int(msg["ts"]), WritePrecision.S)
    )
    if msg.get("alt_m") is not None:
        point = point.field("alt_m", float(msg["alt_m"]))
    # Bucket à part : les positions ne sont gardées que 7 jours.
    return BUCKET_POSITIONS, point


def command(device: str, msg: dict):
    # Journal des commandes envoyées au boîtier (qui a forcé quelle couleur, et quand).
    # Une commande n'a pas d'horodatage dans le contrat : je la date de sa réception.
    point = (
        Point("commands")
        .tag("device", device)
        .tag("level", msg["level"])
        .field("id", str(msg["id"]))
        .field("reason", str(msg["reason"]))
        .field("duration_s", float(msg["duration_s"]))
        .time(now_s(), WritePrecision.S)
    )
    return BUCKET_MAIN, point


# ---------------------------------------------------------------------------
# Résumé d'une sortie, calculé à sa fin
#
# Pourquoi : les positions GPS ne sont gardées que 7 jours (RGPD). Si je calculais
# la distance à la demande, les sorties plus anciennes perdraient la leur. Je calcule
# donc le résumé UNE fois, à la fin de la sortie, et je le garde 30 jours :
# on garde le chiffre (distance, durée…), pas la trace.
# C'est ce résumé que l'onglet Historique de l'app affiche (via api.py).
# ---------------------------------------------------------------------------


def rfc3339(ts: int) -> str:
    """Horodatage Unix → date lisible par Flux (ex. 2026-11-26T14:31:15Z)."""
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def distance_km(points: list) -> float:
    """Somme des distances entre points successifs (formule de haversine, Terre sphérique)."""
    total = 0.0
    for (lat1, lon1), (lat2, lon2) in zip(points, points[1:]):
        p1, p2 = math.radians(lat1), math.radians(lat2)
        dp, dl = p2 - p1, math.radians(lon2 - lon1)
        a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
        total += 2 * 6371.0 * math.asin(math.sqrt(a))
    return total


def summarize(query_api, device: str, session_id: str, end_ts: int, end_reason: str):
    """Construit le point « session_summaries » d'une sortie terminée, ou None."""
    # 1. Le début de la sortie (heure, activité). session_id est un field : je dois
    #    « pivoter » les lignes (un champ par colonne) avant de pouvoir filtrer dessus.
    tables = query_api.query(f"""
        from(bucket: "{BUCKET_MAIN}") |> range(start: -31d)
          |> filter(fn: (r) => r._measurement == "sessions" and r.device == "{device}" and r.event == "start")
          |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
          |> filter(fn: (r) => r.session_id == "{session_id}")""")
    starts = [record for table in tables for record in table.records]
    if not starts:
        log.warning("Résumé impossible : début de la sortie %s introuvable", session_id)
        return None
    start = starts[0]
    start_ts = int(start.get_time().timestamp())
    window = f'range(start: {rfc3339(start_ts)}, stop: {rfc3339(end_ts + 1)})'

    # 2. La distance, à partir des positions de CETTE sortie, dans l'ordre.
    tables = query_api.query(f"""
        from(bucket: "{BUCKET_POSITIONS}") |> {window}
          |> filter(fn: (r) => r._measurement == "positions" and r.device == "{device}")
          |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
          |> filter(fn: (r) => r.session_id == "{session_id}")
          |> sort(columns: ["_time"])""")
    points = [(r["lat"], r["lon"]) for table in tables for r in table.records]

    # 3. La température moyenne pendant la sortie.
    tables = query_api.query(f"""
        from(bucket: "{BUCKET_MAIN}") |> {window}
          |> filter(fn: (r) => r._measurement == "telemetry" and r._field == "temp_c" and r.device == "{device}")
          |> mean()""")
    temps = [r.get_value() for table in tables for r in table.records]

    # 4. Le niveau le plus grave : couleurs des LEDs pendant la sortie, celle en cours
    #    au départ (le boîtier ne publie qu'aux changements), et les alertes.
    levels = []
    for flux in (
        f'from(bucket: "{BUCKET_MAIN}") |> {window} |> filter(fn: (r) => r._measurement == "led_state" and r._field == "level" and r.device == "{device}") |> max()',
        f'from(bucket: "{BUCKET_MAIN}") |> range(start: -31d, stop: {rfc3339(start_ts)}) |> filter(fn: (r) => r._measurement == "led_state" and r._field == "level" and r.device == "{device}") |> group() |> sort(columns: ["_time"]) |> last()',
    ):
        levels += [int(r.get_value()) for table in query_api.query(flux) for r in table.records]
    tables = query_api.query(f"""
        from(bucket: "{BUCKET_MAIN}") |> {window}
          |> filter(fn: (r) => r._measurement == "alerts" and r._field == "id" and r.device == "{device}")""")
    levels += [LEVELS.get(r.values.get("level"), 0) for table in tables for r in table.records]

    point = (
        Point("session_summaries")
        .tag("device", device)
        .tag("activity", start.values.get("activity", "run"))
        .tag("end_reason", end_reason)
        .field("session_id", session_id)
        .field("start_ts", start_ts)
        .field("end_ts", end_ts)
        .field("distance_km", round(distance_km(points), 2))
        .field("max_level", max(levels, default=0))
        .time(end_ts, WritePrecision.S)
    )
    if temps:
        point = point.field("avg_temp_c", round(float(temps[0]), 1))
    log.info("Résumé %s : %d points GPS, %.2f km", session_id, len(points), distance_km(points))
    return point


HANDLERS = {
    "telemetry": telemetry,
    "status": status,
    "state": state,
    "alert": alert,
    "session": session,
    "position": position,
    "cmd": command,
}


# ---------------------------------------------------------------------------
# MQTT
# ---------------------------------------------------------------------------


def on_connect(client, userdata, flags, reason_code, properties=None):
    if reason_code != 0:
        log.error("Connexion au broker refusée : %s", reason_code)
        return
    # QoS 1 : je veux recevoir au moins une fois les messages importants (alertes, sorties).
    client.subscribe([(topic, 1) for topic in TOPICS])
    log.info("Connecté au broker en tant que « historian », abonné à %d topics", len(TOPICS))


def on_disconnect(client, userdata, flags, reason_code, properties=None):
    if reason_code != 0:
        log.warning("Déconnecté du broker (%s) : reconnexion automatique…", reason_code)


def on_message(client, userdata, msg):
    # Topic : devices/<id>/<type>  (config/thresholds n'est pas enregistré)
    parts = msg.topic.split("/")
    if len(parts) != 3:
        return
    _, device, kind = parts
    handler = HANDLERS.get(kind)
    if handler is None:
        return

    # Un message vide sur un topic retained veut dire « effacé » : rien à enregistrer.
    if not msg.payload:
        return
    try:
        data = json.loads(msg.payload.decode())
        bucket, point = handler(device, data)
    except (ValueError, KeyError, TypeError) as error:
        # Message hors contrat : je l'ignore plutôt que d'écrire une donnée fausse.
        log.warning("Message ignoré sur %s : %s", msg.topic, error)
        return

    try:
        userdata["write"].write(bucket=bucket, org=INFLUX_ORG, record=point)
    except Exception as error:  # base arrêtée, réseau… le direct n'est pas touché
        log.error("Écriture InfluxDB impossible (%s) : point perdu", error)
        return
    log.info("%-9s %s → %s", kind, device, bucket)

    # Fin de sortie : je calcule et j'enregistre son résumé (onglet Historique).
    if kind == "session" and data.get("event") == "end":
        try:
            summary = summarize(userdata["query"], device, data["session_id"], int(data["ts"]), data["reason"])
            if summary is not None:
                userdata["write"].write(bucket=BUCKET_MAIN, org=INFLUX_ORG, record=summary)
        except Exception as error:
            log.error("Résumé de la sortie %s impossible : %s", data.get("session_id"), error)


def rebuild(influx, write_api, query_api) -> None:
    """Recalcule le résumé de toutes les sorties terminées (31 derniers jours).

    Utile si historian.py était arrêté au moment d'une fin de sortie, ou après une
    correction du calcul. Réécrire un résumé le remplace (même heure, mêmes tags).
    """
    tables = query_api.query(f"""
        from(bucket: "{BUCKET_MAIN}") |> range(start: -31d)
          |> filter(fn: (r) => r._measurement == "sessions" and r.event == "end")
          |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")""")
    ends = [r for table in tables for r in table.records]
    for end in ends:
        summary = summarize(query_api, end.values["device"], end["session_id"],
                            int(end.get_time().timestamp()), end["reason"])
        if summary is not None:
            write_api.write(bucket=BUCKET_MAIN, org=INFLUX_ORG, record=summary)
    log.info("%d sortie(s) résumée(s)", len(ends))
    influx.close()


def main() -> None:
    for name in ("ca.crt",):
        if not (TLS / "certs" / name).exists():
            sys.exit(f"CA introuvable : {TLS / 'certs' / name}")
    if not (TLS / "private" / "historian.crt").exists():
        sys.exit("Identité introuvable : lancer backend/secure/mosquitto/tls/gen-historian.sh")

    influx = InfluxDBClient(url=INFLUX_URL, token=INFLUX_TOKEN, org=INFLUX_ORG)
    if not influx.ping():
        sys.exit(f"InfluxDB injoignable sur {INFLUX_URL} : lancer « docker compose up -d »")
    write_api = influx.write_api(write_options=SYNCHRONOUS)
    log.info("InfluxDB : %s (buckets %s et %s)", INFLUX_URL, BUCKET_MAIN, BUCKET_POSITIONS)

    query_api = influx.query_api()
    if len(sys.argv) > 1 and sys.argv[1] == "rebuild":
        rebuild(influx, write_api, query_api)
        return

    client = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id="historian",
        userdata={"write": write_api, "query": query_api},
    )
    # mTLS : je vérifie le broker avec la CA du lab, et je présente MON certificat.
    client.tls_set(
        ca_certs=str(TLS / "certs" / "ca.crt"),
        certfile=str(TLS / "private" / "historian.crt"),
        keyfile=str(TLS / "private" / "historian.key"),
        tls_version=ssl.PROTOCOL_TLS_CLIENT,
    )
    # Pas de tls_insecure_set : le certificat du broker est aussi émis pour « localhost »
    # et 127.0.0.1, donc je vérifie à la fois la CA ET le nom, même en local.
    client.on_connect = on_connect
    client.on_disconnect = on_disconnect
    client.on_message = on_message
    client.reconnect_delay_set(min_delay=1, max_delay=30)
    client.connect(MQTT_HOST, MQTT_PORT, keepalive=60)
    client.loop_start()

    def shutdown(signum, frame):
        log.info("Arrêt…")
        client.loop_stop()
        client.disconnect()
        influx.close()
        sys.exit(0)

    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)
    signal.pause()


if __name__ == "__main__":
    main()
