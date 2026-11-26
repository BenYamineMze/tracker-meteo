import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";

import { colors, getSafetyColors, radius } from "@/constants/theme";
import type { Position } from "@/types/mqtt";

type Props = {
  positions: Position[];
  height?: number;
};

/** Marge autour de la trace quand la carte se recadre (en points d'écran). */
const EDGE_PADDING = { top: 40, right: 40, bottom: 40, left: 40 };
/** Zoom utilisé quand il n'y a qu'un seul point (environ 500 m de côté). */
const SINGLE_POINT_DELTA = 0.005;

/**
 * VERSION TÉLÉPHONE de la trace : vraie carte (Plans sur iPhone, Google Maps
 * sur Android) avec la trace en bleu, le départ en vert et la position
 * actuelle en noir. Fonctionne dans Expo Go sans clé ni réglage.
 *
 * La version navigateur est dans `TrackMap.web.tsx` (dessin SVG).
 */
export function TrackMap({ positions, height = 220 }: Props) {
  const mapRef = useRef<MapView | null>(null);

  const coordinates = positions.map((p) => ({ latitude: p.lat, longitude: p.lon }));
  const start = coordinates[0];
  const current = coordinates[coordinates.length - 1];

  // À chaque nouveau point, la carte se recadre pour montrer toute la trace.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || coordinates.length === 0) return;
    if (coordinates.length === 1) {
      map.animateToRegion(
        { ...coordinates[0], latitudeDelta: SINGLE_POINT_DELTA, longitudeDelta: SINGLE_POINT_DELTA },
        300,
      );
    } else {
      map.fitToCoordinates(coordinates, { edgePadding: EDGE_PADDING, animated: true });
    }
    // On ne réagit qu'à l'arrivée d'un nouveau point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions.length]);

  return (
    <View style={[styles.box, { height }]}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={
          start
            ? { ...start, latitudeDelta: SINGLE_POINT_DELTA, longitudeDelta: SINGLE_POINT_DELTA }
            : undefined
        }
        // Pas de bouton ni de boussole : la carte est un aperçu, pas une app de navigation.
        showsCompass={false}
        toolbarEnabled={false}
        // On peut zoomer et déplacer la carte du doigt.
        zoomEnabled
        scrollEnabled
      >
        {coordinates.length > 1 && (
          <Polyline coordinates={coordinates} strokeColor={colors.accent} strokeWidth={4} />
        )}
        {start && (
          <Marker coordinate={start} anchor={{ x: 0.5, y: 0.5 }} title="Départ" tracksViewChanges={false}>
            <View style={[styles.dot, styles.startDot]} />
          </Marker>
        )}
        {current && coordinates.length > 1 && (
          <Marker coordinate={current} anchor={{ x: 0.5, y: 0.5 }} title="Ma position">
            <View style={[styles.dot, styles.currentDot]} />
          </Marker>
        )}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radius.card,
    overflow: "hidden",
    backgroundColor: colors.surface,
  },
  dot: {
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  startDot: {
    width: 14,
    height: 14,
    // Le départ est « OK » : on reprend le vert de sécurité.
    backgroundColor: getSafetyColors("green").solid,
  },
  currentDot: {
    width: 18,
    height: 18,
    backgroundColor: colors.inverse,
  },
});
