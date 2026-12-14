# Déroulé de la démo

Soutenance de **30 minutes, questions comprises**, avec le diapo [`soutenance.pptx`](soutenance.pptx).
Ce que je dis à chaque diapo est dans les **notes** du fichier.

| Temps | Quoi | Diapos |
|---|---|---|
| 0:00 – 6:00 | Le problème, la solution, l'architecture, la détection d'orage | 1 à 5 |
| **6:00 – 13:00** | **Démo en direct** (§ 2) | 6 |
| 13:00 – 22:00 | Pannes, sécurité, vie privée, tests, choix, limites, conclusion | 7 à 14 |
| 22:00 – 30:00 | Questions | 15 à 17, en secours |

Si je prends du retard : sauter les étapes sans ★ de la démo, puis les diapos 9 et 11.

**Le fil conducteur :** un randonneur part seul, un orage arrive. Tout ce qu'on montre répond à une
question : *qui le prévient, qui prévient ses proches, et que se passe-t-il si le réseau lâche ?*

---

## 1. Ce qu'il faut à l'écran

| Écran | Contenu |
|---|---|
| **Vidéoprojecteur, à gauche** | l'iPhone (recopie de l'écran : QuickTime, Nouvel enregistrement vidéo, choisir l'iPhone) |
| **Vidéoprojecteur, à droite** | Chrome ou Safari : la page de suivi du proche, puis Grafana dans un second onglet |
| **Sur la table** | le boîtier, LEDs tournées vers le jury, relié au Mac en USB |
| **Caché, mais ouvert** | le moniteur série, pour taper les lettres (`make monitor`) |

Réglages de l'app : activité **Randonnée**, position « **En cas d'alerte** », source de position
« **Parcours de démo** » (le GPS ne capte pas en salle).

---

## 2. La démo, minute par minute

Les temps partent du **début de la démo** (6:00 dans la soutenance).

| Temps | Ce que je fais | Ce que je dis |
|---|---|---|
| **0:00** ★ | Je montre le boîtier, LED **verte**. Je **souffle** sur le capteur : l'humidité monte dans l'app. | « Voici de vraies mesures. Elles partent du boîtier, passent par un serveur en ligne et s'affichent sur mon téléphone, toutes les 5 secondes. » |
| **0:45** | Je tape `h` (chaud et humide). L'app est sur Randonnée : vert. Je passe sur **Course** : le boîtier devient **orange**. Je reviens à Randonnée, puis je tape `r`. | « Même météo, mais courir par 28 °C n'est pas marcher par 28 °C. L'app envoie au boîtier les seuils de l'activité choisie. » |
| **1:30** ★ | Je **démarre une sortie**, retour prévu dans 1 h. La page du proche se met à jour. | « Mon proche n'a rien installé : un lien, un compte. Il voit que je vais bien, pas où je suis. C'est mon réglage par défaut. » |
| **2:15** ★ | Je tape `s` (orage). **Il faut environ 1 minute.** | « La pression chute. Le capteur de l'école ne la mesure pas : **elle est simulée**, la température et l'humidité restent réelles. » Pendant l'attente, je montre la courbe de tendance dans l'onglet Sortie. |
| **3:30** ★ | LED **orange**, puis **rouge**. Alerte plein écran sur l'iPhone. Le proche reçoit l'alerte **et la position**. | « Personne n'a rien touché. L'app a vu la tendance, prévenu le sportif, forcé le boîtier au rouge et prévenu le proche. Ma position n'apparaît que maintenant, parce qu'il y a danger. » |
| **4:15** | Je tape `n` : la météo redevient normale, la LED **reste rouge**. | « Une commande de l'app peut aggraver la couleur, jamais l'adoucir. Un pirate ne peut pas afficher vert pendant un orage. » |
| **4:45** ★ | Je **termine la sortie**. Historique, puis le détail : trace, courbes, alerte. | « La trace est effacée au bout de 7 jours, le résumé au bout de 30. On garde le chiffre, pas le trajet. » |
| **5:30** | Grafana : la pression qui chute, la frise des couleurs. | « L'app répond à : est-ce dangereux maintenant ? Grafana répond à : que s'est-il passé, et pourquoi ? » |
| **6:15** ★ | Je **débranche le boîtier** du Mac. Après une quinzaine de secondes, l'app affiche « hors ligne ». | « Le boîtier ne peut plus rien dire. C'est le serveur qui l'annonce à sa place : il lui avait confié ce message en se connectant. » |
| **7:00** | Je reviens au diapo. | Diapo 7 : « Quand un maillon tombe, un autre prévient. » |

