#!/bin/sh
# Choisit le serveur auquel le boîtier se connecte (D35), avant de téléverser le firmware :
#
#   ./firmware/uno-r4/serveur.sh vps    # le VPS, en ligne
#   ./firmware/uno-r4/serveur.sh mac    # le Mac, sur le partage de connexion (secours)
#
# Change l'adresse dans secrets.h et le certificat épinglé ca_pin.h (chaque serveur a SA CA).
# Le Wi-Fi n'est pas touché, et rien de secret n'est copié : ca.crt est un certificat public.
set -eu
ROOT="$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)"
BOX="$ROOT/firmware/uno-r4/tracker_box"
VPS="${VPS_HOST:-vps125300.serveur-vps.net}"
case "${1:-}" in
  vps) HOST="$VPS"; CA="$(ssh "${VPS_USER:-root}@$VPS" cat /opt/tracker/backend/secure/mosquitto/tls/certs/ca.crt)" ;;
  mac) HOST="${MAC_IP:-172.20.10.2}"; CA="$(cat "$ROOT/backend/secure/mosquitto/tls/certs/ca.crt")" ;;
  *) echo "Usage : $0 vps|mac"; exit 1 ;;
esac
echo "$CA" | openssl x509 -noout -subject >/dev/null || { echo "Certificat de la CA illisible"; exit 1; }
[ -f "$BOX/secrets.h" ] || { echo "secrets.h absent : copier secrets.example.h et remplir le Wi-Fi"; exit 1; }
printf '#pragma once\n// Certificat public de la CA du serveur %s. Généré par serveur.sh.\nstatic const char ENROLL_CA_PEM[] =\nR"pem(%s\n)pem";\n' "$HOST" "$CA" > "$BOX/ca_pin.h"
sed -i '' "s|^#define ENROLL_HOST .*|#define ENROLL_HOST \"$HOST\"|" "$BOX/secrets.h"
echo "Boîtier réglé sur $HOST. Téléverser ensuite : make upload"
