import { StyleSheet, View } from "react-native";

import { radius } from "@/constants/theme";

type Props = {
  color: string;
  /** Coin où l'anneau déborde de la carte. */
  corner?: "bottom" | "top";
  opacity?: number;
};

/**
 * Anneau décoratif des grandes cartes (D42), qui déborde du coin de la carte.
 * Il est rangé dans son propre cadre qui coupe ce qui dépasse : sinon, sur le web,
 * toucher un bouton de la carte la faisait défiler de côté pour « montrer » le débordement.
 */
export function HeroRing({ color, corner = "bottom", opacity = 0.1 }: Props) {
  return (
    <View style={styles.clip} pointerEvents="none">
      <View style={[styles.ring, corner === "bottom" ? styles.bottom : styles.top, { borderColor: color, opacity }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: "hidden",
  },
  ring: {
    position: "absolute",
    right: -50,
    width: 170,
    height: 170,
    borderRadius: radius.pill,
    borderWidth: 22,
  },
  bottom: {
    bottom: -50,
  },
  top: {
    top: -50,
  },
});
