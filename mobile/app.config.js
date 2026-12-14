// Configuration dynamique de l'app (D33). Elle complète app.json, qui reste la base.
//
// Deux façons de lancer l'app, qui doivent cohabiter :
//   - Expo Go (développement) : RIEN ne change. Les réglages natifs ci-dessous
//     (identifiant, plugins) ne servent qu'à fabriquer une app installée ; Expo Go les ignore,
//     et l'app trouve toujours le broker grâce au serveur Expo du Mac.
//   - App installée (iPhone par Xcode, Android / Play Store) : pas de serveur Expo,
//     donc l'adresse du serveur est écrite dans l'app (SERVER_HOST, par défaut le VPS).
//
// Exemple : SERVER_HOST=192.168.1.20 npx expo run:android --variant release

/** Identifiant de l'app sur les stores : DÉFINITIF une fois publiée sur le Play Store. */
const APP_ID = "fr.benyamine.trackermeteo";

module.exports = ({ config }) => ({
  ...config,
  name: "Tracker Météo",
  scheme: "trackermeteo",
  ios: {
    ...config.ios,
    bundleIdentifier: APP_ID,
    buildNumber: "1",
    // Équipe Apple qui signe l'app (ta « Personal Team » gratuite). Lue dans l'environnement :
    // elle dépend de ton compte Apple, elle n'a rien à faire dans le code partagé.
    appleTeamId: process.env.APPLE_TEAM_ID,
    infoPlist: {
      ...config.ios?.infoPlist,
      // Pas de chiffrement propre à l'app (on utilise TLS du système) : déclaration exigée par Apple.
      ITSAppUsesNonExemptEncryption: false,
      // Suivi pendant une sortie, écran éteint (module Swift OutingGuard, D36).
      UIBackgroundModes: ["location"],
      // Depuis iOS 14, une app doit expliquer pourquoi elle accède au réseau local ; sans ce
      // texte, iOS peut bloquer la connexion au broker du Mac (172.20.10.2) sans rien dire.
      // Expo Go a déjà cette autorisation : c'est pourquoi tout marchait dans Expo Go.
      NSLocalNetworkUsageDescription:
        "Tracker Météo se connecte au serveur de ton boîtier sur le réseau local pour recevoir ses mesures et ses alertes.",
    },
  },
  android: {
    ...config.android,
    package: APP_ID,
    // À augmenter de 1 à chaque envoi sur le Play Store.
    versionCode: 1,
    // Seulement les permissions dont l'app se sert (le Play Store demande de les justifier).
    permissions: [
      "android.permission.ACCESS_COARSE_LOCATION",
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.POST_NOTIFICATIONS",
    ],
    blockedPermissions: [
      "android.permission.ACCESS_BACKGROUND_LOCATION",
      "android.permission.RECORD_AUDIO",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
    ],
  },
  plugins: [
    ...config.plugins,
    // Android : faire confiance à la CA du lab (certificat du broker et de l'API).
    "./plugins/withLabCa",
    // iOS : retirer le droit « notifications push », refusé par un compte Apple gratuit
    // (l'app n'utilise que des notifications locales).
    "./plugins/withoutPushEntitlement",
    // Android : signature de la version release avec la clé d'envoi (hors Git).
    "./plugins/withReleaseSigning",
    // Android : empêcher l'optimiseur R8 de casser WorkManager (plantage au démarrage).
    "./plugins/withKeepRules",
  ],
  extra: {
    ...config.extra,
    // Serveur d'une app installée (D35) : le VPS, joignable de partout. Pour revenir au Mac
    // (secours pour une démo sans Internet) : SERVER_HOST=172.20.10.2.
    serverHost: process.env.SERVER_HOST ?? "vps125300.serveur-vps.net",
  },
});
