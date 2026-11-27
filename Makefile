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
        install-ios build-android firmware upload monitor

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

# --- Boîtier -----------------------------------------------------------------

firmware: ## Compile le firmware du boîtier
	@arduino-cli compile --fqbn $(FQBN) firmware/uno-r4/tracker_box

upload: ## Compile et téléverse le firmware (moniteur série fermé)
	@arduino-cli compile --fqbn $(FQBN) -u -p $(PORT) firmware/uno-r4/tracker_box

monitor: ## Ouvre le moniteur série du boîtier (touches r, n, f, h, s, c)
	@arduino-cli monitor -p $(PORT) -c baudrate=115200
