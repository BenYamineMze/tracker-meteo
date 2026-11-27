#!/bin/sh
# Liens web utiles du projet, avec leur état (✔ répond, ✘ ne répond pas).
#
#   ./scripts/links.sh          # affiche les liens
#   ./scripts/links.sh --open   # ouvre aussi Grafana et les pages de suivi dans le navigateur
#
# Les comptes et jetons ne sont JAMAIS affichés : seulement l'endroit où les lire.
set -u
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
IP="172.20.10.2"
CA="$ROOT/backend/secure/mosquitto/tls/certs/ca.crt"
OPEN=0
[ "${1:-}" = "--open" ] && OPEN=1

# Libellé complété par des espaces jusqu'à 25 caractères. printf compte des OCTETS : un « é »
# en vaut deux, ce qui décalerait les colonnes ; je compte donc les caractères avec wc -m.
pad() { n=$(printf '%s' "$1" | LC_ALL=en_US.UTF-8 wc -m | tr -d ' '); printf '%s%*s' "$1" $((25 - n)) ''; }

# Affiche un lien précédé de son état. $1 : libellé ; $2 : adresse affichée ; $3 : adresse testée ; $4 : options curl.
link() {
  if curl -s -o /dev/null --max-time 3 ${4:-} "$3"; then mark='\033[32m✔\033[0m'; else mark='\033[31m✘\033[0m'; fi
  printf "  $mark %s %s\n" "$(pad "$1")" "$2"
}
info() { printf '    %s %s\n' "$(pad "$1")" "$2"; }
note() { printf '    %s %s\n' "$(pad '')" "$1"; }

printf '\n\033[1mLiens web\033[0m\n'

printf '\n  \033[1mSuivi des données\033[0m\n'
link "Grafana (tableau)" "http://localhost:3001/d/tracker-meteo" "http://localhost:3001/api/health"
note "compte : grep GRAFANA backend/history/.env"
link "InfluxDB" "http://localhost:8086" "http://localhost:8086/health"
note "compte : grep INFLUX_ADMIN backend/history/.env"

printf '\n  \033[1mSécurité\033[0m\n'
link "Page admin (enrôlement)" "http://$IP:8444/admin" "http://$IP:8444/admin"
note "jeton : cat backend/secure/enrollment_service/admin.token"
link "API Historique" "https://$IP:8445/v1/health" "https://$IP:8445/v1/health" "--cacert $CA"

printf '\n  \033[1mProches\033[0m\n'
# Les codes de suivi actifs : je lis les statuts « retained » sur le broker (identité « app » du lab).
CODES="$("$ROOT/backend/secure/.venv/bin/python" -I - "$ROOT/backend/secure/mosquitto/tls" 2>/dev/null <<'EOF'
import json, sys, time, paho.mqtt.client as mqtt
tls, found = sys.argv[1], {}
def on_msg(cl, u, m):
    try:
        s = json.loads(m.payload)
        found[m.topic.split("/")[1]] = (s.get("name", "?"), "sortie en cours" if s.get("active") else "pas de sortie")
    except Exception:
        pass
c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="liens-demo")
c.tls_set(ca_certs=f"{tls}/certs/ca.crt", certfile=f"{tls}/private/app.crt", keyfile=f"{tls}/private/app.key")
c.on_message = on_msg
c.on_connect = lambda cl, u, f, rc, p=None: cl.subscribe("share/+/status")
try:
    c.connect("localhost", 8884); c.loop_start(); time.sleep(2); c.loop_stop()
except Exception:
    pass
for code, (name, state) in found.items():
    print(f"{code}|{name}|{state}")
EOF
)"
if [ -n "$CODES" ]; then
  echo "$CODES" | while IFS='|' read -r code name state; do
    link "Suivi de $name" "https://$IP:8447/suivre/$code" "https://$IP:8447/" "--cacert $CA"
    note "$state · compte du proche : proche"
  done
else
  link "Page de suivi" "https://$IP:8447/suivre/<code>" "https://$IP:8447/" "--cacert $CA"
  note "aucun partage actif sur le broker (ouvrir l'app pour publier son code)"
fi

printf '\n  \033[1mProjet\033[0m\n'
REPO="$(git -C "$ROOT" remote get-url origin 2>/dev/null | sed -E 's#^git@github.com:#https://github.com/#; s#\.git$##')"
[ -n "$REPO" ] && info "Dépôt GitHub" "$REPO" && info "CI (Actions)" "$REPO/actions"
info "Journaux des services" "$ROOT/.run/logs"
info "App en développement" "cd mobile && npx expo start"
printf '\n'

if [ $OPEN -eq 1 ]; then
  open "http://localhost:3001/d/tracker-meteo"
  if [ -n "$CODES" ]; then
    echo "$CODES" | while IFS='|' read -r code _ _; do open "https://$IP:8447/suivre/$code"; done
  fi
fi
