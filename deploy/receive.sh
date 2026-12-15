#!/bin/sh
# Met en ligne une nouvelle version SUR LE VPS (D38). Je reçois une archive .tar.gz sur
# l'entrée standard, je la mets en place, je redémarre, je vérifie, et si la vérification
# échoue je remets la version précédente.
#
# Deux façons de me lancer :
#   - GitHub Actions, après une CI verte sur main : sa clé SSH ne peut lancer QUE ce script
#     (commande forcée dans authorized_keys) ; la version (SHA du commit) arrive dans
#     SSH_ORIGINAL_COMMAND ;
#   - deploy.sh depuis le Mac (make vps-deploy) : sh receive.sh manuel < archive.
#
# L'archive ne contient que des fichiers suivis par Git et la page web exportée : jamais de
# secret. Ceux du VPS (clés, .env, mots de passe) ne sont ni lus ni écrasés ici.
set -eu
D=/opt/tracker
R="$D/releases"
VERSION="${SSH_ORIGINAL_COMMAND:-${1:-manuel}}"
# La version n'est qu'une étiquette : je refuse tout ce qui n'est pas un SHA ou « manuel ».
case "$VERSION" in manuel) ;; *[!0-9a-f]*|"") echo "version refusée"; exit 1 ;; esac

umask 022
mkdir -p "$R"
# Un seul déploiement à la fois.
exec 9>"$R/.verrou"
flock -n 9 || { echo "un déploiement est déjà en cours"; exit 1; }

NEW="$(mktemp -d)"
trap 'rm -rf "$NEW"' EXIT
# tar refuse les chemins absolus et les « .. » : l'archive ne peut écrire que dans $NEW.
tar -xzf - -C "$NEW" --no-same-owner --no-same-permissions --warning=no-unknown-keyword
[ -f "$NEW/deploy/compose.yml" ] && [ -f "$NEW/mobile/dist-web/index.html" ] \
  || { echo "archive incomplète : rien n'est changé"; exit 1; }

# 1. Je garde la version en place : les mêmes fichiers que l'archive, et toute la page web.
(cd "$NEW" && find . -type f ! -path './mobile/dist-web/*' | sed 's|^\./||') > "$R/liste"
(cd "$D" && tar -czf "$R/precedente.tgz" --ignore-failed-read -T "$R/liste" mobile/dist-web 2>/dev/null) || true
chmod 600 "$R/precedente.tgz"

# 2. Je mets la nouvelle version en place (la page web est remplacée en entier).
rsync -rlt --exclude /mobile/dist-web "$NEW/" "$D/"
rsync -rlt --delete "$NEW/mobile/dist-web/" "$D/mobile/dist-web/"

# 3. Redémarrage, puis vérification de bout en bout.
if sh "$D/deploy/remote-up.sh" && sh "$D/deploy/sante.sh"; then
  echo "$VERSION $(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$R/historique"
  echo "Version $VERSION en ligne."
  exit 0
fi

# 4. Échec : retour à la version précédente.
echo "La vérification a échoué : je remets la version précédente."
rm -rf "$D/mobile/dist-web"
tar -xzf "$R/precedente.tgz" -C "$D"
sh "$D/deploy/remote-up.sh" && sh "$D/deploy/sante.sh" \
  && echo "Version précédente remise en ligne." \
  || echo "ATTENTION : la version précédente ne répond pas non plus (make vps-logs)."
exit 1
