# Publication sur le Play Store

Ce document prépare la fiche et les formulaires de la Play Console (D33). Les envois et les
déclarations se font **depuis ton compte** de développeur Google Play.

## 1. Fichier à envoyer

```bash
cd mobile && npm run build:android
```

Produit `mobile/android/app/build/outputs/bundle/release/app-release.aab`, signé avec la **clé
d'envoi** (`mobile/credentials/android/`, jamais versionnée). Lors du premier envoi, accepter
**« Play App Signing »** : Google garde la clé finale de l'app, la nôtre ne sert qu'à prouver que
l'envoi vient de nous.

> ⚠️ **Sauvegarder `mobile/credentials/android/`** hors du Mac (clé USB, gestionnaire de mots de
> passe). Sans cette clé, impossible d'envoyer une mise à jour (Google peut la réinitialiser, mais
> c'est une démarche manuelle).

À **chaque nouvel envoi** : augmenter `versionCode` (et `version` si besoin) dans `mobile/app.config.js`.

## 2. Fiche de l'app

| Champ | Proposition |
|---|---|
| Nom | Tracker Météo |
| Description courte (80 car.) | Ton boîtier météo te prévient du danger pendant tes sorties, et rassure tes proches. |
| Catégorie | Santé et remise en forme (ou Sports) |
| Icône | 512 × 512 px (à produire à partir de `assets/images/icon.png`) |
| Image de présentation | 1024 × 500 px (à produire) |
| Captures d'écran | au moins 2, prises sur le téléphone : accueil, sortie, alerte, historique, suivi d'un proche |
| Politique de confidentialité | **URL publique obligatoire** : publier `docs/politique-confidentialite.md` (voir § 5) |

Description longue (proposition) :

> Tracker Météo accompagne tes sorties de course, de randonnée ou de pêche avec un boîtier connecté
> qui mesure la météo autour de toi. Le boîtier s'allume en vert, orange ou rouge selon les seuils
> de ton activité, et l'app détecte l'arrivée d'un orage grâce à la chute de pression.
> Partage ta sortie avec tes proches : ils voient ton niveau de sécurité, ton heure de retour et,
> si tu l'autorises, ta position. En cas de danger, un SOS les prévient en un geste.
> L'application nécessite le boîtier Tracker Météo et un compte fourni par son administrateur.

## 3. Formulaire « Sécurité des données »

| Question | Réponse |
|---|---|
| L'app collecte-t-elle des données ? | Oui |
| Chiffrées en transit ? | **Oui** (TLS partout) |
| L'utilisateur peut-il demander leur suppression ? | **Oui** (contact de la politique de confidentialité) |
| **Position précise** | Collectée ; **non partagée** au sens de Google (le partage avec les proches est déclenché par l'utilisateur) ; **facultative** (sans sortie, aucune position) ; finalité : fonctionnalités de l'app |
| **Nom** (prénom, facultatif) | Collecté ; finalité : fonctionnalités de l'app (affichage chez les proches) |
| **Identifiants utilisateur** (compte) | Collectés ; finalité : gestion du compte |
| Activité dans l'app (sorties, alertes) | Collectée ; finalité : fonctionnalités de l'app (historique) |
| Publicité, analyse, revente | **Aucune** |

## 4. Autorisations et déclarations

| Autorisation | Justification |
|---|---|
| Position précise et approximative | tracer la sortie et estimer le retour, **seulement app ouverte, pendant une sortie** |
| Notifications | prévenir d'un orage ou d'une demande de position d'un proche |
| Internet | se connecter au broker et à l'historique |

**Pas** de position en arrière-plan (retirée exprès : elle exige une déclaration vidéo et un examen
renforcé). Classification du contenu : questionnaire IARC, aucun contenu sensible. Public cible :
15 ans et plus.

## 5. Avant de passer en production : ce qui peut bloquer

1. **Politique de confidentialité en ligne** : le dépôt est privé, sa page n'est donc pas
   accessible. Il faut la publier ailleurs (par exemple un petit dépôt **public** ne contenant que
   cette page, avec GitHub Pages).
2. **Accès pour l'examen de Google** : l'app demande un compte et parle à un serveur situé **sur le
   Mac, dans le réseau local** (`172.20.10.2`). L'examinateur de Google ne pourra **ni se
   connecter ni voir de données** : risque élevé de refus (« fonctionnalité non accessible »).
   Il faut, avant la production :
   - un serveur **joignable sur Internet** (broker et API en ligne, avec un nom de domaine et un
     certificat reconnu), c'est le « back-end cloud » de la fiche du module ;
   - un **compte de démonstration** à donner dans « Accès à l'app » de la Play Console.
3. **Nouveau compte développeur personnel** : Google impose souvent un **test fermé** (au moins
   12 testeurs pendant 14 jours) avant d'ouvrir la production.

**Conseil** : envoyer d'abord l'AAB en **test interne** (aucun examen, disponible en quelques
minutes pour tes testeurs), le temps de régler les points 1 à 3, puis le promouvoir en production
depuis la Play Console, sans reconstruire.
