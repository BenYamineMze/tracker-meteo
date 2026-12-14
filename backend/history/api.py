#!/usr/bin/env python3
"""api.py — API HTTPS en lecture seule pour l'onglet Historique de l'app.

Pourquoi une API, et pas l'app directement branchée sur InfluxDB : pour lire InfluxDB
il faut un token. Mis dans l'app, n'importe qui pourrait l'en extraire et lire (ou
effacer !) toute la base. L'API garde le token sur le serveur et ne donne à chacun
que SES données, en lecture seule.

Sécurité, en reprenant ce qui existe déjà pour le broker (aucun nouveau compte) :
  - HTTPS avec le certificat du broker (signé par la CA du lab, que le téléphone
    connaît déjà) : le mot de passe ne circule jamais en clair ;
  - authentification avec le MÊME compte que le broker (mze…) : je vérifie le mot de
    passe dans le fichier passwd de Mosquitto, où il est haché (PBKDF2-SHA512) ;
  - autorisation avec les MÊMES droits : un compte ne voit que les boîtiers qu'il a
    le droit de lire dans acl-app (mze → box-01 ; proche → aucun, donc refusé) ;
  - trop d'échecs de mot de passe depuis une même adresse → blocage temporaire.

Routes :
    GET /v1/health                 état du service (sans authentification)
    GET /v1/sessions?since=<ts>    résumés des sorties depuis <ts> (secondes Unix)
    GET /v1/sessions/<id>          détail d'une sortie : résumé, trace GPS, mesures, alertes

Lancer (depuis backend/history) :
    .venv/bin/python api.py
"""

import base64
import hashlib
import hmac
import json
import logging
import re
import ssl
import time
from collections import defaultdict
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

from influxdb_client import InfluxDBClient

# Je réutilise la configuration du service d'historique (.env, buckets, niveaux).
from historian import BUCKET_MAIN, BUCKET_POSITIONS, INFLUX_ORG, INFLUX_TOKEN, INFLUX_URL, LEVELS, TLS, rfc3339
import os

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("api")

MOSQUITTO = TLS.parent
PASSWD_FILE = MOSQUITTO / "passwd"
ACL_APP_FILE = MOSQUITTO / "acl-app"
API_BIND = os.environ.get("API_BIND", "0.0.0.0")
API_PORT = int(os.environ.get("API_PORT", "8445"))
# Sur le VPS (D35), Caddy s'occupe du HTTPS devant l'API, sur un réseau Docker privé.
# L'API répond alors en HTTP, et l'adresse du vrai client est dans X-Forwarded-For.
# À n'activer QUE derrière ce proxy : sinon, n'importe qui pourrait mentir sur son adresse.
BEHIND_PROXY = os.environ.get("API_BEHIND_PROXY", "") == "1"
TIMEZONE = ZoneInfo("Europe/Paris")

# Les résumés sont gardés 30 jours : inutile de chercher plus loin.
MAX_AGE_S = 31 * 24 * 3600
# Anti force brute : au-delà de 5 échecs en 5 minutes, l'adresse est bloquée.
MAX_FAILURES, FAILURE_WINDOW_S = 5, 300
LEVEL_NAMES = {value: name for name, value in LEVELS.items()}
# Identifiant de sortie accepté (ex. « s-1795704355 ») : rien d'autre ne peut entrer
# dans une requête Flux, donc pas d'injection possible.
SESSION_ID = re.compile(r"^s-[0-9]{1,12}$")
# Au plus ~150 points par courbe : assez pour voir la tendance, léger pour le téléphone.
MAX_POINTS = 150

failures: dict = defaultdict(list)


# ---------------------------------------------------------------------------
# Authentification et droits (mêmes fichiers que le broker)
# ---------------------------------------------------------------------------


def check_password(username: str, password: str) -> bool:
    """Vérifie un mot de passe dans le fichier passwd de Mosquitto.

    Format d'une ligne : nom:$7$<itérations>$<sel en base64>$<empreinte en base64>
    ($7$ = PBKDF2-SHA512). Je recalcule l'empreinte avec le mot de passe proposé et le
    même sel : si elle est identique, le mot de passe est bon. Le mot de passe lui-même
    n'est stocké nulle part.
    """
    if not PASSWD_FILE.exists():
        return False
    for line in PASSWD_FILE.read_text().splitlines():
        name, _, stored = line.partition(":")
        if name != username:
            continue
        parts = stored.split("$")
        if len(parts) != 5 or parts[1] != "7":
            return False
        iterations, salt, expected = int(parts[2]), base64.b64decode(parts[3]), base64.b64decode(parts[4])
        computed = hashlib.pbkdf2_hmac("sha512", password.encode(), salt, iterations, dklen=len(expected))
        # Comparaison en temps constant : la durée ne révèle pas où les empreintes diffèrent.
        return hmac.compare_digest(computed, expected)
    return False


def readable_devices(username: str) -> set:
    """Boîtiers qu'un compte a le droit de lire, d'après acl-app (« topic read devices/<id>/# »)."""
    devices, current = set(), None
    for line in ACL_APP_FILE.read_text().splitlines():
        line = line.strip()
        if line.startswith("user "):
            current = line.split()[1]
        elif current == username:
            match = re.match(r"topic\s+(read|readwrite)\s+devices/([A-Za-z0-9_-]+)/#$", line)
            if match:
                devices.add(match.group(2))
    return devices


