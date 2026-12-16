import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";

import { tones, type Tone } from "@/constants/theme";

type Props = {
  icon: ComponentProps<typeof Ionicons>["name"];
  tone?: Tone;
  /** Côté du carré, en points. */
  size?: number;
};

/** Icône posée dans un carré arrondi de couleur pastel (style de l'accueil, D42). */
export function IconSquare({ icon, tone = "grey", size = 40 }: Props) {
  const { bg, fg } = tones[tone];
  return (
    <View style={[styles.square, { width: size, height: size, borderRadius: size * 0.34, backgroundColor: bg }]}>
      <Ionicons name={icon} size={size * 0.48} color={fg} />
    </View>
  );
}

const styles = StyleSheet.create({
  square: {
    alignItems: "center",
    justifyContent: "center",
  },
});
