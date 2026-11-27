// Plugin Expo (D33) : l'app Android fait confiance à la CA du lab.
//
// Depuis Android 7, une app ne fait PAS confiance aux certificats installés par
// l'utilisateur : sans ce plugin, la connexion au broker (WSS) et à l'API Historique
// (HTTPS) serait refusée. Je mets donc le certificat PUBLIC de la CA du lab dans l'app
// (certs/lab-ca.crt) et je le déclare comme autorité de confiance, en plus de celles
// du système. Aucun trafic en clair n'est autorisé.
//
// Si la CA du lab change, il faut recopier ca.crt dans certs/lab-ca.crt et reconstruire.
const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const NETWORK_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="@raw/lab_ca" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

module.exports = function withLabCa(config) {
  // 1. Copie du certificat et du fichier de configuration réseau dans le projet Android.
  config = withDangerousMod(config, [
    "android",
    async (cfg) => {
      const res = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main", "res");
      fs.mkdirSync(path.join(res, "raw"), { recursive: true });
      fs.mkdirSync(path.join(res, "xml"), { recursive: true });
      fs.copyFileSync(path.join(cfg.modRequest.projectRoot, "certs", "lab-ca.crt"), path.join(res, "raw", "lab_ca.crt"));
      fs.writeFileSync(path.join(res, "xml", "network_security_config.xml"), NETWORK_CONFIG);
      return cfg;
    },
  ]);
  // 2. Déclaration dans le manifeste de l'app.
  return withAndroidManifest(config, (cfg) => {
    const application = cfg.modResults.manifest.application[0];
    application.$["android:networkSecurityConfig"] = "@xml/network_security_config";
    return cfg;
  });
};
