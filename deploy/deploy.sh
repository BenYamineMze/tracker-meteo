#!/bin/sh
# Envoie le projet sur le VPS et (re)démarre ses services (D35, D38). À lancer depuis le Mac :
#
#   ./deploy/deploy.sh            # ou : make vps-deploy
#
# D'habitude, c'est GitHub Actions qui déploie tout seul après une CI verte sur main (D38).
# Ce script reste le plan B : il passe par le MÊME chemin (une archive reçue par
# receive.sh, puis vérification, et retour arrière si elle échoue).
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

echo "2. Envoi vers $HOST, puis mise en ligne et vérification"
# Le récepteur d'abord (utile au tout premier envoi), puis l'archive.
ssh "$SSH" "mkdir -p $DEST/deploy && cat > $DEST/deploy/receive.sh" < deploy/receive.sh
# COPYFILE_DISABLE : pas de fichiers « ._ » propres à macOS dans l'archive.
{ ./deploy/fichiers.sh; echo mobile/dist-web; } \
  | COPYFILE_DISABLE=1 tar -czf - -T - \
  | ssh "$SSH" "sh $DEST/deploy/receive.sh manuel"
