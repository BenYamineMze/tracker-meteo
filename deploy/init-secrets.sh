#!/bin/sh
# À lancer SUR LE VPS (par deploy.sh). Crée une seule fois les secrets du serveur :
# CA, certificats, mots de passe. Ils ne quittent pas cette machine.
#
# La CA est NOUVELLE, réservée aux boîtiers : sa clé doit rester ici, car le service
# d'enrôlement signe avec. Celle du Mac n'y est pas copiée : l'iPhone et le Mac lui font
# confiance, une fuite depuis Internet aurait permis d'imiter n'importe quel site.
set -eu
HOST="$1"; IP="$2"
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
TLS="$ROOT/backend/secure/mosquitto/tls"
STATE="$ROOT/state"
umask 077
mkdir -p "$STATE/enroll"

if [ ! -f "$TLS/certs/ca.crt" ]; then
  export PUBLIC_HOST="$HOST" EXTRA_SAN="IP:$IP,DNS:mosquitto" CA_NAME="tracker-meteo-boitiers-ca"
  # Pas de broker à redémarrer à ce stade.
  export M2DFS_CONTAINER=aucun
  for s in gen-ca gen-server gen-enroll gen-app gen-historian; do sh "$TLS/$s.sh" >/dev/null 2>&1 || { echo "échec : $s"; exit 1; }; done
  echo "CA et certificats créés"
fi

# Chaque service ne peut lire que SES clés (10001 enrôlement, 10002 historique, 1883 broker).
chmod 755 "$TLS" "$TLS/certs" "$TLS/private"
chmod 644 "$TLS/certs/ca.crt" "$TLS/certs/server.crt" "$TLS"/private/*.crt
chmod 600 "$TLS"/private/*.key
chown 1883 "$TLS/certs/server.key"; chmod 600 "$TLS/certs/server.key"
chown 10001 "$TLS/private/ca.key" "$TLS/private/enroll.key" "$TLS/private/app.key"
chown 10002 "$TLS/private/historian.key"

[ -f "$STATE/acl" ] || printf 'user app\ntopic read devices/#\ntopic write devices/+/cmd\n\nuser historian\ntopic read devices/#\n' > "$STATE/acl"
[ -f "$STATE/passwd" ] || : > "$STATE/passwd"
chown 10001 "$STATE/acl"; chmod 644 "$STATE/acl"
chown 1883:10002 "$STATE/passwd"; chmod 640 "$STATE/passwd"
chown -R 10001 "$STATE/enroll"
chmod 755 "$STATE"

ENV="$ROOT/deploy/.env"
if [ ! -f "$ENV" ]; then
  r() { openssl rand -hex 24; }
  cat > "$ENV" <<V
PUBLIC_HOST=$HOST
BOX_NAMES=box-01
INFLUX_ADMIN_USER=admin
INFLUX_ADMIN_PASSWORD=$(r)
INFLUX_ORG=tracker
INFLUX_BUCKET_MAIN=meteo
INFLUX_BUCKET_POSITIONS=positions
INFLUX_TOKEN=$(r)
INFLUX_TOKEN_HISTORIAN=
INFLUX_TOKEN_READ=
GRAFANA_ADMIN_USER=admin
GRAFANA_ADMIN_PASSWORD=$(r)
V
  echo "Mots de passe générés dans deploy/.env"
fi

# Un jeton par service : l'historique écrit, l'API et Grafana ne font que LIRE.
cd "$ROOT/deploy"
if grep -q '^INFLUX_TOKEN_READ=$' "$ENV"; then
  docker compose up -d influxdb >/dev/null 2>&1
  i=0; until curl -fs http://127.0.0.1:8086/health >/dev/null && docker compose exec -T influxdb influx bucket list >/dev/null 2>&1; do
    i=$((i+1)); [ $i -gt 60 ] && { echo "InfluxDB ne démarre pas"; exit 1; }; sleep 2; done
  . "$ENV"
  tok() { docker compose exec -T influxdb influx auth create --org "$INFLUX_ORG" --token "$INFLUX_TOKEN" --description "$1" $2 --json | sed -n 's/.*"token": *"\([^"]*\)".*/\1/p'; }
  W="$(tok historian '--read-buckets --write-buckets')"; R="$(tok lecture '--read-buckets')"
  [ -n "$W" ] && [ -n "$R" ] || { echo "création des jetons InfluxDB impossible"; exit 1; }
  sed -i "s|^INFLUX_TOKEN_HISTORIAN=$|INFLUX_TOKEN_HISTORIAN=$W|; s|^INFLUX_TOKEN_READ=$|INFLUX_TOKEN_READ=$R|" "$ENV"
  echo "Jetons InfluxDB créés (écriture : historique ; lecture : API, Grafana)"
fi
