#!/bin/sh
# Vérifie, SUR LE VPS, que chaque partie répond comme depuis Internet (D38).
# Je passe par les ports publics de la machine (443 et 80), avec le vrai nom du serveur,
# donc je teste aussi Caddy, les certificats et le routage. J'attends jusqu'à 90 s.
set -u
cd "$(dirname "$0")"
H="$(sed -n 's/^PUBLIC_HOST=//p' .env 2>/dev/null)"
H="${H:-vps125300.serveur-vps.net}"
CA=../backend/secure/mosquitto/tls/certs/ca.crt
code() { curl -s -o /dev/null -w '%{http_code}' --max-time 5 --resolve "$H:443:127.0.0.1" "https://$H$1"; }

i=0
while [ $i -lt 45 ]; do
  i=$((i + 1))
  api=$(code /v1/health)            # API historique : 200
  enroll=$(code /v1/enroll/0)       # enrôlement derrière Caddy : 400 (empreinte invalide)
  page=$(code /)                    # page de suivi : 200
  # Broker des boîtiers (port 80) : certificat signé par la CA du projet, au bon nom.
  broker=$(openssl s_client -connect 127.0.0.1:80 -servername "$H" -verify_hostname "$H" -CAfile "$CA" </dev/null 2>/dev/null \
    | grep -c 'Verify return code: 0 (ok)')
  running=$(docker compose ps --status running --services | wc -l)
  if [ "$api$enroll$page" = "200400200" ] && [ "$broker" -ge 1 ] && [ "$running" -ge 7 ]; then
    echo "Santé : API $api, enrôlement $enroll, page $page, broker TLS ok, $running services en marche."
    exit 0
  fi
  sleep 2
done
echo "Santé KO : API $api, enrôlement $enroll, page $page, broker $broker, $running services en marche."
docker compose ps --format '  {{.Service}} : {{.Status}}'
exit 1
