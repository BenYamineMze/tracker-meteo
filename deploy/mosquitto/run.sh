#!/bin/sh
# Lance le broker, et le recharge quand les droits (acl) ou les comptes (passwd) changent.
#
# Sur le Mac, le service d'enrôlement recharge le broker avec « docker exec ». Sur un
# serveur exposé, lui donner accès à Docker reviendrait à lui donner toute la machine.
# Ici, c'est le broker qui surveille ses propres fichiers.
C=/mosquitto/config
sum() { cat $C/acl $C/acl-app $C/passwd | sha256sum; }

/usr/sbin/mosquitto -c $C/mosquitto.conf &
PID=$!
trap 'kill -TERM $PID; wait $PID; exit 0' TERM INT

LAST=$(sum)
while kill -0 $PID 2>/dev/null; do
  sleep 2 & wait $!
  NOW=$(sum)
  if [ "$NOW" != "$LAST" ]; then
    LAST=$NOW
    kill -HUP $PID
    echo "Droits ou comptes modifiés : broker rechargé"
  fi
done
exit 1
