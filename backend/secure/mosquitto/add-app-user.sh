#!/bin/sh
# [Tracker Météo] Crée ou change le mot de passe d'un compte d'app (port WSS 9443).
#
#   ./add-app-user.sh mze
#
# Le mot de passe est demandé au clavier (il n'apparaît ni à l'écran ni dans
# l'historique du terminal) et stocké HACHÉ dans le fichier passwd, jamais versionné.
# Les droits du compte se règlent dans acl-app.
set -e
BASE=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
USER_NAME="${1:?Usage : ./add-app-user.sh <nom du compte>}"

touch "$BASE/passwd"
# mosquitto_passwd vient de l'image du broker : rien à installer sur le Mac.
docker run --rm -it -v "$BASE/passwd:/passwd" eclipse-mosquitto:2.0.20 \
  mosquitto_passwd /passwd "$USER_NAME"
# Lisible par l'utilisateur « mosquitto » du conteneur (montage en lecture seule).
chmod 644 "$BASE/passwd"

# Le broker relit ses fichiers de mots de passe et d'ACL sans couper les sessions.
if docker ps --format '{{.Names}}' | grep -qx m2dfs-secured-v3; then
  docker exec m2dfs-secured-v3 kill -HUP 1
  echo "✓ Compte « $USER_NAME » enregistré, broker rechargé."
else
  echo "✓ Compte « $USER_NAME » enregistré (broker arrêté : pris en compte au démarrage)."
fi
