"""Crée ou change un compte d'app sur le VPS : `make vps-compte NOM=mze` (depuis le Mac).

Le mot de passe est tapé au clavier, jamais affiché ni passé en argument. Il est haché au
format de Mosquitto ($7$ = PBKDF2-SHA512), avec 20 000 tours au lieu des 101 par défaut :
le serveur est sur Internet, deviner un mot de passe doit coûter cher.
Seuls les comptes déclarés dans acl-app sont acceptés : un autre n'aurait aucun droit.
"""
import base64, getpass, hashlib, os, re, sys
from pathlib import Path

PASSWD, ACL = Path("/state/passwd"), Path("/acl-app")
ROUNDS, MIN = 20_000, 12
name = sys.argv[1] if len(sys.argv) > 1 else ""
known = re.findall(r"^user (\S+)", ACL.read_text(), re.M)
if name not in known:
    sys.exit(f"Compte inconnu. Comptes prévus dans acl-app : {', '.join(known)}")
first = getpass.getpass(f"Nouveau mot de passe pour {name} ({MIN} caractères au moins) : ")
if len(first) < MIN:
    sys.exit("Trop court : rien n'a été changé.")
if getpass.getpass("Encore une fois : ") != first:
    sys.exit("Les deux ne sont pas identiques : rien n'a été changé.")
salt = os.urandom(12)  # Mosquitto 2 impose exactement 12 octets, sinon il ignore le compte
digest = hashlib.pbkdf2_hmac("sha512", first.encode(), salt, ROUNDS, dklen=64)
b64 = lambda b: base64.b64encode(b).decode()
lines = [l for l in PASSWD.read_text().splitlines() if l and not l.startswith(name + ":")]
lines.append(f"{name}:$7${ROUNDS}${b64(salt)}${b64(digest)}")
with PASSWD.open("r+") as f:  # même fichier (montage Docker) : contenu remplacé sur place
    f.write("\n".join(lines) + "\n"); f.truncate()
print(f"Compte {name} enregistré. Actif dans quelques secondes.")
