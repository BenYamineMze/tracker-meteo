# Image commune aux services Python du VPS (D35) : enrôlement, historique, API.
# Le code est monté en lecture seule par compose.yml : l'image ne contient que les bibliothèques.
FROM python:3.13-slim
RUN pip install --no-cache-dir "paho-mqtt>=2.1,<3" "influxdb-client>=1.36,<2" "cryptography>=43" tzdata
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
