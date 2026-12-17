# Dossier sécurité et RGPD

Ce dossier décrit **ce qu'on protège**, **contre quoi**, **comment**, ce qui a été **vérifié**, et les
**limites** assumées. Les explications pédagogiques (TLS, CSR, empreinte…) sont dans
[`explications.md`](explications.md) ; les choix détaillés dans [`decisions.md`](decisions.md)
(D22 à D29 pour la sécurité et l'historique).

## Sommaire

1. [Périmètre](#1-périmètre)
2. [Inventaire des données](#2-inventaire-des-données)
3. [Analyse des risques](#3-analyse-des-risques)
4. [Mesures en place](#4-mesures-en-place)
5. [Vérifications effectuées](#5-vérifications-effectuées)
6. [RGPD](#6-rgpd)
7. [Procédures](#7-procédures)
8. [Limites et améliorations](#8-limites-et-améliorations)
9. [Situation par rapport à la norme ETSI EN 303 645](#9-situation-par-rapport-à-la-norme-etsi-en-303-645)

---

## 1. Périmètre

> **Depuis le 14/12/2026, le back-end est en ligne sur un VPS (D35).** Le schéma ci-dessous décrit
> l'installation du Mac, gardée en secours. Sur le VPS, les rôles sont les mêmes, avec ces différences :
>
> | Port public du VPS | Usage | Protection |
> |---|---|---|
> | 443 | app, API, page de suivi | certificat Let's Encrypt ; compte et mot de passe |
> | 443 (`/v1/enroll`) | enrôlement des boîtiers | noms de boîtiers limités, approbation humaine |
> | 80 | broker, boîtiers (MQTT sur TLS) | mTLS, CA réservée au VPS |
> | 22 | administration | clé SSH seulement, fail2ban |
>
> L'hébergeur bloque tous les autres ports, d'où l'enrôlement derrière Caddy et le broker sur le 80 (D37).
>
> Grafana, InfluxDB et la page admin ne sont joignables que par tunnel SSH.

```mermaid
flowchart LR
    subgraph Terrain
        B["Boîtier<br/>UNO R4 WiFi"]
        P["iPhone du sportif"]
        PR["Proche<br/>app ou navigateur"]
    end
    subgraph Mac["Mac (serveur du projet)"]
        BR["Broker Mosquitto<br/>8884 mTLS · 9443 WSS"]
        EN["Enrôlement<br/>8443 HTTPS · 8444 admin"]
        H["historian.py"]
        I[("InfluxDB")]
        G["Grafana"]
        API["api.py<br/>8445 HTTPS"]
    end
    B -- "mTLS" --> BR
    B -- "HTTPS (CSR)" --> EN
    P -- "WSS + compte" --> BR
    PR -- "WSS + compte" --> BR
    BR -- "mTLS, lecture seule" --> H --> I
    I --> G
    I --> API
    P -- "HTTPS + compte" --> API
```

| Composant | Exposé sur | Rôle |
|---|---|---|
| Broker sécurisé | réseau local (8884, 9443) | distribue tous les messages, vérifie identité et droits |
| Service d'enrôlement | réseau local (8443 HTTPS, 8444 page admin) | délivre les certificats des boîtiers après approbation humaine |
| InfluxDB, Grafana | **le Mac seulement** (`127.0.0.1`) | stockage et tableaux de bord |
| `historian.py` | aucun port (client du broker) | enregistre l'historique |
| API Historique | réseau local (8445 HTTPS) | sert l'historique à l'app |

Hors périmètre : le broker **non sécurisé du cours** (lab du prof, hors dépôt, ports 1883 / 9001), volontairement sans
sécurité, réservé aux tests sans matériel. Il n'est **jamais** utilisé pour la démo.

---

## 2. Inventaire des données

| Donnée | Personnelle ? | Où | Qui y accède | Durée |
|---|---|---|---|---|
| Mesures météo (température, humidité, pression) | non | broker (direct), InfluxDB `meteo` | sportif ; administrateur (Grafana) | 30 jours |
| Couleur des LEDs, alertes, commandes | indirectement (activité) | broker, InfluxDB `meteo` | sportif ; administrateur | 30 jours |
| Début et fin de sortie (heure, activité, point de départ et d'arrivée) | **oui** | broker, InfluxDB `meteo` | sportif ; administrateur | 30 jours |
| **Trace GPS** | **oui, sensible** (localisation) | broker, InfluxDB `positions` | sportif ; administrateur | **7 jours** |
| Résumé de sortie (durée, distance, température, niveau) | oui | InfluxDB `meteo` | sportif (onglet Historique) | 30 jours |
| Position de la **maison** | **oui, sensible** | **le téléphone seulement** | personne d'autre | jusqu'à effacement par l'utilisateur |
| Partage avec les proches (prénom, statut, distance à la maison, position selon le réglage) | **oui** | broker uniquement (`share/…`) | les proches qui ont le code | **non enregistré** ; effacé au redémarrage du broker |
| Compte de l'app (identifiant, mot de passe) | oui | trousseau du téléphone ; broker (**haché**) | l'utilisateur | jusqu'à suppression du compte |
| Clés privées (CA, broker, boîtier, historian) | secret technique | Mac (`tls/private`), puce du boîtier | administrateur | durée du projet |

La **maison n'est jamais publiée** : les proches ne voient que la distance et le temps estimé jusqu'à
elle (D14, D16).

---

## 3. Analyse des risques

Gravité : **impact** (que se passe-t-il ?) × **vraisemblance** (dans notre contexte : réseau local,
démo en salle, données d'une personne).

| # | Menace | Exemple | Impact | Parade | État |
|---|---|---|---|---|---|
| R1 | **Écoute** du réseau | lire la position ou un SOS sur le Wi-Fi de la salle | élevé (vie privée) | TLS partout : mTLS, WSS, HTTPS | ✅ |
| R2 | **Usurpation d'un boîtier** | publier de fausses mesures au nom de `box-01` | élevé (fausses alertes ou alertes manquées) | mTLS, enrôlement avec **approbation humaine** de l'empreinte | ✅ |
| R3 | **Faux serveur** | un faux service d'enrôlement récupère les demandes | moyen | CA **épinglée** dans le firmware ; vérification du nom du serveur | ✅ |
| R4 | **Commande malveillante** | passer le boîtier au vert pendant un orage | **critique** (sécurité physique) | ACL ; une commande ne peut **jamais adoucir** le calcul du boîtier ; un orange ne remplace pas un rouge actif ; toute commande **expire** | ✅ |
| R5 | **Débordement de rôle** | un proche pilote le boîtier ; un boîtier écrit pour un autre | élevé | ACL **tout interdit par défaut**, droits par identité | ✅ |
| R6 | **Vol du boîtier** | utiliser son certificat ailleurs | moyen | certificat **court** (8 h, 48 h max) ; **révocation** immédiate par l'ACL | ✅ |
| R7 | **Vol de la clé du boîtier** | lire la flash du module Wi-Fi | moyen | clé dans l'élément sécurisé **logiciel** ; certificat court + révocation | ⚠️ limite (L1) |
| R8 | **Force brute** sur un mot de passe | essayer des milliers de mots de passe | moyen | mots de passe hachés (PBKDF2-SHA512) ; l'app cesse de réessayer ; l'API bloque après 5 échecs | ⚠️ partiel (L5) |
| R9 | **Fuite du token de la base** | l'extraire de l'app et lire ou effacer toute la base | élevé | le token **ne quitte pas le serveur** ; l'app passe par une API en lecture seule | ✅ |
| R10 | **Lecture de l'historique d'un autre** | demander la sortie d'un autre compte à l'API | élevé | mêmes droits que le broker ; réponse « introuvable », identique à une sortie inexistante | ✅ |
| R11 | **Injection** dans les requêtes | un identifiant de sortie piégé | élevé | identifiants validés par expression régulière avant toute requête | ✅ |
| R12 | **Message mal formé** | JSON invalide ou valeurs absurdes | moyen (plantage, fausse alerte) | validation à la réception (firmware, `validate.ts`, `historian.py`) ; message ignoré | ✅ |
| R13 | **Rejeu** d'une vieille commande | rejouer « rouge » pour paniquer | faible | commandes non `retained`, identifiant unique (doublons ignorés), expiration | ✅ |
| R14 | **Panne** du réseau ou du serveur | le sportif n'est plus prévenu | **critique** | le boîtier calcule sa couleur **seul** ; Last Will ; le retard est calculé **chez le proche** ; la base est à côté du flux direct | ✅ |
| R15 | **Fuite de secrets** dans le dépôt Git | clé privée ou mot de passe publié | élevé | `.gitignore` sur tous les secrets ; `.env` ; vérification avant chaque commit | ✅ |
| R16 | **Suivi abusif** par un proche | continuer à suivre après une séparation | moyen (vie privée) | le sportif **régénère son code** : l'ancien lien n'affiche plus rien | ✅ |
| R17 | **Énumération des partages** | un compte « proche » s'abonne à `share/#` | moyen | code de partage aléatoire de 8 caractères | ⚠️ limite (L4) |
| R18 | **Harcèlement par demandes de position** | un proche insiste pour voir la position | moyen (vie privée, pression) | le sportif décide ; une demande à la fois ; demandes ignorées 10 min après un refus ; accord limité à une sortie et révocable | ✅ |
| R19 | **Fausse demande ou fausse réponse** | un proche se fait passer pour le sportif et « accepte » à sa place | élevé | ACL : un proche ne peut écrire que `request`, jamais `answer` ni `status` ; vérifié | ✅ |

---

## 4. Mesures en place

### 4.1 Transport : tout est chiffré

| Lien | Protocole | Qui prouve son identité |
|---|---|---|
| Boîtier → broker | MQTT sur **TLS mutuel** (8884) | le broker **et** le boîtier (certificats) |
| Boîtier → enrôlement | **HTTPS** (8443), CA épinglée | le service |
| App → broker | MQTT sur **WebSocket TLS** (9443) | le broker (certificat) ; l'app (compte) |
| App → API Historique | **HTTPS** (8445) | l'API (certificat) ; l'app (compte) |
| historian → broker | **TLS mutuel** (8884), nom du broker vérifié | les deux |

Une seule **autorité de certification** (CA) du projet signe tous les certificats. Le boîtier l'a dans
son firmware (`ca_pin.h`) ; l'iPhone l'a comme profil de confiance.

### 4.2 Identité

- **Boîtiers : enrôlement par CSR** (lab du cours, D22, D23). La clé privée naît dans la puce et n'en sort
  jamais. Un humain approuve la demande en comparant **l'empreinte** affichée par le boîtier (moniteur
  série) avec celle de la page admin. Le nom du certificat est celui **approuvé**, pas celui demandé.
- **Certificats courts** : 8 h par défaut, 48 h au plus. Au-delà, le boîtier refuse de se connecter et
  demande une nouvelle approbation (vérifié le 27/11 : expiration dans la nuit, réapprobation le matin).
- **Applications : comptes** (D24). Mot de passe **haché** côté broker (`mosquitto_passwd`,
  PBKDF2-SHA512, fichier jamais versionné), rangé dans le **trousseau iOS** côté téléphone
  (`expo-secure-store`), jamais dans le code.
- **Services : identités dédiées.** `historian` a son propre certificat ; l'API réutilise les comptes du
  broker (pas de second annuaire à tenir à jour).

### 4.3 Autorisation : tout est interdit par défaut

| Identité | Lit | Écrit |
|---|---|---|
| `box-01` | sa commande, ses seuils | ses mesures, son statut, sa couleur |
| `mze` (sportif) | son boîtier ; `share/#` | commandes, seuils, alertes, sorties, positions **de son boîtier** ; `share/#` |
| `proche` | `share/#` | **seulement** `share/+/request` (demande de position, D31) |
| `historian` | `devices/#` | **rien** |
| API Historique | les résumés des boîtiers que le compte peut lire | **rien** |

Les droits de l'API sont **lus dans le même fichier** que ceux du broker (`acl-app`) : un compte a
exactement les mêmes droits partout.

### 4.4 Sûreté de fonctionnement (la sécurité physique du sportif)

- Le boîtier **calcule sa couleur lui-même** : sans réseau, il continue de prévenir.
- Une commande de l'app peut **aggraver** la couleur, jamais l'**adoucir** ; une commande moins grave ne
  remplace pas une commande plus grave encore active ; toute commande **expire** (D7, D25).
- **Last Will** : si le boîtier disparaît, le broker annonce « hors ligne » à sa place.
- Le **retard** est calculé chez le proche : il est détecté même si le téléphone du sportif est éteint.
- L'historique est **à côté** du flux direct : sa panne n'empêche aucune alerte.

### 4.5 Secrets

| Secret | Où | Protection |
|---|---|---|
| Clé de la CA (`ca.key`) | `backend/secure/mosquitto/tls/private` | non versionnée ; à détruire après le projet |
| Clés du broker et des services | `tls/private`, `tls/certs` | non versionnées |
| Clé du boîtier | élément sécurisé logiciel du module Wi-Fi | ne sort pas de la puce par le réseau |
| Jeton admin de l'enrôlement | `admin.token` (droits 600) | non versionné ; changé s'il a été exposé |
| Mots de passe des comptes | `passwd` (haché) ; trousseau du téléphone | non versionné |
| Token InfluxDB, comptes Grafana | `backend/history/.env` (droits 600) | non versionné ; jamais dans l'app |
| Wi-Fi du boîtier | `secrets.h` | non versionné |

### 4.6 Surface exposée minimale

- InfluxDB et Grafana n'écoutent que sur `127.0.0.1` : invisibles depuis le Wi-Fi.
- Le broker ne garde rien sur disque (`persistence false`) : les messages `retained` disparaissent à
  son redémarrage.
- L'API ne fait que de la **lecture** ; réponses `Cache-Control: no-store` ; mot de passe jamais
  journalisé.

---

## 5. Vérifications effectuées

| Test | Outil | Résultat |
|---|---|---|
| Un boîtier n'écrit que ses topics, ne s'impose pas ses seuils, n'écrit pas pour un autre | `scripts/acl_check.py` | ✅ conforme |
| Mauvais mot de passe refusé ; le sportif ne pilote que son boîtier, ne publie pas à sa place ; le proche ne voit pas le boîtier et ne publie rien | `scripts/app_access_check.py` | ✅ conforme |
| Sans la CA sur le téléphone, la connexion est refusée | iPhone | ✅ |
| `historian` ne peut publier ni commande ni alerte | test dédié (D27) | ✅ refusé par le broker |
| API : sans compte, mauvais mot de passe → 401 ; compte sans boîtier → 403 ; 5 échecs → 429 ; sortie d'un autre compte → 404 ; identifiant piégé → 404 | copie de l'API avec comptes temporaires (D28, D29) | ✅ |
| Le compte `proche` peut écrire une demande de position, mais ni statut, ni alerte, ni réponse, ni commande | broker de test avec le même `acl-app` (D31) | ✅ |
| Un orange ne remplace pas un rouge actif | firmware (D25) | ✅ |
| Certificat expiré → plus de connexion, nouvelle approbation nécessaire | boîtier réel (27/11) | ✅ |
| Démo complète : profil reçu, orage détecté, LED orange puis rouge, sortie terminée sur alerte | boîtier réel + iPhone | ✅ |
| **Pentest du VPS depuis Internet** (15/12) : seuls 22, 80, 443 ouverts ; TLS 1.0 et 1.1 refusés ; port des boîtiers sans certificat coupé ; MQTT sans compte ou mauvais mot de passe refusé ; routes admin introuvables ; chemin et CSR piégés refusés ; 429 au 6e mauvais mot de passe ; SSH par mot de passe refusé ; « mze » ne peut publier ni fausses mesures, ni faux statut, ni commande pour un autre boîtier | `make pentest-vps` → `docs/mesures/pentest-2026-12-15-15-52.md` | ✅ 33/33 (+ 3 informatifs) |
| Un abonnement à `#` est accepté par Mosquitto, mais **aucun message interdit n'est livré** (droits vérifiés à chaque message) | copie du broker, même version et mêmes droits : `make test-acl` | ✅ |
| **Lab contre prod, vu par un espion** : sur le lab du cours, compte, mot de passe, topic et mesure **lisibles** ; sur le VPS, tout est **illisible** (seul le nom du serveur passe en clair) | relais entre client et broker : `make capture-lab-prod` | ✅ |
| Un scan large et répété bloque l'adresse de l'attaquant sur tous les ports pendant ~10 min (protection de l'hébergeur, en amont du VPS) | constaté pendant le pentest (15/12) | ✅ |

---

## 6. RGPD

Le projet traite des données personnelles : **localisation**, **activité sportive**, **prénom**, et
indirectement des **habitudes** (heures de sortie). La localisation est une donnée sensible au sens
courant : elle révèle où vit et où se trouve une personne.

### 6.1 Finalité et base légale

- **Finalité :** la **sécurité du sportif** (prévenir d'un danger météo) et le **suivi par ses proches**.
  Aucune autre utilisation (pas de publicité, pas de revente, pas de profilage).
- **Base légale :** le **consentement** de l'utilisateur, exprimé par ses actions : il démarre une sortie,
  il choisit de partager son code, il règle le partage de sa position. Il peut arrêter à tout moment.

### 6.2 Minimisation (ne collecter que le nécessaire)

| Principe | Application concrète |
|---|---|
| Pas de donnée inutile | pas de nom complet, pas d'adresse, pas de compte e-mail ; le « lieu » d'une sortie est son **heure de départ** |
| Position seulement pendant une sortie | le GPS n'est suivi qu'entre le début et la fin d'une sortie ; points imprécis (> 30 m) écartés |
| Maison locale | la maison reste **sur le téléphone** ; les proches ne voient qu'une distance |
| Partage choisi | position partagée **jamais**, **en cas d'alerte** (par défaut) ou **toujours** : choix du sportif (D14) ; ou **au cas par cas**, quand un proche la demande, pour une seule sortie (D31) |
| Proches non enregistrés | les messages `share/…` ne sont **pas stockés** dans l'historique |
| Le chiffre, pas la trace | le résumé d'une sortie (distance, durée…) est gardé 30 jours, la trace GPS **7 jours** |

### 6.3 Durées de conservation

| Donnée | Durée | Mécanisme |
|---|---|---|
| Trace GPS | **7 jours** | bucket `positions` : effacement **automatique** par InfluxDB |
| Mesures, sorties, alertes, résumés | **30 jours** | bucket `meteo` : effacement automatique |
| Partage avec les proches | le temps de la session | non enregistré ; broker sans persistance |
| Maison, réglages | tant que l'utilisateur les garde | sur le téléphone ; « Effacer » dans Réglages |

### 6.4 Droits des personnes

| Droit | Comment l'exercer |
|---|---|
| **Accès** | onglet Historique (sorties, détail, trace) ; export complet sur demande (requête Flux, § 7) |
| **Rectification** | non pertinent pour des mesures automatiques ; le prénom de partage se change dans l'app |
| **Effacement** | maison et réglages : dans l'app ; historique : suppression par l'administrateur (§ 7) ; sinon effacement automatique (7 et 30 jours) |
| **Opposition, retrait du consentement** | ne plus démarrer de sortie ; régler le partage de position sur « jamais » ; régénérer le code de partage ; supprimer le compte |

### 6.5 Sécurité et sous-traitants

- La sécurité exigée par le RGPD est l'objet de ce dossier (sections 3 à 5).
- **Un sous-traitant : l'hébergeur du VPS** (LWS, société française), depuis le 14/12/2026 (D35). Il
  stocke les données sans les utiliser. À confirmer avec l'école, titulaire du VPS : le contrat de
  sous-traitance (article 28) et le pays du centre de données. Les cartes sont fournies par un service
  externe (Plans d'Apple sur l'iPhone, OpenStreetMap ailleurs), qui reçoit la zone affichée.

### 6.6 Information de l'utilisateur

L'app explique au moment utile ce qui est partagé : réglage du partage de position (Proches), maison
« gardée sur ce téléphone » (Réglages), mot de passe « rangé dans le stockage chiffré » (Réglages),
trace « effacée au bout de 7 jours pour protéger ta vie privée » (détail d'une sortie).

---

## 7. Procédures

**Révoquer un boîtier** (perdu, volé, ou certificat expiré) :

```bash
cd backend/secure/enrollment_service && ../.venv/bin/python enroll.py revoke box-01
```

Ses droits disparaissent immédiatement, même avec un certificat encore valable.

**Changer un mot de passe** (compte compromis) : `cd backend/secure/mosquitto && ./add-app-user.sh mze`.
**Retirer un compte** : supprimer sa ligne dans `passwd` et son bloc dans `acl-app`, puis
`docker kill -s HUP m2dfs-secured-v3`.

**Jeton admin exposé** : arrêter le service d'enrôlement, supprimer `admin.token`, relancer : un nouveau
jeton est généré.

**Téléphone perdu** : changer le mot de passe du compte (l'ancien, gardé dans le trousseau du téléphone
perdu, ne sert plus) ; régénérer le code de partage depuis le nouveau téléphone.

**Effacer l'historique d'un boîtier** (droit à l'effacement) :

```bash
cd backend/history && set -a && . ./.env && set +a
for b in "$INFLUX_BUCKET_MAIN" "$INFLUX_BUCKET_POSITIONS"; do
  docker exec tracker-influxdb influx delete --org "$INFLUX_ORG" --token "$INFLUX_TOKEN" --bucket "$b" \
    --start 1970-01-01T00:00:00Z --stop 2100-01-01T00:00:00Z --predicate 'device="box-01"'
done
```

**Fin du projet :**
1. retirer le profil de la CA du lab de l'iPhone (Réglages > Général > VPN et gestion de l'appareil) et du Mac
   (`security delete-certificate -c "m2dfs-secured-v3-lab-ca" ~/Library/Keychains/login.keychain-db`) ;
2. détruire `ca.key` et les autres clés privées ;
3. supprimer les volumes InfluxDB et Grafana : `cd backend/history && docker compose down -v`.

---

## 8. Limites et améliorations

| # | Limite | Risque | Amélioration |
|---|---|---|---|
| L1 | Clé du boîtier stockée **en clair** dans la flash du module Wi-Fi (élément sécurisé logiciel) | un accès physique ou un firmware modifié peut la lire | puce sécurisée matérielle (ex. ATECC608) |
| L2 | Page admin de l'enrôlement en **HTTP** | jeton en clair, sur l'installation du Mac seulement | **corrigé sur le VPS** : accessible uniquement par tunnel SSH, donc chiffré (D35) |
| L3 | CA du lab installée sur le téléphone et le Mac | elle pourrait signer un certificat pour n'importe quel site | **plus nécessaire avec le VPS** (certificat public, D35) : la retirer, sauf si on garde le Mac en secours |
| L4 | Un compte « proche » peut s'abonner à **tous** les partages (`share/#`) | il pourrait lire les partages dont il n'a pas le code | droits par utilisateur (plugin de sécurité dynamique de Mosquitto), ou un broker par famille |
| L5 | Pas de blocage après plusieurs mauvais mots de passe **sur le broker** (seulement sur l'API) | force brute possible, désormais depuis Internet | atténué sur le VPS : 12 caractères minimum, hachage à 20 000 tours ; reste à limiter les essais par adresse |
| L6 | Certificat de boîtier **sans renouvellement automatique** | réapprobation manuelle toutes les 8 h (48 h max) | renouvellement automatique tant que le boîtier n'est pas révoqué |
| L7 | Token InfluxDB **administrateur** partagé par les services, sur l'installation du Mac | une fuite du `.env` donne tous les droits | **corrigé sur le VPS** : un token par service, lecture seule pour l'API et Grafana (D35) |
| L8 | Version navigateur : le compte est gardé dans le stockage local du navigateur | moins protégé que le trousseau | version web réservée à la démo ; session à durée limitée |
| L9 | Page de suivi limitée au réseau local, CA à installer chez le proche | sur l'installation du Mac seulement | **corrigé avec le VPS** : lien valable partout, certificat public (D35) |
| L10 | Comptes créés à la main par l'administrateur | ne passe pas à l'échelle | inscription dans l'app, avec vérification |
| L11 | La clé de la CA des boîtiers est sur le VPS (l'enrôlement signe avec) | une intrusion sur le VPS permettrait de créer de faux boîtiers | CA réservée à cet usage : aucun téléphone ne lui fait confiance ; module matériel (HSM) en production |
| L12 | L'hébergeur a un accès physique au serveur | lecture possible des données | contrat d'hébergement ; chiffrement du disque |

Ces limites sont **connues et acceptées** dans le cadre d'un projet de démonstration sur réseau local.
Aucune ne remet en cause la sécurité du sportif (R4, R14) : le boîtier prévient toujours, même seul.

---

## 9. Situation par rapport à la norme ETSI EN 303 645

La norme européenne **ETSI EN 303 645** fixe le niveau de sécurité de base des objets connectés grand
public. Elle sert de référence au règlement européen sur la cyber-résilience (CRA) et au label de
cybersécurité de l'ANSSI. Je reprends ses 13 règles (chapitre 5) et sa règle sur les données
personnelles (chapitre 6). Pour chacune : ce que fait le projet, et **la preuve qu'on peut montrer**.

Légende : ✅ respecté · ⚠️ partiel · ❌ pas fait.

| Règle | État | Ce que fait le projet | Preuve |
|---|---|---|---|
| **5.1** Pas de mot de passe par défaut universel | ✅ | Le boîtier n'a **aucun** mot de passe : il se crée une clé dans sa puce, puis un humain approuve son empreinte (D22, D23). Les comptes des apps sont créés un par un, 12 caractères au moins, hachés (`deploy/compte.py`). | Pentest : WSS sans compte **refusé** ; port des boîtiers sans certificat **coupé** |
| **5.2** Recevoir les signalements de failles | ❌ | Aucun moyen prévu : projet privé, un seul auteur. | Amélioration : publier un contact dans `/.well-known/security.txt` |
| **5.3** Tenir le logiciel à jour | ⚠️ | Serveur : chaque envoi sur `main` est testé puis déployé tout seul, avec retour arrière (D38). Boîtier : mise à jour **par câble USB seulement** ; il annonce sa version (`fw`) dans son statut. | CI verte et historique des déploiements (D38). Manque : OTA |
| **5.4** Ranger les secrets de façon sûre | ⚠️ | Mots de passe hachés (PBKDF2) ; trousseau iOS ; aucun secret dans git ; jetons InfluxDB séparés par service. Mais la clé du boîtier est en clair dans la flash du module Wi-Fi (L1). | `git ls-files` sans secret ; § 4.5 |
| **5.5** Communiquer de façon sûre | ✅ | TLS partout, TLS mutuel pour les boîtiers, TLS 1.0 et 1.1 refusés. | Pentest (versions TLS) et **capture lab contre prod** : en clair sur le lab, illisible sur le VPS |
| **5.6** Réduire la surface d'attaque | ✅ | 3 ports ouverts (22, 80, 443) ; Grafana, InfluxDB et page admin par tunnel SSH seulement ; SSH par clé seulement ; conteneurs en lecture seule, sans privilèges. | Pentest : scan des ports, routes admin introuvables, SSH par mot de passe refusé ; un scan répété fait bloquer l'adresse par l'hébergeur |
| **5.7** Garantir l'intégrité du logiciel | ⚠️ | Serveur : seul GitHub Actions peut déployer, avec une clé limitée à une seule commande (D38). Boîtier : programme **non signé**, pas de démarrage sécurisé sur l'UNO R4. | D38. Amélioration : firmware signé (carte avec secure boot, ex. ESP32-S3) |
| **5.8** Protéger les données personnelles | ✅ | Position chiffrée en transit, partagée seulement si l'utilisateur l'a choisi (D14), trace effacée après 7 jours, droits par compte. Limite : un proche peut lire tous les partages (L4). | § 4.3, § 6 ; pentest des droits du compte ; `make test-acl` |
| **5.9** Résister aux pannes | ✅ | Le boîtier calcule sa couleur seul, sans réseau ; Last Will ; reconnexion ; historique séparé du flux direct ; déploiement avec retour arrière. | D39 (journaux du broker), test de retour arrière (D38) |
| **5.10** Surveiller la télémétrie | ⚠️ | Journaux du broker consultés (ils ont trouvé le bug D39) ; Grafana montre si le boîtier est en ligne ; fail2ban sur SSH. Pas d'alerte automatique en cas d'anomalie. | D39 ; blocage automatique d'une adresse qui scanne (hébergeur, constaté le 15/12) |
| **5.11** Effacer ses données facilement | ⚠️ | Maison et réglages effaçables dans l'app ; historique effacé tout seul (7 et 30 jours). Effacement immédiat de l'historique : par l'administrateur (§ 7), pas de bouton. | § 6.3, § 7 |
| **5.12** Installation et maintenance simples | ⚠️ | Enrôlement guidé (empreinte affichée, approbation en une commande). Mais une nouvelle approbation est nécessaire toutes les 48 h au plus (L6). | D22, D23 |
| **5.13** Valider les données reçues | ✅ | L'app vérifie chaque message MQTT avant de l'utiliser (`mobile/src/lib/validate.ts`, testé) ; l'API et l'enrôlement refusent les identifiants et paramètres piégés. | Tests automatiques ; pentest (chemin piégé, CSR piégé) |
| **6** Informer sur les données personnelles | ✅ | Politique de confidentialité (`politique-confidentialite.md`) et explications dans l'app au moment utile (§ 6.6). | § 6 |

**Bilan : 7 règles respectées, 6 partielles, 1 non faite**, sur 14. Ce qui manque surtout tient au
matériel (clé en clair, pas de signature ni d'OTA sur l'UNO R4) et à l'exploitation (signalement des
failles, alertes automatiques). La certification exigerait aussi des preuves formelles (procédures
écrites, durée du support) qui dépassent un projet étudiant.
