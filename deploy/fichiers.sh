#!/bin/sh
# Liste des fichiers envoyés sur le VPS (D35, D38), utilisée par deploy.sh (Mac) et par la CI.
# Seulement des fichiers suivis par Git : les secrets, ignorés par Git, ne partent jamais.
cd "$(dirname "$0")/.."
git ls-files deploy backend/history backend/secure/enrollment_service backend/secure/scripts backend/secure/mosquitto \
  | grep -v '^backend/secure/mosquitto/acl$'
