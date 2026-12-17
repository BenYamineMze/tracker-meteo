# Faux boîtier (simulateur)

Script Node.js qui joue le rôle du boîtier, sans matériel.
Il respecte le contrat MQTT de [`docs/architecture.md`](../../docs/architecture.md) : l'app ne voit aucune différence avec un vrai boîtier.

## Lancer

Le broker non sécurisé du cours doit tourner (`docker compose up -d` dans le dossier du lab, hors dépôt :
c'est le code du prof). Son conteneur s'appelle `m2dfs-mosquitto`.

```bash
cd firmware/simulator
npm install      # la première fois seulement
npm start
```

Touches disponibles pendant l'exécution :

| Touche | Effet |
|---|---|
| `n` | Météo normale |
| `f` | Froid (≈ 3 °C) |
| `h` | Chaud et humide (≈ 28 °C, 88 %) |
| `s` | Orage : chute de pression **accélérée** pour la démo |
| `k` | Coupure brutale : le broker publie le Last Will (`online: false`) |
| `q` / Ctrl+C | Arrêt propre : le boîtier annonce lui-même qu'il passe hors ligne |

## Réglages

| Variable | Défaut | Rôle |
|---|---|---|
| `DEVICE_ID` | `box-01` | Identifiant du boîtier (dans tous les topics) |
| `BROKER_URL` | `mqtt://localhost:1883` | Adresse du broker |
| `INTERVAL_MS` | `5000` | Intervalle entre deux mesures |
| `SCENARIO` | `normal` | Scénario au démarrage : `normal`, `cold`, `humid` ou `storm` |

Exemple, un deuxième boîtier en parallèle : `DEVICE_ID=box-02 npm start`.

> ⚠️ **Jamais deux boîtiers avec le même identifiant.** Le broker les déconnecterait à tour de rôle et l'app recevrait leurs mesures mélangées (fausses tendances, fausses alertes). Le faux boîtier détecte ce conflit et s'arrête avec un message (décision D17).

## Observer les messages

```bash
docker exec -it m2dfs-mosquitto mosquitto_sub -t 'devices/#' -v
```

Envoyer une commande au boîtier à la main :

```bash
docker exec m2dfs-mosquitto mosquitto_pub -t devices/box-01/cmd -q 1 \
  -m '{"id":"c-1","level":"red","reason":"storm","duration_s":30}'
```

## Organisation du code

| Fichier | Rôle |
|---|---|
| `src/index.js` | Connexion MQTT, Last Will, réception des commandes et des seuils, boucle de mesure, clavier |
| `src/weather.js` | Météo simulée (marche aléatoire + scénarios) — remplace les capteurs |
| `src/safety.js` | Calcul du niveau (même règle que `mobile/src/lib/safety.ts`) et validation des messages reçus |
| `src/display.js` | Affichage dans le terminal — remplace les LEDs |
| `src/config.js` | Réglages et noms des topics |
