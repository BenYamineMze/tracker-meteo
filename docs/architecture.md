# Architecture — Tracker Météo-Activité

## 1. Vue d'ensemble

| Acteur | Rôle |
|---|---|
| **Boîtier ESP32** (simulé) | Mesure température, humidité et pression. Calcule localement la couleur des LEDs à partir de seuils. Applique les commandes reçues. |
| **Broker Mosquitto** | Distribue les messages entre tous les acteurs. Aucun acteur ne communique directement avec un autre. |
| **App mobile** (React Native / Expo) | Affiche les mesures en temps réel, enregistre les sorties (départ, fin, trace GPS), détecte les orages (tendance de pression corrigée de l'altitude), alerte l'utilisateur, envoie commandes et seuils au boîtier. |
| **Bridge → base** (à venir) | S'abonne aux topics et historise mesures, positions, sorties et alertes dans la base de séries temporelles. |

```
                    telemetry / status / state
 Boîtier ESP32  ───────────────────────────────▶            ───▶  App mobile
                ◀───────────────────────────────  Mosquitto ◀───  (position, session,
                    cmd/led / config/thresholds                    cmd, config, alert)
                                                      │
                                                      ▼
                                              Bridge → base
```

## 2. Convention de nommage

```
tracker/{deviceId}/{flux}
```

- `tracker` : préfixe propre au projet. Isole nos messages si le broker est partagé (salle de cours) et facilitera les ACL (« ce client n'a accès qu'à `tracker/box-01/#` »).
- `{deviceId}` : identifiant du boîtier (ex. `box-01`). Plusieurs boîtiers peuvent coexister ; un abonné peut tous les écouter avec le joker `tracker/+/telemetry`.
- `{flux}` : nature du message. Les flux **descendants** (vers le boîtier) sont regroupés sous `cmd/` et `config/`, ce qui permettra d'autoriser en écriture uniquement ces sous-topics pour l'app.

Le téléphone est appairé à un boîtier : les flux publiés par l'app (position, sortie) utilisent le `deviceId` de ce boîtier.

## 3. Liste des topics

| # | Topic | Publié par | Abonnés | QoS | Retained | Rôle |
|---|---|---|---|---|---|---|
| T1 | `tracker/{id}/telemetry` | Boîtier | App, bridge | 0 | Non | Mesures toutes les 5 s |
| T2 | `tracker/{id}/status` | Boîtier (+ Last Will) | App, bridge | 1 | **Oui** | Boîtier en ligne / hors ligne |
| T3 | `tracker/{id}/state` | Boîtier | App, bridge | 1 | **Oui** | Couleur actuelle des LEDs et sa cause |
| T4 | `tracker/{id}/cmd/led` | App | Boîtier | 1 | Non | Forcer une couleur (ex. rouge sur alerte orage) |
| T5 | `tracker/{id}/config/thresholds` | App | Boîtier | 1 | **Oui** | Seuils vert / orange / rouge |
| T6 | `tracker/{id}/alert` | App (détection orage) | App, bridge | 1 | Non | Événement d'alerte de sécurité |
| T7 | `tracker/{id}/session` | App | Bridge | 1 | Non | Début / fin d'une sortie |
| T8 | `tracker/{id}/position` | App | Bridge | 0 | Non | Point GPS pendant une sortie (toutes les 10 s) |

### Pourquoi ces QoS ?

- **QoS 0** (« au plus une fois ») pour les flux **périodiques** (T1, T8) : une valeur perdue est remplacée quelques secondes plus tard. Garantir la livraison coûterait des accusés de réception pour rien.
- **QoS 1** (« au moins une fois ») pour les messages **uniques et importants** : changement d'état, commande, alerte, début/fin de sortie. Les perdre fausserait l'affichage ou la sécurité. Un message peut arriver en double : chaque message porte un identifiant ou un horodatage pour que le récepteur ignore les doublons.
- **QoS 2** (« exactement une fois ») n'est pas utilisé : 4 échanges par message pour un gain nul, puisque les doublons sont déjà gérés côté applicatif.

### Pourquoi retained ou non ?

Question à se poser : *un client qui se connecte maintenant doit-il recevoir immédiatement la dernière valeur ?*

- **Oui** pour les **états** (T2, T3, T5) : l'app qui s'ouvre doit savoir tout de suite si le boîtier est en ligne et quelle couleur il affiche ; le boîtier qui redémarre doit retrouver ses seuils sans attendre que l'app les renvoie.
- **Non** pour les **événements** et **mesures** (T1, T4, T6, T7, T8) : rejouer une vieille mesure, une vieille alerte ou une vieille commande au moment de la connexion serait trompeur, voire dangereux (un boîtier qui redémarre en rouge à cause d'une alerte d'hier). L'alerte en cours reste visible via l'état retained T3.

## 4. Format des messages

Conventions : JSON, horodatage `ts` en secondes Unix (UTC), unités dans le nom du champ.

### T1 — `telemetry`

```json
{ "ts": 1762437000, "temp_c": 18.4, "hum_pct": 62, "press_hpa": 1013.2 }
```

`press_hpa` est la pression **brute** mesurée. La correction d'altitude est faite côté app, qui dispose de l'altitude GPS.

### T2 — `status`

Publié par le boîtier à la connexion :

```json
{ "online": true, "fw": "0.1.0", "ts": 1762437000 }
```

Déclaré comme **Last Will** à la connexion ; publié automatiquement par le broker si le boîtier disparaît sans se déconnecter proprement :

```json
{ "online": false }
```

Le Last Will est enregistré à l'avance par le broker : il ne peut pas contenir l'heure de la coupure. L'app affiche donc « hors ligne » sans horodatage.

### T3 — `state`

```json
{ "ts": 1762437000, "level": "orange", "source": "local", "reasons": ["hum_high"] }
```

- `level` : `green` | `orange` | `red`
- `source` : `local` (seuils du boîtier) ou `remote` (commande reçue via T4)
- `reasons` : causes du niveau, pour que l'app puisse l'expliquer à l'utilisateur

Publié à chaque **changement** de niveau, pas en continu.

### T4 — `cmd/led`

```json
{ "id": "c-0042", "level": "red", "reason": "storm", "duration_s": 1800 }
```

- `id` : identifiant unique, pour ignorer un doublon (QoS 1)
- `duration_s` : durée d'application ; à l'expiration le boîtier revient à son calcul local. Une commande oubliée ne bloque pas le boîtier en rouge indéfiniment.

**Règle de sécurité :** le boîtier affiche le niveau **le plus grave** entre son calcul local et la commande reçue. Une commande ne peut jamais faire passer au vert un boîtier qui détecte lui-même un danger.

### T5 — `config/thresholds`

```json
{
  "version": 3,
  "activity": "fishing",
  "temp_c":  { "orange_below": 5, "red_below": -5, "orange_above": 32, "red_above": 38 },
  "hum_pct": { "orange_above": 95 }
}
```

- `activity` : `run` | `hike` | `fishing`. Chaque activité a son propre profil de seuils (décision D9). Quand l'utilisateur choisit une activité, l'app publie le profil correspondant ; le boîtier évalue alors les conditions pour cette activité.
- `version` : permet au boîtier de savoir s'il applique la dernière configuration.
- Une borne absente n'est pas contrôlée (ici, pas de rouge sur l'humidité pour la pêche).
- Règle d'évaluation, identique dans l'app et le firmware : pour chaque grandeur, rouge si une borne rouge est franchie, sinon orange si une borne orange est franchie, sinon vert. Le niveau final est le plus grave des grandeurs.

