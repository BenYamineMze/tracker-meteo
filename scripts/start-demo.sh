#!/bin/sh
# Démarre tout ce qui tourne sur le Mac pour une démo, puis affiche un état de santé.
#
#   ./scripts/start-demo.sh            # démarre ce qui manque, ne relance rien qui tourne déjà
#   ./scripts/start-demo.sh --export   # refait aussi la version web (après un changement de l'app)
#   ./scripts/start-demo.sh --status   # n'affiche que l'état de santé (ne démarre rien)
#
# Aucun secret n'est affiché : le jeton admin et les mots de passe restent dans leurs fichiers.
# Journaux des services : .run/logs/ (non versionné). Arrêt : ./scripts/stop-demo.sh
set -u
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
LOGS="$ROOT/.run/logs"
mkdir -p "$LOGS"
EXPECTED_IP="172.20.10.2"
EXPORT=0
[ "${1:-}" = "--export" ] && EXPORT=1
STATUS=0
[ "${1:-}" = "--status" ] && STATUS=1

ok() { printf '  \033[32m✔\033[0m %s\n' "$1"; }
ko() { printf '  \033[31m✘\033[0m %s\n' "$1"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }
title() { printf '\n\033[1m%s\033[0m\n' "$1"; }

if [ $STATUS -eq 0 ]; then  # --status : on saute directement à l'état de santé
# ---------------------------------------------------------------------------
title "1. Réseau et Docker"
# ---------------------------------------------------------------------------
IP="$(ipconfig getifaddr en0 2>/dev/null || true)"
if [ "$IP" = "$EXPECTED_IP" ]; then
  ok "Mac sur le partage de connexion ($IP)"
else
  warn "Adresse du Mac : ${IP:-aucune} (attendu $EXPECTED_IP). Le boîtier et l'app installée visent $EXPECTED_IP."
fi

if ! docker info >/dev/null 2>&1; then
  warn "Docker arrêté : lancement de Docker Desktop…"
  open -a Docker
  i=0
  until docker info >/dev/null 2>&1; do
    i=$((i + 1)); [ $i -gt 60 ] && { ko "Docker ne démarre pas (2 min). Lancer Docker Desktop à la main."; exit 1; }
    sleep 2
  done
fi
ok "Docker démarré"

# ---------------------------------------------------------------------------
title "2. Conteneurs"
# ---------------------------------------------------------------------------
# « up -d » démarre ce qui est arrêté et laisse tranquille ce qui tourne déjà.
(cd "$ROOT/backend/secure/mosquitto" && docker compose up -d >/dev/null 2>&1) \
  && ok "Broker sécurisé" || ko "Broker sécurisé (voir : docker logs m2dfs-secured-v3)"
(cd "$ROOT/backend/history" && docker compose up -d >/dev/null 2>&1) \
  && ok "InfluxDB et Grafana" || ko "InfluxDB et Grafana (voir : cd backend/history && docker compose logs)"

# ---------------------------------------------------------------------------
title "3. Services"
# ---------------------------------------------------------------------------
# Démarre un service s'il ne tourne pas déjà. $1 : nom ; $2 : motif pour le reconnaître ; $3 : commande.
# Attention : une fois lancé, le Python d'un environnement virtuel apparaît sous le nom du
# Python de Homebrew, pas « .venv/bin/python » : le motif porte donc sur « -u <script> ».
start() {
  if pgrep -f "$2" >/dev/null 2>&1; then
    ok "$1 (déjà lancé)"
  else
    nohup sh -c "$3" >"$LOGS/$(echo "$1" | tr ' ' '-').log" 2>&1 &
    sleep 1
    pgrep -f "$2" >/dev/null 2>&1 && ok "$1 (démarré)" || ko "$1 : voir $LOGS"
  fi
}

# Le service d'enrôlement affiche son jeton admin au démarrage : je le retire du journal.
start "Enrôlement" "enroll.py serve" \
  "cd '$ROOT/backend/secure/enrollment_service' && M2DFS_MQTT_HOST=$EXPECTED_IP ../.venv/bin/python -u enroll.py serve 2>&1 | grep --line-buffered -v -i -e jeton -e token"
start "Historique" "python.* -u historian\.py" "cd '$ROOT/backend/history' && exec .venv/bin/python -u historian.py"
start "API Historique" "python.* -u api\.py" "cd '$ROOT/backend/history' && exec .venv/bin/python -u api.py"

if [ $EXPORT -eq 1 ] || [ ! -f "$ROOT/mobile/dist-web/index.html" ]; then
  printf '  … export de la version web (1 à 2 min)\n'
  (cd "$ROOT/mobile" && CI=1 npx expo export --platform web --output-dir dist-web >"$LOGS/export-web.log" 2>&1) \
    && ok "Version web exportée" || ko "Export web : voir $LOGS/export-web.log"
