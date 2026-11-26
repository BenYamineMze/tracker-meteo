"""[Tracker Météo] Vérifie les droits ACL d'un boîtier enrôlé, selon le contrat Tracker Météo.

Utilise les fonctions du lab (scripts/flux.py) : enrôlement, puis connexion mTLS.
Lancer depuis backend/secure/scripts avec M2DFS_MQTT_HOST=localhost.
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path.cwd()))
from flux import enroll, open_clients, watch_puback  # noqa: E402

NAME = sys.argv[1] if len(sys.argv) > 1 else "box-test"

key, body = enroll(NAME, 90)
announced = body["mqtt"]
print("topics annoncés :", json.dumps(announced["topics"]))
device, system = open_clients(body["cert_pem"], key, NAME, announced["host"], announced["port"])
results = watch_puback(device)
# Les outils du lab ne font pas tourner la boucle réseau : on la lance en arrière-plan.
device.loop_start()
system.loop_start()

received = []
device.on_message = lambda _c, _u, m: received.append(m.topic)
device.subscribe(f"devices/{NAME}/config/thresholds", qos=1)
time.sleep(0.5)

checks = [
    (f"devices/{NAME}/telemetry", True),
    (f"devices/{NAME}/state", True),
    (f"devices/{NAME}/config/thresholds", False),  # le boîtier ne peut pas s'imposer ses seuils
    ("devices/autre-boitier/state", False),        # ni écrire pour un autre
    ("share/AAAAAAAA/status", False),              # ni dans l'espace de partage
]
mids = {}
for topic, _expected in checks:
    info = device.publish(topic, "{}", qos=1)
    mids[info.mid] = topic
time.sleep(1.5)

ok = True
for mid, topic in mids.items():
    expected = dict(checks)[topic]
    allowed = results.get(mid, 255) < 0x80
    status = "OK " if allowed == expected else "ÉCHEC"
    ok &= allowed == expected
    print(f"{status} boîtier écrit {topic:40s} -> {'autorisé' if allowed else 'refusé'}")

# L'app publie un profil de seuils : le boîtier doit le recevoir.
system.publish(f"devices/{NAME}/config/thresholds", json.dumps({"version": 1}), qos=1)
time.sleep(1.5)
got = f"devices/{NAME}/config/thresholds" in received
ok &= got
print(f"{'OK ' if got else 'ÉCHEC'} app -> boîtier config/thresholds        -> {'reçu' if got else 'non reçu'}")

print("TOUT EST CONFORME" if ok else "DES DROITS NE SONT PAS CONFORMES")
for client in (device, system):
    client.disconnect()
