import { StyleSheet, View } from "react-native";
import MapView, { Circle, Marker } from "react-native-maps";

import { colors, radius } from "@/constants/theme";
import type { SharedPosition } from "@/types/share";

type Props = {
  position: SharedPosition;
  height?: number;
};

/** Zoom autour du point (environ 1 km de côté) : assez pour reconnaître le lieu. */
const DELTA = 0.01;

/**
 * VERSION TÉLÉPHONE : la dernière position partagée par une personne suivie (D31),
 * sur une vraie carte (Plans sur iPhone, Google Maps sur Android), avec un cercle
 * qui montre la précision du GPS.
 *
 * Une seule position, pas toute la trace : le proche ne voit que ce que la personne
 * a choisi de partager. La version navigateur est dans `PositionMap.web.tsx`.
 */
export function PositionMap({ position, height = 200 }: Props) {
  const center = { latitude: position.lat, longitude: position.lon };
  return (
    <View style={[styles.container, { height }]}>
      <MapView
        style={StyleSheet.absoluteFill}
        // La carte suit la position à chaque nouvelle mise à jour.
        region={{ ...center, latitudeDelta: DELTA, longitudeDelta: DELTA }}
        scrollEnabled
        zoomEnabled
        pitchEnabled={false}
        rotateEnabled={false}
      >
        <Circle
          center={center}
          radius={position.acc_m}
          strokeColor={colors.accent}
          fillColor="rgba(47, 111, 222, 0.15)"
        />
        <Marker coordinate={center} pinColor={colors.accent} />
      </MapView>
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
