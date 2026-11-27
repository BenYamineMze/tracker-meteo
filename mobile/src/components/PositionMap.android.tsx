import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

import { colors, radius } from "@/constants/theme";
import type { SharedPosition } from "@/types/share";

type Props = {
  position: SharedPosition;
  height?: number;
};

/** Demi-largeur de la zone affichée, en degrés (environ 1 km de côté). */
const HALF_LON = 0.008;
const HALF_LAT = 0.005;

/**
 * VERSION ANDROID (D33) : même carte OpenStreetMap que dans un navigateur, affichée
 * dans une WebView.
 *
 * Pourquoi pas la carte native : sur Android, react-native-maps utilise Google Maps,
 * qui demande une clé payante (compte Google Cloud avec carte bancaire). OpenStreetMap
 * est gratuit, sans clé. Sur iPhone, la carte native (Plans) reste utilisée.
 */
export function PositionMap({ position, height = 200 }: Props) {
  const { lat, lon } = position;
  const bbox = [lon - HALF_LON, lat - HALF_LAT, lon + HALF_LON, lat + HALF_LAT].map((v) => v.toFixed(5)).join(",");
  const uri =
    `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}` +
    `&layer=mapnik&marker=${lat.toFixed(5)},${lon.toFixed(5)}`;

  return (
    <View style={[styles.container, { height }]}>
      <WebView
        source={{ uri }}
        // La carte n'a besoin de rien d'autre : pas d'accès aux fichiers, pas de navigation ailleurs.
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        originWhitelist={["https://www.openstreetmap.org", "https://*.openstreetmap.org"]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: radius.tile,
    overflow: "hidden",
    backgroundColor: colors.tile,
  },
});
