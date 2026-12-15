#!/bin/sh
# (Re)démarre les services SUR LE VPS (D35, D38). Lancé par receive.sh après chaque mise en place.
# Crée d'abord les secrets s'ils manquent (premier démarrage), sans jamais écraser ceux qui existent.
set -eu
cd "$(dirname "$0")"
HOST="$(sed -n 's/^PUBLIC_HOST=//p' .env 2>/dev/null)"
HOST="${HOST:-vps125300.serveur-vps.net}"
IP="$(hostname -I | cut -d' ' -f1)"
sh init-secrets.sh "$HOST" "$IP"
# --build : l'image Python est refaite si son Dockerfile a changé (sinon le cache sert).
docker compose up -d --build --remove-orphans 2>&1 | grep -iE 'error|failed' || true
# Caddy relit sa configuration et la CA des boîtiers.
docker compose restart caddy >/dev/null 2>&1