fi
start "Page de suivi" "serve_web.py" "cd '$ROOT' && exec python3 -u backend/web/serve_web.py"

fi
# ---------------------------------------------------------------------------
title "4. État de santé"
# ---------------------------------------------------------------------------
sleep 2
CA="$ROOT/backend/secure/mosquitto/tls/certs/ca.crt"

# Un port TLS répond-il, avec un certificat signé par notre CA ?
tls() { echo | openssl s_client -connect "$EXPECTED_IP:$2" -CAfile "$CA" -brief 2>&1 | grep -q "Verification: OK" && ok "$1 ($2)" || ko "$1 ($2) ne répond pas"; }
tls "Broker, boîtiers (mTLS)" 8884
tls "Broker, apps (WSS)" 9443
tls "Enrôlement" 8443
curl -s --max-time 3 --cacert "$CA" "https://$EXPECTED_IP:8445/v1/health" | grep -q '"ok"' && ok "API Historique (8445)" || ko "API Historique (8445)"
curl -s -o /dev/null -w '%{http_code}' --max-time 3 --cacert "$CA" "https://$EXPECTED_IP:8447/" | grep -q 200 && ok "Page de suivi (8447)" || ko "Page de suivi (8447)"
curl -s --max-time 3 http://localhost:8086/health | grep -q pass && ok "InfluxDB (8086, Mac seulement)" || ko "InfluxDB (8086)"
curl -s --max-time 3 http://localhost:3001/api/health | grep -q ok && ok "Grafana (3001, Mac seulement)" || ko "Grafana (3001)"

# Le boîtier : connecté ? certificat bientôt expiré ?
"$ROOT/backend/secure/.venv/bin/python" -I - "$ROOT/backend/secure/mosquitto/tls" <<'EOF'
import json, sys, time, paho.mqtt.client as mqtt
tls = sys.argv[1]
seen = {}
c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="sante-demo")
c.tls_set(ca_certs=f"{tls}/certs/ca.crt", certfile=f"{tls}/private/app.crt", keyfile=f"{tls}/private/app.key")
c.on_message = lambda cl, u, m: seen.__setitem__(m.topic.split("/")[-1], json.loads(m.payload or b"null"))
c.on_connect = lambda cl, u, f, rc, p=None: cl.subscribe([("devices/box-01/status", 1), ("devices/box-01/telemetry", 0)])
try:
    c.connect("localhost", 8884); c.loop_start(); time.sleep(6); c.loop_stop()
except Exception as e:
    print(f"  \033[31m✘\033[0m Boîtier : broker injoignable ({e})"); sys.exit(0)
status, tel = seen.get("status"), seen.get("telemetry")
if status and status.get("online") and tel:
    print(f"  \033[32m✔\033[0m Boîtier box-01 connecté ({tel['temp_c']} °C, {tel['hum_pct']} %)")
elif status and status.get("online"):
    print("  \033[33m!\033[0m Boîtier annoncé en ligne, mais aucune mesure depuis 6 s")
else:
    print("  \033[31m✘\033[0m Boîtier box-01 hors ligne (Wi-Fi ? certificat expiré ? voir le moniteur série)")
EOF

# Expiration du certificat du boîtier (lue dans l'état du service d'enrôlement, sans le jeton).
EXP="$(cd "$ROOT/backend/secure/enrollment_service" && ../.venv/bin/python enroll.py list 2>/dev/null | awk '$1 == "approved" && $2 == "box-01" {sub("expire=", "", $4); print $4}')"
if [ -n "$EXP" ]; then
  LEFT="$("$ROOT/backend/secure/.venv/bin/python" -c "import datetime as d,sys; e=d.datetime.fromisoformat(sys.argv[1]); print(int((e-d.datetime.now(d.timezone.utc)).total_seconds()//60))" "$EXP")"
  if [ "$LEFT" -le 0 ]; then
    ko "Certificat du boîtier EXPIRÉ : enroll.py revoke box-01, RESET du boîtier, puis réapprouver"
  elif [ "$LEFT" -lt 120 ]; then
    warn "Certificat du boîtier : expire dans $LEFT min (réapprouver avant la démo)"
  else
    ok "Certificat du boîtier : encore $((LEFT / 60)) h $((LEFT % 60)) min"
  fi
else
  ko "Boîtier box-01 non approuvé (page admin : http://$EXPECTED_IP:8444/admin)"
fi

title "Adresses"
printf '  Grafana         http://localhost:3001\n'
printf '  Page admin      http://%s:8444/admin   (jeton : cat backend/secure/enrollment_service/admin.token)\n' "$EXPECTED_IP"
printf '  Lien de suivi   https://%s:8447/suivre/<code>\n' "$EXPECTED_IP"
printf '  Journaux        %s\n\n' "$LOGS"