> **Ne pas rebrancher le boîtier trop tôt** : il met 20 à 40 secondes à revenir.

**Si l'orage ne se déclenche pas :** une sortie est-elle en cours ? L'app attend aussi **10 minutes**
entre deux alertes : après une répétition, fermer et rouvrir l'app. Si la LED est restée rouge d'un
essai précédent, taper `c`.

---

## 3. Le pitch d'ouverture (45 secondes)

> « Chaque année, des gens partis courir, marcher ou pêcher seuls se font surprendre par la météo. Les
> applications météo donnent une prévision pour une ville. Tracker Météo mesure ce qui se passe **là où
> vous êtes**.
>
> C'est un boîtier connecté et une application. Le boîtier passe au vert, à l'orange ou au rouge selon
> votre activité. L'application détecte l'orage qui arrive, vous prévient, et prévient vos proches.
>
> Je vais vous montrer une sortie qui tourne mal. »

---

## 4. L'architecture (diapos 4 et 5)

```mermaid
flowchart LR
    B["Boîtier<br/>UNO R4 WiFi"] -- "MQTT + certificat" --> M["Broker<br/>(VPS)"]
    A["App<br/>iPhone"] <-- "WebSocket chiffré" --> M
    P["Proche<br/>navigateur"] -- "lecture" --> M
    M --> H["Historique<br/>InfluxDB"]
    H --> G["Grafana"]
    H -- "API" --> A
```

> « Le boîtier et l'app ne se connaissent pas. Ils parlent à un broker MQTT, en ligne sur un serveur.
> Ça m'a permis d'ajouter le suivi des proches, puis l'historique, **sans modifier le boîtier**.
>
> Pour détecter l'orage, je ne regarde pas une valeur mais une **tendance** : il faut au moins 60
> secondes de mesures. Et je corrige l'altitude, parce qu'en montant, la pression baisse aussi. Mes
> tests ont d'ailleurs trouvé un bug là-dessus : un randonneur qui montait déclenchait une fausse
> alerte. »

---

## 5. La sécurité en une minute (diapos 8 et 9, en version courte)

> « Chaque boîtier fabrique sa propre clé. Pour entrer dans le système, un humain compare une empreinte
> que seul ce boîtier peut produire, puis l'approuve. Son certificat ne dure que quelques heures : un
> boîtier volé ne sert pas longtemps. Cette base vient du lab du cours, je l'ai adaptée au projet.
>
> Ensuite, tout est interdit par défaut. Le boîtier n'écrit que ses mesures. Le proche ne fait que
> lire, et demander ma position : c'est moi qui accepte.
>
> Le serveur est sur Internet. Avant que je le protège, il recevait **près de 9 000 tentatives de
> connexion par jour**. On n'y entre plus que par clé, et la base n'est pas accessible de l'extérieur. »

---

## 6. Les limites, à dire avant qu'on me les demande

1. **La pression est simulée** : le DHT11 ne la mesure pas. Un BME280 suffirait, un seul fichier change.
2. **Si iOS ferme l'app, elle ne surveille plus l'orage**, mais le téléphone le dit en 2 minutes au
   plus, et la sortie reprend à la réouverture. Pendant ce temps, le boîtier continue d'alerter.
3. **La clé du boîtier** est dans une mémoire logicielle : une puce sécurisée la protégerait mieux.
4. **Le firmware se met à jour par câble**, pas à distance.

---

## 7. Préparation

### La veille

- [ ] `make install-ios APPLE_TEAM_ID=…` : l'app expire au bout de 7 jours.
- [ ] Certificat du boîtier : `make vps-revoquer`, RESET de la carte, **comparer l'empreinte** du moniteur série avec celle de `make vps-status`, puis `make vps-approuver EMPREINTE=…` (48 h au maximum).
- [ ] `make vps-status` : sept services démarrés, boîtier approuvé.
- [ ] Diapo : photos en place, diapo 13 à jour, une copie sur clé USB.
- [ ] **Répéter en entier, deux fois**, avec un chronomètre.
- [ ] **Filmer une répétition réussie** : c'est le dernier filet de sécurité.
- [ ] Charger l'iPhone et le Mac. Prendre le câble USB du boîtier, l'adaptateur vidéo et une multiprise.

### Une heure avant

