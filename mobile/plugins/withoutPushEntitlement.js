// Plugin Expo (D33) : retire le droit « notifications push » (aps-environment) de l'app iOS.
//
// Un compte Apple GRATUIT (« Personal Team ») ne peut pas signer une app qui demande
// les notifications push : Xcode refuserait de l'installer. Notre app n'utilise que des
// notifications LOCALES (déclenchées par l'app elle-même), qui n'ont pas besoin de ce droit.
const { withEntitlementsPlist } = require("expo/config-plugins");

module.exports = function withoutPushEntitlement(config) {
  return withEntitlementsPlist(config, (cfg) => {
    delete cfg.modResults["aps-environment"];
    return cfg;
  });
};
