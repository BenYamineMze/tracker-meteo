import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";

import { radius, spacing, tones, type Tone } from "@/constants/theme";

type Props = {
  label: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  /** Valeur déjà mise en forme (« 5,24 », « 1 h 26 »). */
  value: string;
  unit?: string;
  tone?: Tone;
};

/** Tuile de couleur pastel : icône, libellé, puis grande valeur (style de l'accueil, D42). */
export function Tile({ label, icon, value, unit, tone = "plain" }: Props) {
  const { bg, fg } = tones[tone];
  return (
    <View style={[styles.tile, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={18} color={fg} />
      <Text style={[styles.label, { color: fg }]}>{label}</Text>
      <Text style={[styles.value, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
        {unit !== undefined && <Text style={styles.unit}> {unit}</Text>}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    borderRadius: radius.tile + 2,
    padding: spacing.md,
    gap: 2,
  },
  label: {
    fontSize: 13,
  },
  value: {
    fontSize: 22,
    fontWeight: "500",
    marginTop: spacing.xs,
    fontVariant: ["tabular-nums"],
  },
  unit: {
    fontSize: 13,
    fontWeight: "400",
  },
});
