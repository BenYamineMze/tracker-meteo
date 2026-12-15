#!/bin/sh
# Crée la clé SSH de déploiement de GitHub Actions (D38). À lancer UNE fois depuis le Mac :
#
#   make vps-cle-ci
#
# 1. une nouvelle clé ed25519 est créée dans un dossier temporaire ;
# 2. sa partie publique est ajoutée sur le VPS avec une COMMANDE FORCÉE : quoi que GitHub
#    demande, cette clé ne peut lancer que receive.sh (pas de shell, pas de tunnel) ;
# 3. la partie privée part directement dans les secrets du dépôt (gh secret set), puis elle
#    est effacée du Mac. Elle n'est jamais affichée.
# 4. l'empreinte du serveur vient de MON known_hosts (déjà vérifié), pas d'un scan réseau.
#
# Relancer le script remplace l'ancienne clé : c'est aussi la façon de la changer.
set -eu
HOST="${VPS_HOST:-vps125300.serveur-vps.net}"
SSH="${VPS_USER:-root}@$HOST"
REPO="${REPO:-BenYamineMze/tracker-meteo}"

KH="$(ssh-keygen -F "$HOST" | grep -v '^#' || true)"
[ -n "$KH" ] || { echo "Le VPS n'est pas dans ~/.ssh/known_hosts : connecte-toi une fois (ssh $SSH)."; exit 1; }

T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
ssh-keygen -q -t ed25519 -N '' -C tracker-ci -f "$T/cle"

echo "1. Clé publique ajoutée sur le VPS (commande forcée, ancienne clé tracker-ci retirée)"
LIGNE="restrict,command=\"sh /opt/tracker/deploy/receive.sh\" $(cat "$T/cle.pub")"
ssh "$SSH" "umask 077; touch ~/.ssh/authorized_keys; grep -v ' tracker-ci\$' ~/.ssh/authorized_keys > ~/.ssh/ak.tmp || true; echo '$LIGNE' >> ~/.ssh/ak.tmp; mv ~/.ssh/ak.tmp ~/.ssh/authorized_keys"

echo "2. Secrets du dépôt $REPO"
gh secret set VPS_DEPLOY_KEY --repo "$REPO" < "$T/cle"
printf '%s\n' "$KH" | gh secret set VPS_KNOWN_HOSTS --repo "$REPO"

echo "3. Essai : la clé ne doit PAS ouvrir de shell"
if ssh -i "$T/cle" -o IdentitiesOnly=yes -o BatchMode=yes "$SSH" "id" </dev/null 2>&1 | grep -q "uid="; then
  echo "ATTENTION : la clé ouvre un shell, la commande forcée ne marche pas."; exit 1
fi
echo "OK : la clé ne sert qu'au déploiement. La clé privée est effacée du Mac."
