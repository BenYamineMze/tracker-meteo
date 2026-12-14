#!/bin/sh
# Commandes courantes du VPS, depuis le Mac (D35) : status, tunnel, compte, approuver, revoquer, logs.
set -eu
HOST="${VPS_HOST:-vps125300.serveur-vps.net}"; SSH="${VPS_USER:-root}@$HOST"; D=/opt/tracker/deploy
case "${1:-}" in
  status)
    ssh "$SSH" "cd $D && docker compose ps --format '  {{.Service}} : {{.Status}}'; echo; echo '  Boîtiers :'; docker compose exec -T enroll python enroll.py list | sed 's/^/  /'; echo; df -h / | awk 'NR==2{print \"  Disque : \" \$5 \" utilisé\"}'; fail2ban-client status sshd | sed -n 's/.*Currently banned:/  Adresses bloquées (SSH) :/p'"
    curl -fs --max-time 8 "https://$HOST/v1/health" >/dev/null && echo "  https://$HOST répond" || echo "  https://$HOST NE RÉPOND PAS" ;;
  tunnel)
    echo "Grafana     http://localhost:13001   (compte : make vps-comptes-admin)"
    echo "InfluxDB    http://localhost:18086"
    echo "Page admin  http://localhost:18444/admin"
    echo "Ouverts tant que cette fenêtre tourne (Ctrl+C pour fermer)."
    exec ssh -N -o ExitOnForwardFailure=yes -L 13001:127.0.0.1:3001 -L 18086:127.0.0.1:8086 -L 18444:127.0.0.1:8444 "$SSH" ;;
  compte)
    [ -n "${2:-}" ] || { echo "Usage : make vps-compte NOM=mze"; exit 1; }
    exec ssh -t "$SSH" "cd $D && docker run --rm -it -v /opt/tracker/state/passwd:/state/passwd -v /opt/tracker/backend/secure/mosquitto/acl-app:/acl-app:ro -v $D/compte.py:/compte.py:ro tracker-python python /compte.py '$2'" ;;
  admin) ssh "$SSH" "grep -E '^(GRAFANA|INFLUX)_ADMIN' $D/.env; echo \"Jeton de la page admin : \$(cat /opt/tracker/state/enroll/admin.token)\"" ;;
  approuver) ssh "$SSH" "cd $D && docker compose exec -T enroll python enroll.py approve '${2:?empreinte}' --hours '${3:-48}'" ;;
  revoquer) ssh "$SSH" "cd $D && docker compose exec -T enroll python enroll.py revoke '${2:?nom du boîtier}'" ;;
  logs) exec ssh -t "$SSH" "cd $D && docker compose logs -f --tail 20" ;;
  *) echo "Usage : $0 status|tunnel|compte|admin|approuver|revoquer|logs"; exit 1 ;;
esac