Les valeurs sont provisoires (voir *Questions ouvertes* dans `decisions.md`).

### T6 — `alert`

```json
{
  "id": "a-0007", "ts": 1762437000, "type": "storm", "level": "red",
  "message": "Chute de pression de 2,1 hPa en 1 h",
  "data": { "press_drop_hpa": 2.1, "window_min": 60 }
}
```

### T7 — `session`

```json
{ "event": "start", "session_id": "s-20261106-1", "ts": 1762437000, "activity": "run", "lat": 48.835, "lon": 2.439 }
```

```json
{ "event": "end", "session_id": "s-20261106-1", "ts": 1762439538, "lat": 48.842, "lon": 2.451, "reason": "user" }
```

`reason` vaut `user` (fin normale) ou `alert` (sortie interrompue suite à une alerte).

### T8 — `position`

```json
{ "session_id": "s-20261106-1", "ts": 1762437010, "lat": 48.8351, "lon": 2.4392, "alt_m": 52, "acc_m": 8 }
```

`acc_m` : précision GPS ; un point trop imprécis peut être écarté de la trace.

## 5. Scénarios

### L'app s'ouvre

1. L'app se connecte au broker (WebSocket, port 9001) et s'abonne à `tracker/box-01/#`.
2. Le broker lui envoie aussitôt les messages retained : `status` (en ligne ?), `state` (couleur actuelle), `config/thresholds`.
3. L'écran d'accueil est rempli immédiatement ; les mesures arrivent ensuite toutes les 5 s via `telemetry`.

### La pression chute pendant une sortie

1. L'app reçoit `telemetry` et connaît l'altitude via le GPS ; elle ramène la pression au niveau de la mer.
2. Sur une fenêtre glissante d'une heure, la baisse dépasse le seuil.
3. L'app publie `alert` (historisé par le bridge) et `cmd/led` niveau rouge pour 30 min.
4. Le boîtier passe au rouge et publie `state` avec `source: "remote"`.
5. L'app affiche l'écran d'alerte plein écran et déclenche une notification locale.

### Le boîtier perd la connexion

1. Le boîtier ne répond plus aux « ping » MQTT (keep-alive).
2. À l'expiration du délai, le broker publie le Last Will `{ "online": false }` sur `status`.
3. L'app affiche « Boîtier hors ligne ». Le boîtier continue d'afficher ses LEDs grâce au calcul local.
4. À la reconnexion, le boîtier republie `status` (`online: true`) et `state`, et récupère ses seuils retained.

## 6. Limites connues (MVP)

- **Détection d'orage dans l'app :** elle ne fonctionne que si l'app est ouverte. Évolution prévue : déplacer la détection dans un service côté serveur, abonné à `telemetry` et `position`, capable d'envoyer de vraies notifications push.
- **Pas d'authentification ni de chiffrement :** n'importe quel client du réseau peut lire ou publier. Durcissement prévu (authentification, ACL par `deviceId`, TLS) et documenté dans `securite.md`.
- **Pas de tampon hors ligne :** les mesures prises pendant une coupure réseau sont perdues. Évolution possible : stockage local sur le boîtier puis envoi groupé à la reconnexion.
- **Plusieurs apps pour un même boîtier :** chaque app publie le profil de SON activité sur T5 ; la dernière qui publie l'emporte. Constaté en test (téléphone + navigateur ouverts en même temps). Évolution possible : un seul « propriétaire » du boîtier, ou des profils par utilisateur.
- **Identifiant de boîtier en double :** deux boîtiers avec le même `deviceId` utilisent le même identifiant de client MQTT ; le broker déconnecte l'un dès que l'autre se connecte (« session taken over »), et ils se rejettent en boucle. Chaque boîtier doit avoir un identifiant unique (en séance 7, les ACL l'imposeront).
