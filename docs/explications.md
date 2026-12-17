# Comprendre et expliquer le projet Tracker Météo

Ce document reprend **toute la chaîne** du projet, du capteur jusqu'au téléphone, avec un accent sur
la **sécurité** reprise du lab du cours (`lab-secured-v3`). Il est fait pour **comprendre** et pour
**préparer l'oral** : chaque partie se termine par les phrases à savoir dire.

> Le dossier de référence (risques, RGPD, procédures) est [`securite.md`](securite.md) ; ce document-ci
> explique les notions pour les comprendre et les présenter.
>
> Les schémas sont écrits en Mermaid. Ils s'affichent sur GitHub et dans l'aperçu Markdown de
> VS Code (extension « Markdown Preview Mermaid Support »). Les décisions citées (D1…D24) sont
> détaillées dans [`decisions.md`](decisions.md), le contrat MQTT dans [`architecture.md`](architecture.md).

## Sommaire

1. [Vue d'ensemble](#1-vue-densemble)
2. [Le contrat MQTT](#2-le-contrat-mqtt)
3. [Le boîtier](#3-le-boîtier)
4. [L'application](#4-lapplication)
5. [La sécurité : les notions de base](#5-la-sécurité--les-notions-de-base)
6. [TLS et mTLS](#6-tls-et-mtls)
7. [L'enrôlement par CSR (le cœur du lab du prof)](#7-lenrôlement-par-csr-le-cœur-du-lab-du-prof)
8. [Les ACL : qui a le droit de faire quoi](#8-les-acl--qui-a-le-droit-de-faire-quoi)
9. [L'accès des applications (WSS)](#9-laccès-des-applications-wss)
   - [9 bis. L'historique : InfluxDB et Grafana](#9-bis-lhistorique--influxdb-et-grafana)
10. [Ce qu'on a repris du prof, ce qu'on a adapté](#10-ce-quon-a-repris-du-prof-ce-quon-a-adapté)
11. [Les pièges rencontrés](#11-les-pièges-rencontrés)
12. [Limites assumées](#12-limites-assumées)
13. [Préparer l'oral : questions probables](#13-préparer-loral--questions-probables)
14. [Glossaire](#14-glossaire)

---

## 1. Vue d'ensemble

### L'idée en une phrase

Un **boîtier** porté par le sportif mesure la météo et allume une couleur (vert / orange / rouge) ;
une **application** suit la sortie, détecte les orages et prévient l'utilisateur et ses **proches** ;
tous passent par un **broker MQTT sécurisé**.

### Les acteurs

```mermaid
flowchart LR
    subgraph Terrain
        B["Boîtier<br/>Arduino UNO R4 WiFi<br/>capteurs + LEDs"]
        P["iPhone du sportif<br/>app Expo"]
    end
    subgraph Mac["Mac (serveur)"]
        BR["Broker Mosquitto sécurisé<br/>port 8884 : boîtiers (mTLS)<br/>port 9443 : apps (WSS)"]
        EN["Service d'enrôlement<br/>8443 HTTPS<br/>8444 page admin"]
    end
    PR["Proche<br/>app ou navigateur"]
    ADM(["Administrateur<br/>(toi)"])

    B -- "1. demande de certificat (HTTPS)" --> EN
    ADM -- "2. approuve l'empreinte" --> EN
    B <-- "3. mesures / commandes (MQTT + mTLS)" --> BR
    P <-- "mesures, alertes, seuils (MQTT sur WSS)" --> BR
    PR -- "lecture du partage (WSS)" --> BR
```

| Acteur | Rôle | Techno |
|---|---|---|
| **Boîtier** | Mesure température, humidité, pression ; calcule la couleur **lui-même** ; obéit aux commandes | Arduino UNO R4 WiFi, C++, mesures simulées en attendant le capteur BME280 |
| **Broker** | Le « bureau de poste » : reçoit et distribue les messages ; **vérifie l'identité** et **les droits** | Mosquitto 2, Docker |
| **Service d'enrôlement** | Délivre les certificats des boîtiers **après approbation humaine** | Python (code du prof) |
| **App du sportif** | Affiche les mesures, suit la sortie (GPS), détecte l'orage, gère le partage | React Native / Expo |
| **Proche** | Suit une personne : statut, retard, position en cas d'alerte | Même app, ou navigateur |

### Les outils de développement (à côté de la chaîne « officielle »)

- **Faux boîtier** (`firmware/simulator`, Node.js) : joue le rôle du boîtier sans matériel.
- **Broker non sécurisé du cours** (lab du prof, hors dépôt, ports 1883 / 9001) : **sans aucune sécurité**, pour tester vite.

### À savoir dire

> « Aucun acteur ne parle directement à un autre : tout passe par le broker. Le boîtier et l'app ne se
> connaissent pas, ils partagent seulement des noms de topics. C'est ce découplage qui permet
> d'ajouter un proche, un service d'historique ou un deuxième boîtier sans rien changer au reste. »

---

## 2. Le contrat MQTT

### Le principe publication / abonnement

Un client **publie** un message sur un **topic** (une adresse comme `devices/box-01/telemetry`).
Le broker le transmet à tous les clients **abonnés** à ce topic.

### Les topics du projet

```
devices/{id}/telemetry          ← boîtier : mesures toutes les 5 s
devices/{id}/status             ← boîtier : en ligne / hors ligne (+ Last Will)
devices/{id}/state              ← boîtier : couleur actuelle et sa cause
devices/{id}/cmd                → boîtier : « passe au rouge pendant 30 min »
devices/{id}/config/thresholds  → boîtier : seuils de l'activité choisie
devices/{id}/alert              ← app : alerte orage
devices/{id}/session            ← app : début / fin de sortie
devices/{id}/position           ← app : point GPS
share/{code}/status             ← app du sportif → proches : résumé de la sortie
share/{code}/alert              ← app du sportif → proches : orage, SOS, « tout va bien »
```

### Deux règles qui expliquent tous les réglages

| Question | Réponse | Réglage |
|---|---|---|
| **Si ce message est perdu, est-ce grave ?** | Mesure, position : non (la suivante arrive vite) | **QoS 0** |
| | Commande, alerte, état, début de sortie : oui | **QoS 1** (+ un identifiant pour ignorer les doublons) |
| **Un client qui se connecte doit-il recevoir tout de suite la dernière valeur ?** | Un **état** (en ligne ? quelle couleur ? quels seuils ?) : oui | **retained** |
| | Un **événement** (mesure, alerte, commande) : non, ce serait trompeur ou dangereux | non retained |

### Le Last Will (le « testament »)

```mermaid
sequenceDiagram
    participant B as Boîtier
    participant M as Broker
    participant A as App
    B->>M: connexion + « si tu me perds, publie {online:false} »
    B->>M: status {online:true} (retained)
    M->>A: status {online:true}
    Note over B: coupure de courant
    Note over M: plus de nouvelles pendant 15 s (keep-alive)
    M->>A: status {online:false} (publié PAR LE BROKER)
```

### À savoir dire

> « Le Last Will est confié au broker **au moment de la connexion**, parce qu'un boîtier en panne ne
> peut plus rien envoyer. C'est le broker qui l'annonce à sa place. »

---

## 3. Le boîtier

### Ce qu'il y a sur la carte

| Composant | Rôle |
|---|---|
| **Renesas RA4M1** | Le processeur qui exécute **notre** firmware (`tracker_box`) |
| **Module ESP32-S3** | La puce **Wi-Fi + TLS** ; elle garde aussi la **clé privée** (« élément sécurisé logiciel ») |
| **Matrice 12 × 8 LEDs** | Affiche l'état : ✓ vert, ! orange, ✕ rouge, … hors ligne, 🔒 enrôlement |

### La boucle du firmware (elle ne doit jamais bloquer)

```mermaid
flowchart TD
    L["loop()"] --> P["1. mqtt.poll()<br/>lire les messages, entretenir la connexion"]
    P --> C{"2. connecté ?"}
    C -- "non" --> W["Wi-Fi → heure → enrôlement → broker<br/>(une tentative toutes les 5 s)"]
    C -- "oui" --> M
    W --> M["3. toutes les 5 s : mesurer,<br/>publier, recalculer la couleur"]
    M --> E["4. la commande reçue a-t-elle expiré ?"]
    E --> D["5. mettre à jour la matrice / les LEDs"]
    D --> K["6. touches n / f / h / s (météo simulée)"]
    K --> L
```

### Comment la couleur est décidée

1. **Calcul local** : chaque mesure est comparée aux **seuils de l'activité** (course, rando, pêche).
   Le niveau est le plus grave des grandeurs. Ce calcul marche **même sans réseau** (D7).
2. **Commande reçue** (ex. alerte orage de l'app) : on affiche le **plus grave** des deux.
   Une commande ne peut donc **jamais** faire passer au vert un boîtier qui voit un danger.
3. Toute commande a une **durée d'expiration** : un ordre « rouge » oublié ne bloque pas le boîtier.

### À savoir dire

> « Le boîtier est autonome : il calcule sa couleur lui-même. L'app peut l'aggraver, jamais l'adoucir. »

---

## 4. L'application

```mermaid
flowchart LR
    subgraph Contextes["Contextes React (état partagé par tous les écrans)"]
        AC["ActivityContext<br/>activité, seuils"]
        MQ["MqttContext<br/>connexion WSS, messages reçus"]
        SE["SessionContext<br/>sortie, GPS"]
        SH["ShareContext<br/>ce que je partage"]
        FO["FollowContext<br/>ceux que je suis"]
    end
    subgraph Invisibles["Composants sans affichage"]
        TS["ThresholdsSync<br/>envoie les seuils au boîtier"]
        SW["StormWatch<br/>détecte l'orage"]
    end
    AC --> MQ --> SE --> SH --> FO
    MQ --> TS
    MQ --> SW
```

### La détection d'orage, pas à pas

1. L'app garde les mesures reçues de la dernière heure.
2. Pendant une sortie, elle **corrige la pression de l'altitude GPS** : une montée de 100 m fait baisser
   la pression d'environ 12 hPa, ce qui ressemblerait à un orage sans correction.
3. Elle calcule la **pente** de la pression (régression linéaire) sur une fenêtre glissante.
4. Si la baisse dépasse le seuil : **alerte** (`alert`) + **commande rouge** au boîtier (`cmd`) +
   **notification** + **écran d'alerte** + **relais aux proches** (`share/{code}/alert`).
5. Pas de nouvelle alerte pendant 10 min (sinon une alerte toutes les 5 s).

### Le suivi par les proches

- Le sportif a un **code de partage** aléatoire ; le proche le saisit ou ouvre le **lien de suivi**.
- Le proche ne lit qu'un **résumé** (`share/…`), jamais les données brutes du boîtier.
- Le **retard** est calculé **chez le proche** : il est détecté même si le téléphone du sportif est éteint.
- La position n'est partagée que selon le choix du sportif : jamais / en cas d'alerte (défaut) / toujours.

---

## 5. La sécurité : les notions de base

### Le problème de départ

Le broker du début (`backend/`) est **ouvert** : pas de mot de passe, pas de chiffrement.

| Attaque possible | Exemple concret dans notre projet |
|---|---|
| **Écouter** | Lire la position GPS ou le SOS de quelqu'un sur le réseau de la salle |
| **Usurper** | Se connecter en tant que `box-01` et publier de fausses mesures |
| **Falsifier un ordre** | Envoyer « vert » au boîtier pendant un orage, ou des seuils absurdes |
| **Déborder de son rôle** | Un proche qui pilote le boîtier, un boîtier qui écrit pour un autre |

### Trois mécanismes qui répondent à ces attaques

| Mécanisme | Répond à | Comment |
|---|---|---|
| **Chiffrement (TLS)** | l'écoute | Les messages sont illisibles sans la clé de session |
| **Authentification** (certificat ou mot de passe) | l'usurpation | Le broker sait **qui** est connecté |
| **Autorisation (ACL)** | le débordement | Le broker sait **ce que chacun a le droit de faire** |

### Clé privée, clé publique, signature

Une **paire de clés** va ensemble :

- la **clé privée** reste **secrète**, chez son propriétaire, et ne doit jamais sortir ;
- la **clé publique** se donne à tout le monde.

Ce que la clé **privée signe**, la clé **publique permet de le vérifier**. Une signature prouve donc :
« ce message vient bien du détenteur de la clé privée et n'a pas été modifié ».

> Image pour l'oral : la clé privée est un **tampon** que tu es seul à avoir ; la clé publique est le
> **modèle** du tampon que tout le monde peut consulter pour vérifier que l'empreinte est authentique.

### Certificat et autorité de certification (CA)

Une clé publique seule ne dit pas **à qui** elle appartient. Un **certificat**, c'est :

```
┌──────────────────────────────────────────┐
│ CERTIFICAT                               │
│  Nom (CN)        : box-01                │
│  Clé publique    : 04 6a 1f …            │
│  Valable du … au … (8 heures)            │
│  Usage           : authentifier un client│
│  ─────────────────────────────────────── │
│  Signé par la CA : m2dfs-…-lab-ca        │
└──────────────────────────────────────────┘
```

La **CA** (autorité de certification) est le « tampon officiel » du système. Tout le monde fait
confiance à la CA ; donc tout le monde fait confiance aux certificats qu'elle a signés.

```mermaid
flowchart TD
    CA["CA du lab<br/>(clé privée : ca.key, gardée sur le Mac)"]
    CA -- signe --> S["Certificat du broker<br/>(prouve : « je suis bien le broker »)"]
    CA -- signe --> E["Certificat du service d'enrôlement"]
    CA -- signe --> A["Certificat « app » du lab"]
    CA -- "signe après approbation" --> D["Certificat du boîtier box-01<br/>(court : 8 h)"]
```

### À savoir dire

> « Le chiffrement empêche d'écouter, l'authentification empêche d'usurper, l'ACL empêche de déborder.
> Il faut les trois. »

---

## 6. TLS et mTLS

### TLS « classique » (comme le cadenas HTTPS)

Seul le **serveur** prouve son identité. Le client vérifie que le certificat du serveur :
1. est **signé par une CA de confiance** ;
2. porte **le bon nom** (celui auquel on se connecte) ;
3. est **en cours de validité** (d'où le besoin d'une **heure juste** sur le boîtier).

Ensuite, la connexion est **chiffrée**.

### mTLS (*mutual TLS*)

Les **deux** prouvent leur identité : le client présente **aussi** un certificat.

```mermaid
sequenceDiagram
    participant B as Boîtier
    participant M as Broker (port 8884)
    B->>M: Bonjour (TLS)
    M->>B: Voici mon certificat (signé par la CA)
    Note over B: Vérifie : signé par la CA épinglée ?<br/>bon nom ? pas expiré ?
    M->>B: Montre-moi ton certificat (require_certificate)
    B->>M: Certificat de box-01 + preuve de possession de la clé privée
    Note over M: Vérifie : signé par la CA ? pas expiré ?<br/>identité = CN = « box-01 »
    Note over B,M: Connexion chiffrée, chacun sait qui est l'autre
    B->>M: CONNECT MQTT (aucun mot de passe : le certificat suffit)
```

Le broker utilise le **nom du certificat** comme identifiant (`use_identity_as_username`) : c'est ce
nom qui sert ensuite pour les **ACL**.

### Pourquoi mTLS pour les boîtiers ?

- Pas de mot de passe stocké dans le firmware (un firmware peut être lu ou copié).
- La clé privée **ne sort jamais** de la puce : on ne peut pas la « recopier » par le réseau.
- Un certificat a une **date de fin** et peut être **révoqué**.

### À savoir dire

> « En TLS, le boîtier vérifie le broker. En mTLS, le broker vérifie aussi le boîtier. Le mot de passe
> du boîtier, c'est sa clé privée, et elle ne quitte jamais la puce. »

---

## 7. L'enrôlement par CSR (le cœur du lab du prof)

### La question à résoudre

Comment un boîtier **neuf**, qui n'a encore **aucun certificat**, en obtient-il un, **sans** qu'un
intrus puisse en obtenir un à sa place ?

### Le déroulé complet

```mermaid
sequenceDiagram
    autonumber
    participant B as Boîtier (puce ESP32-S3)
    participant S as Service d'enrôlement (8443)
    participant A as Administrateur (page admin 8444)
    participant M as Broker (8884)

    Note over B: Génère une paire de clés P-256<br/>DANS l'élément sécurisé
    Note over B: Calcule l'empreinte = SHA-256(clé publique)<br/>et l'affiche sur le moniteur série
    B->>S: HTTPS : nom « box-01 » + CSR (clé publique signée)
    Note over B,S: Le boîtier vérifie le service grâce<br/>à la CA épinglée (ca_pin.h)
    S-->>B: 202 « en attente » + empreinte calculée côté serveur
    loop toutes les 5 s
        B->>S: GET /v1/enroll/<empreinte> : approuvé ?
    end
    A->>S: Compare l'empreinte de la page avec celle du boîtier, puis APPROUVE
    Note over S: Signe un certificat court (8 h)<br/>CN = nom approuvé (pas celui du CSR)
    S->>M: Écrit l'ACL de box-01 + recharge (SIGHUP)
    S-->>B: Certificat + CA + adresse du broker + topics
    B->>M: Connexion mTLS avec le certificat
    Note over M: Identité box-01 → droits de l'ACL
```

### Pourquoi chaque étape (ce que le prof attend)

| Étape | Pourquoi |
|---|---|
| La clé **naît dans le boîtier** | Personne d'autre ne la connaît, même pas le serveur. Le code du firmware peut être public : il ne contient **aucun secret** |
| Le boîtier envoie un **CSR** (demande signée) | Le CSR prouve que le demandeur **possède** la clé privée de la clé publique qu'il présente |
| La **CA est épinglée** dans le firmware | Le boîtier n'envoie sa demande qu'au **vrai** service, pas à un faux serveur |
| Le **nom du CSR est ignoré** | Le nom final est celui **approuvé par l'humain**. Un appareil ne peut pas s'attribuer l'identité d'un autre |
| **L'empreinte est comparée à l'œil** | C'est la seule étape qui prouve que la demande vient de **cet** appareil physique (voir ci-dessous) |
| Certificat **court** (8 h, 48 h max) | Un certificat volé ne sert pas longtemps |
| **Révocation** par l'ACL | Même avec un certificat encore valide, un boîtier révoqué ne peut plus rien publier |

### Pourquoi comparer l'empreinte ? Le scénario de l'intrus

```mermaid
sequenceDiagram
    participant I as Intrus
    participant S as Service d'enrôlement
    participant A as Administrateur
    participant B as Vrai boîtier
    I->>S: nom « box-01 » + CSR de SA clé (empreinte 9f3a…)
    B->>S: nom « box-01 » + CSR de sa clé (empreinte 063e…)
    Note over S: Une seule demande par nom :<br/>la seconde est refusée (409)
    A->>S: Lit 9f3a… sur la page
    A->>B: Lit 063e… sur le moniteur série du boîtier
    Note over A: Les empreintes ne correspondent pas :<br/>il REFUSE. L'intrus n'obtient rien.
```

Le **nom** se recopie facilement ; l'**empreinte** dépend de la clé privée, que l'intrus n'a pas. La
comparaison passe par un **autre canal** que le réseau (tes yeux, l'écran du boîtier) : c'est une
vérification **hors bande**.

### L'empreinte, concrètement

```
empreinte = SHA-256( clé publique au format SubjectPublicKeyInfo )
          = 063e6054a81c6907 b4009aed758c69d7 5670de198383a8a8 3dc3ef5412698b19
```

64 caractères hexadécimaux, affichés en 4 blocs pour comparer facilement.

### L'élément sécurisé de la UNO R4 (et sa limite)

- La clé est générée et utilisée **par le module ESP32-S3** ; le processeur principal (notre code)
  ne la voit **jamais**. Pour signer, il **demande** à la puce de signer.
- **Limite** (notée par le prof lui-même) : c'est un élément sécurisé **logiciel**. La clé est stockée
  **en clair** dans la mémoire flash du module. Un firmware modifié ou un accès physique peut la lire.
  Un vrai élément sécurisé matériel (ex. puce ATECC608) l'empêcherait.
- La protection repose donc sur : **l'approbation humaine**, la **durée courte** du certificat et la
  **révocation**.

### À savoir dire

> « L'enrôlement résout le problème de l'œuf et de la poule : un boîtier neuf n'a pas de certificat.
> Il fabrique sa clé, demande un certificat, et c'est un humain qui valide, en comparant une empreinte
> que seul le vrai boîtier peut afficher. »

---

## 8. Les ACL : qui a le droit de faire quoi

**ACL** = *Access Control List*. Règle d'or : **tout est interdit par défaut** ; on n'ajoute que le
strict nécessaire (principe du **moindre privilège**).

### Les droits par identité

| Identité | Comment elle prouve qui elle est | Lit | Écrit |
|---|---|---|---|
| **box-01** (boîtier) | Certificat (mTLS, port 8884) | `devices/box-01/cmd`, `config/thresholds` | `devices/box-01/telemetry`, `status`, `state` |
| **app** (outil du lab) | Certificat (mTLS, port 8884) | `devices/#` | `cmd`, `config/thresholds`, `alert`, `session`, `position` de tous les boîtiers ; `share/#` |
| **mze** (sportif) | Mot de passe (WSS, port 9443) | `devices/box-01/#`, `share/#` | `cmd`, `config/thresholds`, `alert`, `session`, `position` **de box-01 seulement** ; `share/#` |
| **proche** | Mot de passe (WSS, port 9443) | `share/#` | **rien** |

### Ce qui a été vérifié par des tests (`acl_check.py`, `app_access_check.py`)

| Tentative | Résultat |
|---|---|
| Le boîtier publie ses mesures et son état | ✅ autorisé |
| Le boîtier s'impose ses propres seuils | ⛔ refusé |
| Le boîtier écrit pour un autre boîtier | ⛔ refusé |
| Le sportif commande **son** boîtier | ✅ autorisé |
| Le sportif commande **un autre** boîtier | ⛔ refusé |
| Le sportif se fait passer pour le boîtier (publie `state`) | ⛔ refusé |
| Le proche voit les données du boîtier | ⛔ non |
| Le proche publie quoi que ce soit | ⛔ refusé |
| Un mauvais mot de passe | ⛔ refusé |

### La révocation

```mermaid
flowchart LR
    R["enroll.py revoke box-01"] --> A["ACL réécrite<br/>sans les lignes de box-01"]
    A --> H["Broker rechargé (SIGHUP)<br/>sans couper les autres"]
    H --> X["box-01 : certificat encore valide<br/>MAIS plus aucun droit"]
```

### À savoir dire

> « L'authentification dit qui tu es ; l'ACL dit ce que tu as le droit de faire. Un certificat valide
> ne suffit pas : sans ligne dans l'ACL, le broker refuse. »

---

## 9. L'accès des applications (WSS)

### Le problème

Le broker du lab n'accepte que des **boîtiers en mTLS sur TCP**. Or une app React Native :
- ne sait pas ouvrir une connexion **TCP brute** (seulement HTTP et WebSocket) ;
- ne sait pas présenter un **certificat client** sur un WebSocket.

### La solution : un second port sur le même broker

```mermaid
flowchart LR
    B["Boîtier"] -- "MQTT + mTLS<br/>port 8884" --> L1
    P["iPhone"] -- "MQTT sur WebSocket chiffré<br/>identifiant + mot de passe<br/>port 9443" --> L2
    subgraph Broker["UN SEUL broker Mosquitto (per_listener_settings)"]
        L1["listener 8883<br/>certificat obligatoire<br/>ACL : acl"]
        L2["listener 9443<br/>mot de passe obligatoire<br/>ACL : acl-app"]
        L1 <--> T(("topics<br/>partagés"))
        L2 <--> T
    end
```

Les deux portes mènent au **même** broker : un message publié par le boîtier d'un côté est reçu par
l'app de l'autre. Chaque porte a **sa** façon de vérifier l'identité et **ses** règles.

### Les choix de sécurité côté app

| Point | Choix | Pourquoi |
|---|---|---|
| Mot de passe dans le broker | **Haché** (`mosquitto_passwd`), fichier `passwd` jamais versionné | Une fuite du fichier ne donne pas les mots de passe |
| Mot de passe sur le téléphone | **Trousseau iOS** (`expo-secure-store`) | Stockage chiffré par le système, jamais dans le code |
| Mot de passe en transit | Dans la connexion **WSS** (TLS) | Illisible sur le réseau |
| Mot de passe refusé | L'app **arrête** de réessayer | Pas de martèlement du broker |

### La confiance du téléphone envers la CA du lab

Le certificat du broker est signé par **notre** CA, que l'iPhone ne connaît pas. On a donc :
1. téléchargé `ca.crt` (le certificat **public**, pas la clé) dans Safari ;
2. installé le profil ;
3. activé la **confiance totale** (Réglages > Général > Informations > Réglages des certificats) ;
4. **contrôlé l'empreinte** (`26 C5 64 E8 4B EE…`) : même réflexe que pour le boîtier.

⚠️ Une CA de confiance sur un téléphone peut signer un certificat pour **n'importe quel site**. Il faut
donc garder `ca.key` protégée et **retirer le profil** après le projet.

---

## 9 bis. L'historique : InfluxDB et Grafana

### Le principe : un abonné de plus

```mermaid
flowchart LR
    B["Boîtier"] -- "mTLS" --> M["Broker sécurisé"]
    M -- "WSS (direct)" --> A["App"]
    M -- "mTLS, lecture seule" --> H["historian.py"]
    H --> I[("InfluxDB<br/>meteo : 30 j<br/>positions : 7 j")]
    I --> G["Grafana<br/>tableaux de bord"]
```

`historian.py` s'abonne aux topics des boîtiers, comme l'app, et **recopie** chaque message dans
InfluxDB. La base est **à côté** du flux en direct, pas sur son chemin : si elle tombe, le boîtier et
l'app continuent de fonctionner.

### Le vocabulaire d'InfluxDB

| Notion | Équivalent SQL | Exemple chez nous |
|---|---|---|
| **bucket** | base, avec une durée de conservation | `meteo` (30 j), `positions` (7 j) |
| **measurement** | table | `telemetry`, `alerts`, `sessions` |
| **tag** | colonne **indexée**, pour filtrer | `device=box-01`, `level=red` |
| **field** | valeur mesurée | `temp_c=21.4`, `lat=48.85` |
| **time** | horodatage, clé de chaque ligne | `ts` du message, en secondes |

Règle : un **tag** doit avoir **peu de valeurs différentes**. Un identifiant de sortie, nouveau à chaque
fois, est donc un **field** : en tag, il ferait grossir l'index sans fin.

### La sécurité, appliquée au nouveau service

- **Authentification :** identité dédiée `historian`, certificat signé par la CA du lab (mTLS), comme
  un boîtier. Elle vérifie aussi le broker (CA **et** nom).
- **Autorisation :** ACL `topic read devices/#` **seulement**. Il ne peut ni commander un boîtier ni
  publier une alerte : vérifié, ses publications sont refusées.
- **Secrets :** token InfluxDB et mots de passe dans `.env`, jamais versionné.
- **Exposition :** InfluxDB et Grafana écoutent sur `127.0.0.1`, pas sur le Wi-Fi.
- **Minimisation (RGPD) :** les positions GPS sont gardées **7 jours** ; les messages aux proches
  (`share/…`) ne sont pas enregistrés du tout.

### L'onglet Historique de l'app

L'app ne lit **pas** InfluxDB directement : il faudrait mettre le token de la base dans l'app, et
n'importe qui pourrait l'en extraire. Elle passe par une petite **API en lecture seule** (`api.py`) :

```mermaid
sequenceDiagram
    participant A as App (onglet Historique)
    participant P as api.py (HTTPS 8445)
    participant I as InfluxDB
    A->>P: GET /v1/sessions + compte mze (dans la connexion chiffrée)
    Note over P: Mot de passe vérifié dans passwd (haché)<br/>Droits lus dans acl-app : mze → box-01
    P->>I: résumés des sorties de box-01 (token gardé sur le serveur)
    I-->>P: résumés
    P-->>A: liste des sorties
```

Même compte, mêmes droits que le broker : il n'y a qu'**une** liste de comptes et **une** liste de
droits à tenir à jour. En touchant une sortie, l'app demande son **détail** (`/v1/sessions/<id>`) :
trace GPS, courbes, alertes. Une sortie d'un autre compte répond « introuvable », comme une sortie
qui n'existe pas : l'API ne révèle même pas son existence. Les résumés sont calculés à la fin de chaque sortie et gardés 30 jours, alors
que les positions disparaissent au bout de 7 jours : **on garde le chiffre, pas la trace**.

### À savoir dire

> « Le stockage est un abonné en lecture seule, à côté du direct. Il a sa propre identité et ne peut
> rien publier. Les mesures sont gardées 30 jours, les positions 7 jours seulement, et ce qui concerne
> les proches n'est pas enregistré. »

---

## 10. Ce qu'on a repris du prof, ce qu'on a adapté

Le lab vient du dépôt `noematic-eu/secured-mqtt-lab` (auteur : Baptiste Boussemart). Il est dans
`backend/secure/`, chaque adaptation est marquée `[Tracker Météo]`.

| Élément | Lab du prof | Notre version |
|---|---|---|
| Broker mTLS, ACL « tout interdit par défaut » | ✅ repris tel quel | inchangé |
| Service d'enrôlement, page admin, empreinte | ✅ repris | ACL **étendue** à notre contrat (`state`, `config/thresholds`, `alert`, `session`, `position`, `share/#`) |
| Préfixe des topics | `devices/<nom>/…` | **adopté** : tout notre contrat est passé de `tracker/` à `devices/` |
| Certificats du serveur | nom `play.why.noematic.eu` | option `EXTRA_SAN` : ajoute l'**IP du Mac**, en `IP:` **et** `DNS:` |
| Sketch UNO R4 | clé **nouvelle à chaque démarrage** (réapprobation après une coupure) | clé **conservée** : après une coupure, le service rend le certificat déjà approuvé |
| Bibliothèque MQTT du boîtier | `PubSubClient` | `ArduinoMqttClient` (notre firmware) |
| Accès des apps | identité `app` par certificat | **port WSS 9443**, mot de passe, ACL **par rôle** (sportif, proche) |
| Tests | `flux.py`, `self_check.py` | + `acl_check.py`, `app_access_check.py` |

---

## 11. Les pièges rencontrés

Ces pièges sont de **bons exemples pour l'oral** : ils montrent que la sécurité **refuse** quand quelque
chose ne va pas, ce qui est le comportement voulu.

| Symptôme | Cause | Leçon |
|---|---|---|
| Le boîtier « refuse le certificat » du service | Sa bibliothèque TLS compare l'adresse comme un **nom** ; l'IP n'était dans le certificat qu'en `IP:` | Mettre l'IP en `IP:` **et** `DNS:`. Le boîtier préfère refuser plutôt que parler à un serveur qu'il ne peut pas vérifier |
| « Service injoignable » | Le Mac s'était **reconnecté seul** au Wi-Fi de l'école | Boîtier et Mac sur le **même réseau** ; désactiver la connexion automatique |
| Heure à 0, aucune connexion TLS | L'heure réseau met quelques secondes à arriver | Sans heure juste, **impossible** de vérifier la validité d'un certificat |
| LED qui clignote, fausses alertes | Deux boîtiers avec le **même identifiant** | Le broker les éjecte à tour de rôle ; détection ajoutée au faux boîtier et au firmware |
| « bad CPU type » à la compilation | Outils Arduino pour processeur Intel | Installer **Rosetta 2** sur Mac Apple Silicon |
| Pas de profil sur l'iPhone via AirDrop | iOS range le fichier dans **Fichiers** | Télécharger le certificat depuis **Safari** |

---

## 12. Limites assumées

Les citer montre qu'on a **compris** le système, pas seulement suivi un tutoriel.

1. **Clé du boîtier en clair dans la flash** du module (élément sécurisé logiciel). Parade : puce sécurisée matérielle.
2. **Page admin en HTTP** : le jeton admin circule en clair sur le réseau local. Parade : HTTPS sur la page admin.
3. **CA du lab installée sur le téléphone** : elle pourrait signer n'importe quel site. Parade : la retirer après le projet, ou un certificat reconnu publiquement.
4. **Un proche peut lire tous les partages** (`share/#`) : l'ACL ne sait pas limiter un compte aux codes qu'il connaît. Parade : droits par utilisateur (plugin de sécurité dynamique de Mosquitto).
5. **Certificat court sans renouvellement automatique** : après 8 h, révoquer puis réapprouver.
6. **Comptes créés à la main** par l'administrateur.
7. **Pas de push serveur** : les alertes viennent de l'app. Écran éteint, elle reste active pendant une sortie (D36) ; si iOS la tue, une notification prévient que la surveillance s'est arrêtée.
8. Le **broker de développement** (`backend/`) reste **sans sécurité** : outil de test, jamais pour la démo finale.

---

## 13. Préparer l'oral : questions probables

**« Pourquoi ne pas mettre un mot de passe dans le firmware du boîtier ? »**
Un firmware se lit et se copie ; tous les boîtiers auraient le même secret. Avec l'enrôlement, chaque
boîtier a **sa propre clé**, née dans la puce, et un certificat **révocable** individuellement.

**« Qu'est-ce qui empêche quelqu'un d'obtenir un certificat au nom de box-01 ? »**
L'approbation humaine : l'administrateur compare l'empreinte affichée par le **vrai** boîtier. Un intrus
ne peut pas produire la même empreinte sans la clé privée du boîtier.

**« Et si on vole le boîtier ? »**
On **révoque** son identité : l'ACL est retirée, il ne peut plus rien publier, même avec un certificat
encore valide. Et le certificat expire de toute façon en quelques heures.

**« Quelle différence entre authentification et autorisation ? »**
Authentification : **qui es-tu ?** (certificat, mot de passe). Autorisation : **qu'as-tu le droit de
faire ?** (ACL).

**« Pourquoi deux ports sur le broker ? »**
Les boîtiers et les apps n'ont pas les mêmes capacités : le boîtier sait faire du mTLS en TCP, l'app
seulement du WebSocket avec mot de passe. Chaque port a sa méthode d'authentification et ses règles.

**« Pourquoi le boîtier a-t-il besoin de l'heure ? »**
Pour vérifier qu'un certificat est **en cours de validité**. Sans heure, il refuse toute connexion TLS.

**« Que se passe-t-il si le réseau tombe ? »**
Le boîtier continue de mesurer et d'afficher sa couleur (calcul local). Le broker publie son Last Will
(« hors ligne ») ; le proche voit « pas de nouvelles depuis… », et le retard est détecté chez lui.

**« Qu'avez-vous apporté par rapport au lab du prof ? »**
L'adaptation à un vrai contrat applicatif (ACL étendue), la **clé conservée** au redémarrage, l'accès
**WSS par rôle** pour les apps, les tests de droits, et le passage du lab en réseau local (IP dans les
certificats).

**« Pourquoi InfluxDB et pas une base SQL classique ? »**
Nos données sont des mesures datées, écrites toutes les 5 s. InfluxDB est fait pour ça : durée de
conservation par bucket, agrégations dans le temps (moyenne sur 5 min, tendance de pression) en une
ligne de requête.

**« Si la base tombe, que se passe-t-il ? »**
Rien pour l'utilisateur : la base est à côté du flux en direct. On perd seulement l'historique pendant
la panne.

### Le pitch sécurité en 1 minute

> « Chaque boîtier fabrique sa propre clé dans sa puce Wi-Fi et demande un certificat. Un humain
> l'approuve en comparant une empreinte que seul ce boîtier peut afficher. Le boîtier se connecte
> ensuite en mTLS : le broker sait qui il est sans aucun mot de passe. Les apps passent par un autre
> port, en WebSocket chiffré avec un compte, et le mot de passe est rangé dans le trousseau du
> téléphone. Enfin, le broker applique des droits par identité, tout est interdit par défaut : le
> boîtier n'écrit que ses topics, le sportif ne pilote que son boîtier, le proche ne fait que lire le
> partage. On a vérifié chaque droit par des tests, et on assume des limites claires, comme la clé
> stockée en clair dans la flash du module. »

**« Que se passe-t-il si iOS tue l'application ? »**
D'abord j'évite que ça arrive : pendant une sortie, un module Swift suit la position en arrière-plan,
et iOS laisse alors tourner l'app. Si elle meurt quand même, elle ne peut plus rien dire. J'ai donc
confié un message à iOS **à l'avance** : « ta sortie n'est plus surveillée », prévu dans 2 minutes, et
repoussé toutes les 30 secondes tant que l'app vit. C'est le même principe que le **Last Will** du
boîtier. En rouvrant l'app, la sortie reprend, et l'écran dit combien de temps elle n'a pas surveillé.

**« Pourquoi du Swift, et pas tout en JavaScript ? »**
Parce que le JavaScript est justement ce qu'iOS arrête. Le module est petit et ne fait que ce que le
JavaScript ne peut pas faire ; la logique (orage, trace, partage) reste commune et testée.

---

## 14. Glossaire

| Terme | Définition courte |
|---|---|
| **ACL** | Liste des droits : quelle identité peut lire ou écrire quel topic |
| **Broker** | Serveur MQTT qui distribue les messages |
| **CA** | Autorité de certification : signe les certificats ; tout le monde lui fait confiance |
| **Certificat** | Clé publique + nom + dates, signés par une CA |
| **CN** | *Common Name* : le nom inscrit dans le certificat (ici, l'identité du boîtier) |
| **CSR** | Demande de certificat, signée avec la clé privée du demandeur |
| **Empreinte** | SHA-256 de la clé publique : un résumé unique, facile à comparer |
| **Élément sécurisé** | Zone qui garde une clé privée et signe sans la révéler (ici logiciel, dans l'ESP32-S3) |
| **Bucket** | Base InfluxDB avec sa durée de conservation |
| **InfluxDB** | Base de séries temporelles (mesures datées) |
| **Grafana** | Outil de tableaux de bord qui interroge InfluxDB |
| **Flux** | Langage de requête d'InfluxDB 2 |
| **Last Will** | Message confié au broker à la connexion, publié par lui si le client disparaît |
| **mTLS** | TLS où le client présente aussi un certificat |
| **P-256** | Courbe elliptique utilisée pour la paire de clés du boîtier |
| **QoS** | Niveau de garantie de livraison MQTT (0 : au plus une fois, 1 : au moins une fois) |
| **Retained** | Message gardé par le broker et envoyé à tout nouvel abonné |
| **Révocation** | Retrait des droits d'une identité avant l'expiration de son certificat |
| **SAN** | *Subject Alternative Name* : les noms et adresses pour lesquels un certificat est valable |
| **SIGHUP** | Signal qui demande au broker de relire ses fichiers (ACL) sans couper les connexions |
| **TLS** | Protocole qui chiffre une connexion et authentifie le serveur |
| **WSS** | WebSocket chiffré par TLS (le « https » des WebSockets) |