def too_many_failures(address: str) -> bool:
    now = time.time()
    failures[address] = [t for t in failures[address] if now - t < FAILURE_WINDOW_S]
    return len(failures[address]) >= MAX_FAILURES


# ---------------------------------------------------------------------------
# Lecture des résumés de sortie dans InfluxDB
# ---------------------------------------------------------------------------


def place_label(start_ts: int) -> str:
    # Pas d'adresse ni de nom de lieu : la position de départ reste privée.
    return "Départ à " + datetime.fromtimestamp(start_ts, TIMEZONE).strftime("%H:%M")


def device_filter(devices: set) -> str:
    # Les identifiants viennent d'acl-app et sont vérifiés par l'expression régulière :
    # ils ne peuvent pas injecter du code dans la requête Flux.
    return " or ".join(f'r.device == "{device}"' for device in sorted(devices))


def to_summary(record) -> dict:
    start_ts = int(record["start_ts"])
    avg = record.values.get("avg_temp_c")
    return {
        "session_id": record["session_id"],
        "activity": record["activity"],
        "place": place_label(start_ts),
        "start_ts": start_ts,
        "end_ts": int(record["end_ts"]),
        "distance_km": float(record["distance_km"]),
        "avg_temp_c": None if avg is None else float(avg),
        "max_level": LEVEL_NAMES.get(int(record["max_level"]), "green"),
        "end_reason": record["end_reason"],
        # Le boîtier de la sortie : sert à chercher ses mesures, non renvoyé à l'app.
        "_device": record["device"],
    }


def summaries(query_api, devices: set, since: int, session_id: str = "") -> list:
    extra = f' |> filter(fn: (r) => r.session_id == "{session_id}")' if session_id else ""
    tables = query_api.query(f"""
        from(bucket: "{BUCKET_MAIN}") |> range(start: {since})
          |> filter(fn: (r) => r._measurement == "session_summaries" and ({device_filter(devices)}))
          |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value"){extra}
          |> group() |> sort(columns: ["_time"], desc: true)""")
    return [to_summary(r) for table in tables for r in table.records]


def sessions_for(query_api, devices: set, since: int) -> list:
    return [{k: v for k, v in s.items() if k != "_device"} for s in summaries(query_api, devices, since)]


