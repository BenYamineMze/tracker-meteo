#!/bin/sh
# Envoie le projet sur le VPS et (re)démarre ses services (D35). À lancer depuis le Mac :
#
#   ./deploy/deploy.sh            # ou : make vps-deploy
#
# Seuls les fichiers suivis par Git sont envoyés, plus la page web exportée : les secrets
# du Mac ne partent pas. Ceux du VPS sont créés là-bas et ne sont jamais écrasés.
set -eu
HOST="${VPS_HOST:-vps125300.serveur-vps.net}"
SSH="${VPS_USER:-root}@$HOST"
DEST=/opt/tracker
cd "$(dirname "$0")/.."

echo "1. Page de suivi"
(cd mobile && CI=1 npx expo export --platform web --output-dir dist-web >/dev/null 2>&1) || { echo "export web impossible"; exit 1; }

echo "2. Envoi vers $HOST"
IP="$(ssh "$SSH" "mkdir -p $DEST/mobile/dist-web && hostname -I | cut -d' ' -f1")"
git ls-files --cached --others --exclude-standard deploy backend/history backend/secure/enrollment_service backend/secure/scripts backend/secure/mosquitto \
  | grep -v '^backend/secure/mosquitto/acl$' \
  | rsync -rlt --files-from=- ./ "$SSH:$DEST/"
rsync -rlt --delete mobile/dist-web/ "$SSH:$DEST/mobile/dist-web/"

echo "3. Secrets et démarrage"
ssh "$SSH" "cd $DEST/deploy && { sh init-secrets.sh '$HOST' '$IP' || exit 1; }; docker compose up -d --build --remove-orphans 2>&1 | grep -iE 'error|failed' ; docker compose restart caddy >/dev/null 2>&1; sleep 6; docker compose ps --format '   {{.Service}} : {{.Status}}'"
