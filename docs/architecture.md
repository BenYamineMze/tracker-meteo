# Architecture — Tracker Météo-Activité

## 1. Vue d'ensemble

| Acteur | Rôle |
|---|---|
| **Boîtier ESP32** (simulé) | Mesure température, humidité et pression. Calcule localement la couleur des LEDs à partir de seuils. Applique les commandes reçues. |
| **Broker Mosquitto** | Distribue les messages entre tous les acteurs. Aucun acteur ne communique directement avec un autre. |
| **App mobile** (React Native / Expo) | Affiche les mesures en temps réel, enregistre les sorties (départ, fin, trace GPS), détecte les orages (tendance de pression corrigée de l'altitude), alerte l'utilisateur, envoie commandes et seuils au boîtier. |
| **Bridge → base** (à venir) | S'abonne aux topics et historise mesures, positions, sorties et alertes dans la base de séries temporelles. |
| **App d'un proche** (même app, mode proche, ou version navigateur) | Suit un ou plusieurs sportifs grâce à leur code de partage : statut de la sortie, retard, distance de la maison, position (si autorisée), alertes et SOS. Lecture seule. |

```
                    telemetry / status / state
 Boîtier ESP32  ───────────────────────────────▶            ───▶  App mobile
                ◀───────────────────────────────  Mosquitto ◀───  (position, session,
                    cmd / config/thresholds                    cmd, config, alert)
                                                      │
                                                      ▼
                                              Bridge → base
```

## 2. Convention de nommage

```
devices/{deviceId}/{flux}
```

- `tracker` : préfixe propre au projet. Isole nos messages si le broker est partagé (salle de cours) et facilitera les ACL (« ce client n'a accès qu'à `devices/box-01/#` »).
- `{deviceId}` : identifiant du boîtier (ex. `box-01`). Plusieurs boîtiers peuvent coexister ; un abonné peut tous les écouter avec le joker `devices/+/telemetry`.
- `{flux}` : nature du message. Les flux **descendants** (vers le boîtier) sont regroupés sous `cmd/` et `config/`, ce qui permettra d'autoriser en écriture uniquement ces sous-topics pour l'app.

Le téléphone est appairé à un boîtier : les flux publiés par l'app (position, sortie) utilisent le `deviceId` de ce boîtier.

### Espace de partage avec les proches

```
share/{shareCode}/{flux}
```

- `share` : espace **séparé** de `tracker`. Un proche n'y lit qu'un **résumé** préparé par l'app du sportif ; il n'a jamais accès aux données brutes du boîtier ni aux commandes (moindre privilège, décision D13).
- `{shareCode}` : code de partage aléatoire de l'utilisateur (ex. `K7Q2M9XA`), qu'il transmet à ses proches. Générer un nouveau code coupe l'accès de tous ceux qui suivaient l'ancien.
- Le code n'est pas un mot de passe : tant que le broker est ouvert, un abonnement à `share/#` verrait tout. En séance 7, les ACL devront interdire cet abonnement générique et limiter chaque proche en lecture seule.

## 3. Liste des topics

| # | Topic | Publié par | Abonnés | QoS | Retained | Rôle |
|---|---|---|---|---|---|---|
| T1 | `devices/{id}/telemetry` | Boîtier | App, bridge | 0 | Non | Mesures toutes les 5 s |
| T2 | `devices/{id}/status` | Boîtier (+ Last Will) | App, bridge | 1 | **Oui** | Boîtier en ligne / hors ligne |
| T3 | `devices/{id}/state` | Boîtier | App, bridge | 1 | **Oui** | Couleur actuelle des LEDs et sa cause |
| T4 | `devices/{id}/cmd` | App | Boîtier | 1 | Non | Forcer une couleur (ex. rouge sur alerte orage) |
| T5 | `devices/{id}/config/thresholds` | App | Boîtier | 1 | **Oui** | Seuils vert / orange / rouge |
| T6 | `devices/{id}/alert` | App (détection orage) | App, bridge | 1 | Non | Événement d'alerte de sécurité |
| T7 | `devices/{id}/session` | App | Bridge | 1 | Non | Début / fin d'une sortie |
| T8 | `devices/{id}/position` | App | Bridge | 0 | Non | Point GPS pendant une sortie (toutes les 10 s) |
| T9 | `share/{code}/status` | App du sportif | Apps des proches | 1 | **Oui** | Résumé de la situation pour les proches |
| T10 | `share/{code}/alert` | App du sportif | Apps des proches | 1 | Non | Alerte, SOS ou « tout va bien » relayé aux proches |
| T11 | `share/{code}/request` | App d'un proche | App du sportif | 1 | Non | Demande à voir la position (D31) |
| T12 | `share/{code}/answer` | App du sportif | Apps des proches | 1 | Non | Réponse à une demande de position (D31) |

### Pourquoi ces QoS ?

- **QoS 0** (« au plus une fois ») pour les flux **périodiques** (T1, T8) : une valeur perdue est remplacée quelques secondes plus tard. Garantir la livraison coûterait des accusés de réception pour rien.
- **QoS 1** (« au moins une fois ») pour les messages **uniques et importants** : changement d'état, commande, alerte, début/fin de sortie. Les perdre fausserait l'affichage ou la sécurité. Un message peut arriver en double : chaque message porte un identifiant ou un horodatage pour que le récepteur ignore les doublons.
- **QoS 2** (« exactement une fois ») n'est pas utilisé : 4 échanges par message pour un gain nul, puisque les doublons sont déjà gérés côté applicatif.

### Pourquoi retained ou non ?

Question à se poser : *un client qui se connecte maintenant doit-il recevoir immédiatement la dernière valeur ?*

- **Oui** pour les **états** (T2, T3, T5, T9) : l'app qui s'ouvre doit savoir tout de suite si le boîtier est en ligne et quelle couleur il affiche ; le boîtier qui redémarre doit retrouver ses seuils sans attendre que l'app les renvoie ; le proche qui ouvre l'app doit voir tout de suite où en est la sortie.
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

### T4 — `cmd`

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

`type` vaut `storm` (orage détecté par l'app). Les SOS ne passent pas par ici : ils sont publiés sur T10 (`share/{code}/alert`), que le bridge pourra aussi historiser.

### T7 — `session`

```json
{ "event": "start", "session_id": "s-20261106-1", "ts": 1762437000, "activity": "run", "lat": 48.835, "lon": 2.439, "expected_return_ts": 1762443000 }
```

`expected_return_ts` : heure de retour prévue, saisie au démarrage (facultative, `null` si non renseignée).

```json
{ "event": "end", "session_id": "s-20261106-1", "ts": 1762439538, "lat": 48.842, "lon": 2.451, "reason": "user" }
```

`reason` vaut `user` (fin normale) ou `alert` (sortie interrompue suite à une alerte).

### T8 — `position`

```json
{ "session_id": "s-20261106-1", "ts": 1762437010, "lat": 48.8351, "lon": 2.4392, "alt_m": 52, "acc_m": 8 }
```

- `acc_m` : précision GPS en mètres ; un point moins précis que 30 m n'est ni gardé ni publié.
- `alt_m` : altitude en mètres, ou `null` si le GPS ne la fournit pas (fréquent dans un navigateur). Sert à corriger la pression (D7, D16).
- Un point environ toutes les 10 s, et seulement si l'on s'est déplacé d'au moins 10 m (toutes les 3 s en mode démo).

### T9 — `share/{code}/status`

Pendant une sortie :

```json
{
  "ts": 1762438200,
  "name": "Mze",
  "active": true,
  "session_id": "s-20261106-1",
  "activity": "hike",
  "started_ts": 1762437000,
  "expected_return_ts": 1762443000,
  "level": "orange",
  "reasons": ["hum_high"],
  "home": { "distance_km": 3.2, "eta_min": 38 },
  "position": { "lat": 48.8402, "lon": 2.4553, "acc_m": 8, "ts": 1762438195 },
  "position_policy": "alert",
  "weather": { "temp_c": 18.4, "hum_pct": 72, "press_trend": "falling" },
  "distance_km": 3.21,
  "speed_kmh": 5.1,
  "device_online": true,
  "position_granted": false
}
```

Hors sortie :

```json
{ "ts": 1762440000, "name": "Mze", "active": false }
```

- Publié à chaque changement **et** toutes les 30 s pendant une sortie : le `ts` sert de « signe de vie ». Si le proche ne reçoit plus rien, il voit depuis quand.
- `home` : calculé par l'app du sportif (distance à vol d'oiseau × 1,3 pour les détours, divisée par la vitesse moyenne de la sortie). L'adresse de la maison n'est jamais publiée. `null` si la maison n'est pas renseignée.
- `position` : présente seulement si le réglage le permet (D14) : `never` → toujours `null` ; `alert` → seulement après une alerte ou un SOS, jusqu'à la fin de la sortie ; `always` → pendant toute la sortie.
- Le **retard** n'est pas publié : l'app du proche le calcule en comparant l'heure actuelle à `expected_return_ts`. Il est donc détecté même si le téléphone du sportif ne répond plus.
- Ajouts **D31**, optionnels (un statut d'une ancienne version reste valide) :
  - `weather` : dernière mesure du boîtier si elle a moins de 60 s, avec la tendance de la pression (`falling` sous −1 hPa/h, `rising` au-dessus de +1, `stable` entre les deux, `null` tant qu'elle n'est pas connue) ; `null` sinon ;
  - `distance_km` (parcourue), `speed_kmh` (moyenne, `null` au début de la sortie), `device_online` (boîtier connecté) ;
  - `position_granted` : `true` si le sportif a accepté une demande de position (T11) pour cette sortie ; la position est alors présente, quel que soit le réglage.
- `name` : le prénom choisi par le sportif, sinon le nom de son compte (`mze` → `Mze`).

### T10 — `share/{code}/alert`

```json
{
  "id": "a-0008", "ts": 1762438300, "type": "sos", "level": "red",
  "message": "Mze a déclenché un SOS",
  "position": { "lat": 48.8402, "lon": 2.4553, "acc_m": 8, "ts": 1762438295 }
}
```

- `type` : `storm` (alerte orage relayée), `sos` (appel à l'aide), `ok` (« Tout va bien », `level` vert).
- `position` : selon le réglage (D14) ; en mode `alert`, elle est jointe automatiquement à toute alerte `storm` ou `sos`.

### T11 — `share/{code}/request` (D31)

```json
{ "id": "r-1762438400", "ts": 1762438400, "from": "Marie", "kind": "position" }
```

- Publié par un **proche** qui ne voit pas la position. Seule écriture permise au compte `proche` (ACL).
- `from` : prénom du proche (1 à 40 caractères), affiché tel quel au sportif.
- L'app du sportif écoute `share/{son code}/request`. Elle répond seule `no_session` s'il n'y a pas de sortie, et `accepted` si une demande a déjà été acceptée ; elle **ignore** les demandes d'un proche refusé depuis moins de 10 min, et toute demande pendant qu'une autre attend sa réponse.

### T12 — `share/{code}/answer` (D31)

```json
{ "request_id": "r-1762438400", "ts": 1762438410, "result": "accepted" }
```

- `result` : `accepted` (position visible jusqu'à la fin de la sortie), `refused`, `no_session` (pas de sortie en cours).
- Publié par l'app du sportif ; le proche le relie à sa demande par `request_id`.

## 5. Scénarios

### L'app s'ouvre

1. L'app se connecte au broker (WebSocket, port 9001) et s'abonne à `devices/box-01/#`.
2. Le broker lui envoie aussitôt les messages retained : `status` (en ligne ?), `state` (couleur actuelle), `config/thresholds`.
3. L'écran d'accueil est rempli immédiatement ; les mesures arrivent ensuite toutes les 5 s via `telemetry`.

### La pression chute pendant une sortie

1. L'app reçoit `telemetry` et connaît l'altitude via le GPS ; elle ramène la pression au niveau de la mer.
2. Sur une fenêtre glissante d'une heure, la baisse dépasse le seuil.
3. L'app publie `alert` (historisé par le bridge) et `cmd` niveau rouge pour 30 min.
4. Le boîtier passe au rouge et publie `state` avec `source: "remote"`.
5. L'app affiche l'écran d'alerte plein écran et déclenche une notification locale.

### Un proche suit une sortie

1. Le sportif transmet son code de partage (ex. `K7Q2M9XA`) à un proche, qui le saisit dans l'onglet « Proches ».
2. L'app du proche s'abonne à `share/K7Q2M9XA/#` et reçoit aussitôt le statut retained (T9).
3. Le sportif démarre une randonnée avec retour prévu à 18 h 30 : le proche voit « Randonnée depuis 12 min · vert · à 4,1 km de la maison ».
4. À 18 h 55, la sortie n'est pas terminée : l'app du proche affiche « En retard de 25 min », même si le téléphone du sportif ne répond plus.
5. Un orage est détecté : le proche reçoit l'alerte (T10) avec la position, jointe automatiquement en mode « en cas d'alerte ».

### Un proche demande à voir la position (D31)

1. Le sportif partage sa position « en cas d'alerte », et il n'y a pas d'alerte : le proche voit « Position partagée : en cas d'alerte » et le bouton « Demander à voir sa position ».
2. Le proche appuie : son app publie la demande (T11) avec son prénom.
3. Sur le téléphone du sportif, une fenêtre s'ouvre par-dessus l'écran en cours, avec une notification : « Marie demande à voir ta position ».
4. Il accepte : la réponse (T12) part, et le statut suivant (T9) contient la position et `position_granted: true`. La carte s'affiche chez le proche.
5. À la fin de la sortie, on revient au réglage habituel. Le sportif peut aussi arrêter avant, dans l'onglet Proches.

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
