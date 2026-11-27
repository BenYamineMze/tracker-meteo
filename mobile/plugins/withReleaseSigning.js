// Plugin Expo (D33) : signature de la version Android « release » (Play Store).
//
// Le Play Store exige une app signée. La clé d'envoi (« upload key ») et ses mots de
// passe restent sur le Mac, dans credentials/android/ (jamais versionné). Google
// re-signe ensuite l'app avec sa propre clé (« Play App Signing »).
// Sans fichier de clé, la version release reste signée avec la clé de debug (test local).
const { withAppBuildGradle } = require("expo/config-plugins");

const MARK = "// [Tracker Météo] signature release";

const SIGNING = `
${MARK}
def trackerSigningFile = rootProject.file("../credentials/android/keystore.properties")
if (trackerSigningFile.exists()) {
    def trackerSigning = new Properties()
    trackerSigningFile.withInputStream { trackerSigning.load(it) }
    android.signingConfigs {
        trackerRelease {
            storeFile rootProject.file("../credentials/android/" + trackerSigning["storeFile"])
            storePassword trackerSigning["storePassword"]
            keyAlias trackerSigning["keyAlias"]
            keyPassword trackerSigning["keyPassword"]
        }
    }
    android.buildTypes.release.signingConfig android.signingConfigs.trackerRelease
}
`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MARK)) cfg.modResults.contents += SIGNING;
    return cfg;
  });
};