- [ ] iPhone : **partage de connexion** activé, « Maximiser la compatibilité ». Le Wi-Fi de l'école bloque les ports du boîtier.
- [ ] Boîtier branché : LED verte, et « Connecte au broker » dans le moniteur.
- [ ] iPhone : app « Connecté », verrouillage automatique sur **Jamais**, luminosité au maximum.
- [ ] Mac : page de suivi ouverte, connectée avec `proche`, « Mise à jour en direct ».
- [ ] Mac : `make vps-tunnel`, puis Grafana sur http://localhost:13001, déjà connecté.
- [ ] Jouer l'orage une fois. Ensuite : touche `c`, touche `r`, **fermer et rouvrir l'app**.

### Cinq minutes avant

- [ ] Mode Concentration sur l'iPhone et le Mac, en autorisant les notifications de Tracker Météo.
- [ ] Aucune sortie en cours, LED verte, activité Randonnée.
- [ ] Aucun mot de passe ni jeton visible à l'écran. Ne pas lancer `make vps-comptes-admin` devant le jury.

---

## 8. Si quelque chose lâche

| Panne | Je fais | Je dis |
|---|---|---|
| Le boîtier ne se connecte pas | RESET, 40 secondes. Sinon, je continue : ses LEDs et les touches marchent **hors ligne**. | « C'est justement ce que je voulais montrer : sans réseau, il protège quand même. » |
| L'app n'est plus connectée | Vérifier la 4G/5G, fermer et rouvrir | |
| L'orage ne part pas | Relancer l'app, redémarrer une sortie, retaper `s` | J'avance sur l'historique et j'y reviens. |
| Le VPS ne répond plus | Plan B (ci-dessous) ou vidéo | « Le serveur est tombé, et voyez : le boîtier fonctionne toujours. » |
| Plus rien ne marche | **La vidéo de la veille** | Je commente la vidéo comme une démo. |

**Règle :** jamais plus de 30 secondes à dépanner devant le jury.

**Plan B sur le Mac**, à préparer **avant** de passer (compter 10 minutes) : Mac et boîtier sur le partage
de connexion, `make start`, `make box-mac`, `make upload`, approbation du boîtier, puis l'app dans
**Expo Go** (`cd mobile && npx expo start`). L'app installée, elle, vise toujours le VPS.

---

## 9. Questions probables

**Pourquoi MQTT et pas le Bluetooth ?**
Le Bluetooth relie un seul téléphone, à quelques mètres. Les proches et l'historique ont besoin d'un
serveur : MQTT est fait pour ça, il est léger et sait annoncer la disparition d'un appareil.

**Pourquoi React Native ?**
Un seul code pour l'iPhone et la page web du proche. La version Android a aussi été construite et
lancée sur émulateur. Ce que le JavaScript ne peut pas faire est écrit
en **Swift** : continuer la surveillance écran éteint, et prévenir si iOS tue l'app.

**Et si iOS tue l'application ?** (à montrer si on me le demande : balayer l'app, attendre 2 minutes)
Une app morte ne peut rien envoyer. J'ai donc confié un message à iOS à l'avance, et je le repousse
toutes les 30 secondes. Si l'app meurt, iOS l'affiche. C'est l'idée du Last Will, côté téléphone.

**Que se passe-t-il si le téléphone s'éteint ?**
Le boîtier continue seul. Le retard est calculé **chez le proche** : il est signalé même si mon téléphone
ne répond plus.

**Et la batterie ?**
Le GPS ne tourne que pendant une sortie, avec un point tous les 10 mètres : rien à l'arrêt. Je n'ai
pas encore mesuré la consommation : c'est la prochaine étape.

**Comment savez-vous que ça marche ?**
62 tests automatiques, lancés à chaque envoi du code sur GitHub, qui compile aussi le firmware. Et les
droits du serveur sont testés depuis l'extérieur : mauvais mot de passe, boîtier sans certificat,
proche trop curieux.

**Et le RGPD ?**
Le consentement se donne sortie par sortie. La trace est gardée 7 jours. L'adresse de la maison ne
quitte jamais le téléphone. Les messages aux proches ne sont pas enregistrés.

**Qu'est-ce qui vient du cours, et qu'avez-vous ajouté ?**
Du cours : l'enrôlement par certificat, et la chaîne MQTT, InfluxDB, Grafana. De moi : le firmware de
la carte, l'app, la détection d'orage, le suivi des proches, l'API, les droits par rôle, la mise en ligne
et son durcissement.

**Avec un mois de plus ?**
Un vrai capteur de pression, la surveillance écran éteint sur Android aussi, et la mise à jour du
boîtier à distance.
