#!/bin/sh
# [Tracker Météo] Identité « historian » : le service qui enregistre l'historique
# (backend/history/historian.py). Même principe que gen-app.sh du lab :
# une clé privée qui reste sur le Mac, un certificat client signé par la CA du lab.
# Son nom (CN=historian) est l'identité que le broker utilise pour l'ACL :
# lecture seule sur devices/#, aucune publication.
set -e
BASE=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
[ -f "$BASE/certs/ca.crt" ] || { echo "Lancer d'abord : ./gen-ca.sh"; exit 1; }

if [ -f "$BASE/private/historian.crt" ] && [ "${FORCE:-0}" != "1" ]; then
  echo "historian.crt existe déjà. FORCE=1 $0 pour le régénérer."
  exit 0
fi

openssl req -newkey rsa:2048 -nodes \
  -keyout "$BASE/private/historian.key" -out "$BASE/private/historian.csr" \
  -subj "/CN=historian/O=m2dfs-lab"

printf '%s\n' \
  "basicConstraints=CA:FALSE" \
  "keyUsage=digitalSignature,keyEncipherment" \
  "extendedKeyUsage=clientAuth" \
  "authorityKeyIdentifier=keyid,issuer" \
  "subjectKeyIdentifier=hash" > "$BASE/private/historian.ext"

openssl x509 -req -in "$BASE/private/historian.csr" \
  -CA "$BASE/certs/ca.crt" -CAkey "$BASE/private/ca.key" -CAcreateserial \
  -out "$BASE/private/historian.crt" -days 365 \
  -extfile "$BASE/private/historian.ext"

rm -f "$BASE/private/historian.csr" "$BASE/private/historian.ext" "$BASE/certs/ca.srl"
chmod 600 "$BASE/private/historian.key"
echo "✓ Identité historian : $BASE/private/historian.crt"
