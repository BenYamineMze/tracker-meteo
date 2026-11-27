#!/bin/sh
# Intégration continue (D32) : crée des secrets FACTICES pour pouvoir compiler le firmware.
#
# Les vrais fichiers (secrets.h : Wi-Fi ; ca_pin.h : certificat de la CA du lab) ne sont
# jamais versionnés. La CI n'en a pas besoin : elle vérifie que le code COMPILE, elle ne
# fabrique pas un boîtier prêt à se connecter. Le binaire produit n'a donc ni Wi-Fi ni CA.
set -e
DIR="$(CDPATH= cd -- "$(dirname "$0")" && pwd)/tracker_box"
[ -f "$DIR/secrets.h" ] || cp "$DIR/secrets.example.h" "$DIR/secrets.h"
[ -f "$DIR/ca_pin.h" ] || cat > "$DIR/ca_pin.h" <<'PEM'
#pragma once
// FICHIER FACTICE (intégration continue) : le vrai ca_pin.h n'est jamais versionné.
static const char ENROLL_CA_PEM[] = "-----BEGIN CERTIFICATE-----\nCI\n-----END CERTIFICATE-----\n";
PEM
echo "Secrets factices prêts dans $DIR"
