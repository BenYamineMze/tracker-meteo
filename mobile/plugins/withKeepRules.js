// Plugin Expo (D33) : règles de conservation pour l'optimiseur de code Android (R8).
//
// En version release, R8 réduit et renomme le code Java/Kotlin. Il a renommé la classe
// générée par la base de données de WorkManager (outil Android utilisé par le module de
// notifications) : au démarrage, Room ne la retrouvait plus et l'app plantait
// (« Failed to create an instance of class androidx.work.impl.WorkDatabase »).
// Bug trouvé en testant l'APK release sur un émulateur, avant tout envoi au Play Store.
const fs = require("fs");
const path = require("path");
const { withDangerousMod } = require("expo/config-plugins");

const MARK = "# [Tracker Météo] règles de conservation";
const RULES = `
${MARK}
# Room (bases de données Android) retrouve ses classes générées *_Impl par leur nom.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
`;

module.exports = function withKeepRules(config) {
  return withDangerousMod(config, [
    "android",
    async (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      const content = fs.readFileSync(file, "utf8");
      if (!content.includes(MARK)) fs.writeFileSync(file, content + RULES);
      return cfg;
    },
  ]);
};
