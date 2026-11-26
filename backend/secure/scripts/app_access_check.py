"""[Tracker Météo] Vérifie le port des apps (WSS 9443) : authentification et droits par rôle.

  ../.venv/bin/python app_access_check.py <mot de passe de mze> <mot de passe de proche>

Se connecte comme le ferait l'app (MQTT sur WebSocket chiffré, certificat du broker
vérifié avec la CA du lab), puis teste ce que chaque compte peut lire et publier
d'après mosquitto/acl-app. Suppose que le boîtier box-01 publie ses mesures.
"""
import json
import ssl
import sys
import time
import uuid
from pathlib import Path

import paho.mqtt.client as mqtt

HOST, PORT = "localhost", 9443
CA = Path(__file__).resolve().parent.parent / "mosquitto" / "tls" / "certs" / "ca.crt"


def client_for(user: str, password: str) -> tuple[mqtt.Client, dict]:
    """Client MQTT v5 sur WebSocket chiffré ; renvoie aussi un état partagé (CONNACK, PUBACK, messages)."""
    state: dict = {"connack": None, "puback": {}, "messages": []}
    client = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"check-{user}-{uuid.uuid4().hex[:6]}",
        transport="websockets",
        protocol=mqtt.MQTTv5,
    )
    client.tls_set(ca_certs=str(CA), cert_reqs=ssl.CERT_REQUIRED)
    client.username_pw_set(user, password)
    client.on_connect = lambda _c, _u, _f, rc, _p: state.update(connack=rc.value)
    client.on_publish = lambda _c, _u, mid, rc, _p: state["puback"].__setitem__(mid, rc.value)
    client.on_message = lambda _c, _u, m: state["messages"].append(m.topic)
    client.connect(HOST, PORT, 30)
    client.loop_start()
    for _ in range(50):
        if state["connack"] is not None:
            break
        time.sleep(0.1)
    return client, state


results: list[bool] = []


def expect(ok: bool, label: str) -> None:
    results.append(ok)
    print(f"{'OK   ' if ok else 'ÉCHEC'} {label}")


def can_publish(client: mqtt.Client, state: dict, topic: str) -> bool:
    info = client.publish(topic, json.dumps({"test": True}), qos=1)
    time.sleep(0.8)
    return state["puback"].get(info.mid, 255) < 0x80


def receives(client: mqtt.Client, state: dict, topic: str, seconds: float = 7) -> bool:
    client.subscribe(topic, qos=1)
    time.sleep(seconds)
    return len(state["messages"]) > 0


password_mze, password_proche = sys.argv[1], sys.argv[2]

# 1. Un mauvais mot de passe est refusé.
bad, bad_state = client_for("mze", "mauvais-mot-de-passe")
expect(bad_state["connack"] not in (None, 0), "mauvais mot de passe refusé")
bad.loop_stop()

# 2. Le sportif voit SON boîtier, le pilote, publie son partage ; rien d'autre.
mze, s = client_for("mze", password_mze)
expect(s["connack"] == 0, "mze : connecté")
expect(receives(mze, s, "devices/box-01/telemetry"), "mze : reçoit les mesures de box-01")
expect(can_publish(mze, s, "devices/box-01/cmd"), "mze : peut commander box-01")
expect(can_publish(mze, s, "share/TESTTEST/status"), "mze : peut publier son partage")
expect(not can_publish(mze, s, "devices/box-02/cmd"), "mze : ne peut PAS commander un autre boîtier")
expect(not can_publish(mze, s, "devices/box-01/state"), "mze : ne peut PAS se faire passer pour le boîtier")
mze.loop_stop()
mze.disconnect()

# 3. Le proche ne voit que l'espace de partage, en lecture seule.
proche, p = client_for("proche", password_proche)
expect(p["connack"] == 0, "proche : connecté")
expect(not receives(proche, p, "devices/box-01/#", 6), "proche : ne voit PAS les données du boîtier")
expect(not can_publish(proche, p, "share/TESTTEST/status"), "proche : ne peut PAS publier dans le partage")
expect(not can_publish(proche, p, "devices/box-01/cmd"), "proche : ne peut PAS commander le boîtier")
proche.loop_stop()
proche.disconnect()

print("TOUT EST CONFORME" if all(results) else "DES DROITS NE SONT PAS CONFORMES")
