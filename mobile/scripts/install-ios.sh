#!/bin/sh
# Installe (ou réinstalle) l'app sur l'iPhone branché en USB (D33).
#
# Avec un compte Apple gratuit, l'app expire au bout de 7 jours : relancer ce script
# (par exemple la veille d'une démo). L'iPhone doit être branché et DÉVERROUILLÉ.
#
#   APPLE_TEAM_ID=<ton équipe> ./scripts/install-ios.sh
#
# APPLE_TEAM_ID : identifiant de ta « Personal Team » (Xcode > Settings > Accounts).
# SERVER_HOST   : serveur écrit dans l'app (par défaut le VPS ; 172.20.10.2 pour le Mac).
set -e
cd "$(dirname "$0")/.."
: "${APPLE_TEAM_ID:?Indique ton équipe Apple : APPLE_TEAM_ID=XXXXXXXXXX ./scripts/install-ios.sh}"
export LANG=en_US.UTF-8

# 1. Premier iPhone branché (identifiant de l'appareil).
DEVICE=$(xcrun devicectl list devices 2>/dev/null | awk '/iPhone/ && /physical/ && (/connected/ || /available/) {for (i = 1; i <= NF; i++) if ($i ~ /^[0-9A-F]{8}-[0-9A-F]{16}$/) print $i}' | head -1)
[ -n "$DEVICE" ] || { echo "Aucun iPhone branché et déverrouillé."; exit 1; }
echo "iPhone : $DEVICE"

# 2. Projet iOS à jour avec app.config.js, puis dépendances (prebuild retire l'espace de travail CocoaPods).
npx expo prebuild --platform ios --no-install
(cd ios && pod install)

# 3. Compilation « release » signée. -allowProvisioningUpdates : Xcode crée ou renouvelle
#    le profil gratuit (c'est lui qui expire au bout de 7 jours).
xcodebuild -workspace ios/TrackerMeteo.xcworkspace -scheme TrackerMeteo -configuration Release \
  -destination "id=$DEVICE" -derivedDataPath build-ios -allowProvisioningUpdates -quiet build

# 4. Installation sur l'iPhone.
xcrun devicectl device install app --device "$DEVICE" build-ios/Build/Products/Release-iphoneos/TrackerMeteo.app
echo "App installée. Première fois : Réglages > Général > VPN et gestion de l'appareil > faire confiance."
