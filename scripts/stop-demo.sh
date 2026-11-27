#!/bin/sh
# Arrête les services de la démo lancés sur le Mac.
#
#   ./scripts/stop-demo.sh          # arrête les services Python (enrôlement, historique, API, page de suivi)
#   ./scripts/stop-demo.sh --all    # arrête aussi les conteneurs (broker, InfluxDB, Grafana)
#
# Les données sont gardées : InfluxDB et Grafana conservent leurs volumes Docker.
set -u
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"

stop() {
  if pkill -f "$2" 2>/dev/null; then echo "  ✔ $1 arrêté"; else echo "  · $1 ne tournait pas"; fi
}
stop "Page de suivi" "backend/web/serve_web.py"
stop "API Historique" "python.* -u api\.py"
stop "Historique" "python.* -u historian\.py"
stop "Enrôlement" "enroll.py serve"

if [ "${1:-}" = "--all" ]; then
  (cd "$ROOT/backend/history" && docker compose stop >/dev/null 2>&1) && echo "  ✔ InfluxDB et Grafana arrêtés"
  (cd "$ROOT/backend/secure/mosquitto" && docker compose stop >/dev/null 2>&1) && echo "  ✔ Broker sécurisé arrêté"
fi
