import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";

import { colors, getSafetyColors, radius } from "@/constants/theme";
import type { Position } from "@/types/mqtt";

type Props = {
  positions: Position[];
  height?: number;
};

const PADDING = 16;

/**
 * VERSION NAVIGATEUR de la trace : dessin SVG, sans fond de carte.
 *
 * Sur téléphone, c'est `TrackMap.tsx` (vraie carte, react-native-maps) qui est
 * utilisé ; cette bibliothèque ne fonctionne pas dans un navigateur. L'outil de
 * compilation choisit automatiquement ce fichier `.web.tsx` pour la version web.
 */
export function TrackMap({ positions, height = 160 }: Props) {
  // La largeur n'est connue qu'une fois le composant affiché.
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  const points = project(positions, width, height);
  const start = points[0];
  const end = points[points.length - 1];

  return (
    <View style={[styles.box, { height }]} onLayout={onLayout}>
      {width > 0 && points.length > 0 && (
        <Svg width={width} height={height}>
          <Polyline
            points={points.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke={colors.accent}
            strokeWidth={3}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {/* Départ en vert (couleur de sécurité « OK »), position actuelle en noir */}
          <Circle cx={start.x} cy={start.y} r={5} fill={getSafetyColors("green").solid} />
          <Circle cx={end.x} cy={end.y} r={7} fill={colors.inverse} stroke={colors.surface} strokeWidth={2} />
        </Svg>
      )}
    </View>
  );
}

/**
 * Convertit latitude / longitude en coordonnées dans le rectangle de dessin,
 * en gardant les proportions (sinon la trace serait déformée).
 */
function project(positions: Position[], width: number, height: number) {
  if (positions.length === 0 || width === 0) return [];

  const lats = positions.map((p) => p.lat);
  const lons = positions.map((p) => p.lon);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);

  // Un degré de longitude est plus court qu'un degré de latitude hors de l'équateur.
  const lonScale = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
  const spanX = Math.max((maxLon - minLon) * lonScale, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);

  const scale = Math.min((width - 2 * PADDING) / spanX, (height - 2 * PADDING) / spanY);
  // Centrer la trace dans le rectangle.
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;

  return positions.map((p) => ({
    x: offsetX + (p.lon - minLon) * lonScale * scale,
    // L'axe Y de l'écran va vers le bas, la latitude vers le nord : on inverse.
    y: height - (offsetY + (p.lat - minLat) * scale),
  }));
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    overflow: "hidden",
  },
});
