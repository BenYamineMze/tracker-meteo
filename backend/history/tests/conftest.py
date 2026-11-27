"""Configuration des tests : variables d'environnement factices, avant d'importer les modules.

Les tests ne touchent ni au broker ni à InfluxDB : ils vérifient la logique pure
(calculs, conversions, contrôle des mots de passe et des droits).
"""
import os
import sys
from pathlib import Path

os.environ.setdefault("INFLUX_TOKEN", "token-de-test")
os.environ.setdefault("INFLUX_ORG", "tracker")
os.environ.setdefault("INFLUX_BUCKET_MAIN", "meteo")
os.environ.setdefault("INFLUX_BUCKET_POSITIONS", "positions")

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
