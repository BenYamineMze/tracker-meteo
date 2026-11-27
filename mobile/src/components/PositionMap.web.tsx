import { StyleSheet, View } from "react-native";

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
 * VERSION NAVIGATEUR : la dernière position partagée, sur une carte OpenStreetMap
 * intégrée (D31). C'est ce que voit un proche qui ouvre le lien de suivi sur un
 * ordinateur ou une tablette.
 *
 * OpenStreetMap fournit la carte gratuitement, sans clé ni compte. Comme tout
 * service de carte, il reçoit la zone affichée (voir le dossier sécurité).
 */
export function PositionMap({ position, height = 200 }: Props) {
  const { lat, lon } = position;
  const bbox = [lon - HALF_LON, lat - HALF_LAT, lon + HALF_LON, lat + HALF_LAT].map((v) => v.toFixed(5)).join(",");
  const src =
    `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}` +
    `&layer=mapnik&marker=${lat.toFixed(5)},${lon.toFixed(5)}`;

  return (
    <View style={[styles.container, { height }]}>
      <iframe
        title="Position partagée"
        src={src}
        style={{ border: 0, width: "100%", height: "100%" }}
        loading="lazy"
        // La carte n'a besoin d'aucun accès à la page qui l'affiche.
        sandbox="allow-scripts allow-same-origin"
        referrerPolicy="no-referrer"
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
