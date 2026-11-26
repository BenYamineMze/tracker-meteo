#!/bin/bash
# Exécuté une seule fois par l'image InfluxDB, juste après le premier « setup ».
# Le bucket principal (mesures, états, alertes, sorties : 30 jours) est créé par le setup.
# Je crée ici le bucket des positions GPS avec une durée PLUS COURTE (7 jours) :
# la position est une donnée personnelle, je la garde le moins longtemps possible.
set -e
influx bucket create \
  --name "${INFLUX_BUCKET_POSITIONS}" \
  --org "${DOCKER_INFLUXDB_INIT_ORG}" \
  --retention 7d
echo "Bucket ${INFLUX_BUCKET_POSITIONS} créé (conservation 7 jours)"
