# Raccourcis du projet Tracker Météo. `make` (sans rien) affiche l'aide.
#
# Les cibles appellent les scripts de scripts/ et des dossiers du projet : le Makefile
# ne fait que les regrouper sous des noms courts. Aucun secret n'est affiché.

# Port série du boîtier et équipe Apple : modifiables à l'appel, ex. `make upload PORT=/dev/cu.usbmodemXXXX`.
PORT ?= /dev/cu.usbmodemE83DC1ECC3B02
FQBN := arduino:renesas_uno:unor4wifi
APPLE_TEAM_ID ?=

.DEFAULT_GOAL := help
.PHONY: help start start-web status links open stop stop-all logs test test-app test-backend \
        install-ios build-android firmware upload monitor box-vps box-mac \
        vps-deploy vps-cle-ci vps-status vps-tunnel vps-compte vps-comptes-admin vps-approuver vps-revoquer vps-logs \
        mesure-protocoles pentest-vps capture-lab-prod test-acl

help: ## Affiche cette aide
	@printf '\nUsage : make <cible>\n\n'
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'
	@printf '\n'

# --- Démo : services du Mac --------------------------------------------------

start: ## Démarre tous les services du Mac, puis affiche l'état de santé
	@./scripts/start-demo.sh

start-web: ## Comme start, en refaisant d'abord la version web (page de suivi)
	@./scripts/start-demo.sh --export

status: ## Affiche seulement l'état de santé (ne démarre rien)
	@./scripts/start-demo.sh --status

links: ## Affiche les liens web utiles (Grafana, page admin, suivi…) et leur état
	@./scripts/links.sh

open: ## Ouvre Grafana et les pages de suivi dans le navigateur
	@./scripts/links.sh --open

stop: ## Arrête les services Python (enrôlement, historique, API, page de suivi)
	@./scripts/stop-demo.sh

stop-all: ## Arrête aussi les conteneurs (broker, InfluxDB, Grafana)
	@./scripts/stop-demo.sh --all

logs: ## Suit les journaux des services (Ctrl+C pour quitter)
	@tail -n 20 -f .run/logs/*.log

# --- Qualité -----------------------------------------------------------------

test: test-app test-backend ## Lance toutes les vérifications (comme la CI)

test-app: ## App : types, lint et tests
	@cd mobile && npm run -s typecheck && npm run -s lint && npm test

test-backend: ## Back-end : tests de l'historique et de l'API
	@cd backend/history && .venv/bin/python -m pytest -q tests

# --- App installée -----------------------------------------------------------

install-ios: ## Installe l'app sur l'iPhone branché (make install-ios APPLE_TEAM_ID=...)
	@test -n "$(APPLE_TEAM_ID)" || { echo "Indique ton équipe Apple : make install-ios APPLE_TEAM_ID=XXXXXXXXXX"; exit 1; }
	@cd mobile && APPLE_TEAM_ID=$(APPLE_TEAM_ID) ./scripts/install-ios.sh

build-android: ## Construit l'AAB signé pour le Play Store
	@cd mobile && npm run build:android

# --- Serveur en ligne (VPS, D35) ----------------------------------------------

vps-deploy: ## VPS : envoie la dernière version à la main (sinon la CI le fait, D38)
	@./deploy/deploy.sh

vps-cle-ci: ## VPS : crée la clé de déploiement de GitHub Actions (une fois, D38)
	@./deploy/cle-ci.sh

vps-status: ## VPS : état des services, du boîtier et du disque
	@./deploy/vps.sh status

mesure-protocoles: ## VPS : mesure MQTT contre HTTP, latence et octets (D40, environ 3 min)
	@node scripts/mesure-protocoles.mjs

pentest-vps: ## VPS : test d'intrusion vu d'Internet (D41 ; bloque ton IP 5 min sur l'API ; pas plus d'une fois par heure)
	@node scripts/pentest-vps.mjs

capture-lab-prod: ## Ce qu'un espion voit : lab du cours en clair contre VPS chiffré (D41)
	@node scripts/capture-lab-prod.mjs

test-acl: ## Copie du broker : un abonnement à # ne livre rien d'interdit (D41, Docker)
	@node scripts/test-acl-livraison.mjs

vps-tunnel: ## VPS : ouvre l'accès à Grafana, InfluxDB et la page admin
	@./deploy/vps.sh tunnel

vps-compte: ## VPS : crée ou change un mot de passe (make vps-compte NOM=mze)
	@./deploy/vps.sh compte "$(NOM)"

vps-comptes-admin: ## VPS : affiche les comptes Grafana, InfluxDB et le jeton admin
	@./deploy/vps.sh admin

vps-approuver: ## VPS : approuve un boîtier 48 h (make vps-approuver EMPREINTE=063e6054)
	@./deploy/vps.sh approuver "$(EMPREINTE)"

vps-revoquer: ## VPS : révoque le boîtier box-01
	@./deploy/vps.sh revoquer box-01

vps-logs: ## VPS : suit les journaux
	@./deploy/vps.sh logs

# --- Boîtier -----------------------------------------------------------------

box-vps: ## Règle le boîtier sur le VPS (puis make upload)
	@./firmware/uno-r4/serveur.sh vps

box-mac: ## Règle le boîtier sur le Mac (puis make upload)
	@./firmware/uno-r4/serveur.sh mac

firmware: ## Compile le firmware du boîtier
	@arduino-cli compile --fqbn $(FQBN) firmware/uno-r4/tracker_box

upload: ## Compile et téléverse le firmware (moniteur série fermé)
	@arduino-cli compile --fqbn $(FQBN) -u -p $(PORT) firmware/uno-r4/tracker_box

monitor: ## Ouvre le moniteur série du boîtier (touches r, n, f, h, s, c)
	@arduino-cli monitor -p $(PORT) -c baudrate=115200
