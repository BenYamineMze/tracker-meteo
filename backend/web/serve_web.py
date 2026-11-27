#!/usr/bin/env python3
"""serve_web.py — sert la version web de l'app en HTTPS : la page du lien de suivi (D34).

Pourquoi : le lien de suivi ouvre la version web de l'app (/suivre/<code>). Elle était
servie par le serveur de DÉVELOPPEMENT d'Expo (port 8081, en HTTP) : arrêter
`npx expo start` cassait le lien, et l'app installée ne pouvait même pas le fabriquer.
Ce petit serveur la sert seul, en permanence, comme l'API Historique :
  - HTTPS avec le certificat du broker (CA du lab, déjà approuvée sur le Mac et l'iPhone) :
    le lien est maintenant chiffré ;
  - fichiers exportés par `npx expo export --platform web` (dossier mobile/dist-web) ;
  - toute adresse inconnue (ex. /suivre/K7Q2M9XA) renvoie index.html : c'est l'app
    elle-même qui lit l'adresse et affiche le bon écran (« single page application ») ;
  - en lecture seule : aucune donnée personnelle ici, la page se connecte ensuite au
    broker avec le compte du proche.

Lancer (depuis la racine du dépôt) :
    cd mobile && npx expo export --platform web --output-dir dist-web   # après chaque changement de l'app
    python3 backend/web/serve_web.py
"""

import logging
import os
import ssl
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("web")

ROOT = Path(__file__).resolve().parents[2]
SITE = Path(os.environ.get("WEB_DIR", ROOT / "mobile" / "dist-web"))
TLS = ROOT / "backend" / "secure" / "mosquitto" / "tls" / "certs"
PORT = int(os.environ.get("WEB_PORT", "8447"))


class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        # Adresse qui ne correspond à aucun fichier (ex. /suivre/K7Q2M9XA) : je sers
        # index.html, et l'app affiche l'écran demandé.
        path = Path(self.translate_path(self.path))
        if not path.exists():
            self.path = "/index.html"
        return super().send_head()

    def end_headers(self):
        # Le navigateur ne doit pas « deviner » le type d'un fichier, ni transmettre
        # l'adresse de la page (qui contient le code de suivi) aux sites tiers (carte).
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        # La page d'accueil change à chaque export : jamais en cache.
        if self.path.endswith(".html") or self.path == "/":
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format, *args):
        log.info("%s %s", self.client_address[0], format % args)


def main() -> None:
    if not (SITE / "index.html").exists():
        raise SystemExit(f"Version web introuvable dans {SITE} : lancer `npx expo export --platform web --output-dir dist-web` dans mobile/")
    server = ThreadingHTTPServer(("0.0.0.0", PORT), partial(Handler, directory=str(SITE)))
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(TLS / "server.crt", TLS / "server.key")
    server.socket = context.wrap_socket(server.socket, server_side=True)
    log.info("Page de suivi : https://<IP du Mac>:%d/suivre/<code>  (fichiers : %s)", PORT, SITE)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log.info("Arrêt…")


if __name__ == "__main__":
    main()
