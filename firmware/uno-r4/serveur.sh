#!/bin/sh
# Choisit le serveur auquel le boîtier se connecte (D35), avant de téléverser le firmware :
#
#   ./firmware/uno-r4/serveur.sh vps    # le VPS, en ligne
#   ./firmware/uno-r4/serveur.sh mac    # le Mac, sur le partage de connexion (secours)
#
# Change l'adresse et le port dans secrets.h, et le certificat épinglé dans ca_pin.h.
# Le Wi-Fi n'est pas touché, et rien de secret n'est copié : je n'épingle que des certificats publics.
#
# VPS (D37) : l'hébergeur ne laisse entrer que 22, 80 et 443. L'enrôlement passe donc par
# Caddy sur le 443, avec un certificat Let's Encrypt : j'épingle ses deux racines ISRG
# (X1 et X2), prises dans le trousseau de macOS. Le port du broker (80) n'est pas ici :
# le service d'enrôlement l'annonce au boîtier, avec la CA du projet.
set -eu
ROOT="$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)"
BOX="$ROOT/firmware/uno-r4/tracker_box"
VPS="${VPS_HOST:-vps125300.serveur-vps.net}"
case "${1:-}" in
  vps) HOST="$VPS"; PORT=443
       ROOTS=/System/Library/Keychains/SystemRootCertificates.keychain
       CA="$(security find-certificate -c "ISRG Root X1" -p "$ROOTS")
$(security find-certificate -c "ISRG Root X2" -p "$ROOTS")" ;;
  mac) HOST="${MAC_IP:-172.20.10.2}"; PORT=8443; CA="$(cat "$ROOT/backend/secure/mosquitto/tls/certs/ca.crt")" ;;
  *) echo "Usage : $0 vps|mac"; exit 1 ;;
esac
echo "$CA" | openssl x509 -noout -subject >/dev/null || { echo "Certificat de la CA illisible"; exit 1; }
[ -f "$BOX/secrets.h" ] || { echo "secrets.h absent : copier secrets.example.h et remplir le Wi-Fi"; exit 1; }
printf '#pragma once\n// Certificats publics épinglés pour enrôler le boîtier sur %s. Généré par serveur.sh.\nstatic const char ENROLL_CA_PEM[] =\nR"pem(%s\n)pem";\n' "$HOST" "$CA" > "$BOX/ca_pin.h"
sed -i '' -e "s|^#define ENROLL_HOST .*|#define ENROLL_HOST \"$HOST\"|" -e "s|^#define ENROLL_PORT .*|#define ENROLL_PORT $PORT|" "$BOX/secrets.h"
echo "Boîtier réglé sur $HOST:$PORT. Téléverser ensuite : make upload"