def session_detail(query_api, devices: set, session_id: str):
    """Détail d'une sortie, ou None si elle n'existe pas OU n'appartient pas à ce compte.

    Les deux cas donnent la même réponse (404) : on ne révèle pas qu'une sortie existe
    chez quelqu'un d'autre.
    """
    found = summaries(query_api, devices, int(time.time()) - MAX_AGE_S, session_id)
    if not found:
        return None
    summary = found[0]
    device = summary.pop("_device")
    start, end = summary["start_ts"], summary["end_ts"]
    window = f"range(start: {rfc3339(start)}, stop: {rfc3339(end + 1)})"

    # Trace GPS : gardée 7 jours seulement. Au-delà, la liste est vide et l'app l'explique.
    tables = query_api.query(f"""
        from(bucket: "{BUCKET_POSITIONS}") |> {window}
          |> filter(fn: (r) => r._measurement == "positions" and r.device == "{device}")
          |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
          |> filter(fn: (r) => r.session_id == "{session_id}")
          |> sort(columns: ["_time"])""")
    positions = [{
        "session_id": session_id,
        "ts": int(r.get_time().timestamp()),
        "lat": r["lat"],
        "lon": r["lon"],
        "acc_m": r["acc_m"],
        "alt_m": r.values.get("alt_m"),
    } for table in tables for r in table.records]

    # Mesures du boîtier pendant la sortie, moyennées par tranches pour ne pas dépasser
    # MAX_POINTS points (une sortie de 2 h = 1 440 mesures brutes).
    every = max(5, (end - start) // MAX_POINTS)
    tables = query_api.query(f"""
        from(bucket: "{BUCKET_MAIN}") |> {window}
          |> filter(fn: (r) => r._measurement == "telemetry" and r.device == "{device}")
          |> aggregateWindow(every: {every}s, fn: mean, createEmpty: false)
          |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
          |> sort(columns: ["_time"])""")
    telemetry = [{
        "ts": int(r.get_time().timestamp()),
        "temp_c": round(r["temp_c"], 1),
        "hum_pct": round(r["hum_pct"]),
        "press_hpa": round(r["press_hpa"], 1),
    } for table in tables for r in table.records
        if all(r.values.get(k) is not None for k in ("temp_c", "hum_pct", "press_hpa"))]

    tables = query_api.query(f"""
        from(bucket: "{BUCKET_MAIN}") |> {window}
          |> filter(fn: (r) => r._measurement == "alerts" and r.device == "{device}")
          |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
          |> group() |> sort(columns: ["_time"])""")
    alerts = [{
        "ts": int(r.get_time().timestamp()),
        "level": r.values.get("level", "red"),
        "message": r["message"],
    } for table in tables for r in table.records]

    return {
        "session": summary,
        "positions": positions,
        # Trace effacée (plus de 7 jours) : l'app affiche « effacée pour protéger ta vie privée ».
        "positions_expired": not positions and end < time.time() - 7 * 24 * 3600,
        "telemetry": telemetry,
        "alerts": alerts,
    }


# ---------------------------------------------------------------------------
# Serveur HTTPS
# ---------------------------------------------------------------------------


class Handler(BaseHTTPRequestHandler):
    server_version = "TrackerHistory/1.0"
    timeout = 20  # un client muet ne garde pas un fil occupé

    def send_json(self, status: int, body) -> None:
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")  # données personnelles : pas de cache
        # La version web de l'app tourne sur une autre adresse (port 8081) : j'autorise
        # l'appel. Aucun cookie n'est utilisé, l'authentification est dans l'en-tête.
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self) -> None:
        # « Pré-vol » du navigateur avant une requête avec en-tête Authorization.
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def client_ip(self) -> str:
        """Adresse du client. Derrière Caddy, la dernière de X-Forwarded-For (celle qu'il a vue)."""
        forwarded = self.headers.get("X-Forwarded-For", "") if BEHIND_PROXY else ""
        return forwarded.split(",")[-1].strip() or self.client_address[0]

    def authenticate(self):
        """Renvoie le nom du compte, ou None (et la réponse d'erreur est déjà envoyée)."""
        address = self.client_ip()
        if too_many_failures(address):
            self.send_json(429, {"error": "Trop d'essais. Réessaie dans quelques minutes."})
            return None
        header = self.headers.get("Authorization", "")
        try:
            scheme, encoded = header.split(" ", 1)
            username, password = base64.b64decode(encoded).decode().split(":", 1)
            assert scheme == "Basic"
        except Exception:
            self.send_json(401, {"error": "Identifiants manquants."})
            return None
        if not check_password(username, password):
            failures[address].append(time.time())
            log.warning("Mot de passe refusé pour « %s » depuis %s", username, address)
            self.send_json(401, {"error": "Identifiant ou mot de passe refusé."})
            return None
        return username

    def do_GET(self) -> None:
        url = urlparse(self.path)
        if url.path == "/v1/health":
            self.send_json(200, {"ok": True})
            return
        detail_id = url.path.removeprefix("/v1/sessions/") if url.path.startswith("/v1/sessions/") else None
        if url.path != "/v1/sessions" and detail_id is None:
            self.send_json(404, {"error": "Route inconnue."})
            return
        if detail_id is not None and not SESSION_ID.match(detail_id):
            self.send_json(404, {"error": "Sortie introuvable."})
            return

        username = self.authenticate()
        if username is None:
            return
        devices = readable_devices(username)
        if not devices:
            # Exemple : le compte « proche » n'a aucun boîtier, donc pas d'historique.
            self.send_json(403, {"error": "Ce compte n'a accès à aucun boîtier."})
            return

        if detail_id is not None:
            try:
                detail = session_detail(self.server.query_api, devices, detail_id)
            except Exception as error:
                log.error("Lecture InfluxDB impossible : %s", error)
                self.send_json(503, {"error": "Historique indisponible pour le moment."})
                return
            if detail is None:
                self.send_json(404, {"error": "Sortie introuvable."})
                return
            log.info("%s : détail de %s (%d points GPS, %d mesures)", username, detail_id,
                     len(detail["positions"]), len(detail["telemetry"]))
            self.send_json(200, detail)
            return

        now = int(time.time())
        try:
            since = int(parse_qs(url.query).get("since", ["0"])[0])
        except ValueError:
            self.send_json(400, {"error": "Paramètre since invalide."})
            return
        since = max(since, now - MAX_AGE_S)

        try:
            sessions = sessions_for(self.server.query_api, devices, since)
        except Exception as error:
            log.error("Lecture InfluxDB impossible : %s", error)
            self.send_json(503, {"error": "Historique indisponible pour le moment."})
            return
        log.info("%s : %d sortie(s) (%s)", username, len(sessions), ", ".join(sorted(devices)))
        self.send_json(200, {"sessions": sessions})

    def log_message(self, format, *args) -> None:
        # Journal sans l'en-tête Authorization (le mot de passe n'y apparaît jamais).
        log.info("%s %s", self.client_address[0], format % args)


def main() -> None:
    influx = InfluxDBClient(url=INFLUX_URL, token=INFLUX_TOKEN, org=INFLUX_ORG)
    server = ThreadingHTTPServer((API_BIND, API_PORT), Handler)
    server.query_api = influx.query_api()

    # HTTPS avec le certificat du broker : même CA, mêmes noms (IP du Mac, localhost).
    if not BEHIND_PROXY:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(TLS / "certs" / "server.crt", TLS / "certs" / "server.key")
        server.socket = context.wrap_socket(server.socket, server_side=True)

    log.info("API Historique : https://%s:%d/v1/sessions", API_BIND, API_PORT)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log.info("Arrêt…")
    finally:
        influx.close()


if __name__ == "__main__":
    main()
