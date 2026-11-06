import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing, typography } from "@/constants/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

type Props = {
  /** Libellé au-dessus de la valeur (ex. « Temp. »). */
  label: string;
  icon: IconName;
  value: number;
  /** Unité affichée après la valeur (ex. « °C », « % »). */
  unit: string;
  /** Nombre de décimales affichées (0 par défaut). */
  decimals?: number;
};

/** Petite tuile affichant une mesure : icône + libellé, puis valeur + unité. */
export function MetricTile({ label, icon, value, unit, decimals = 0 }: Props) {
  return (
    <View style={styles.tile}>
      <View style={styles.header}>
        <Ionicons name={icon} size={14} color={colors.textSecondary} />
        <Text style={styles.label}>{label}</Text>
      </View>
      <Text style={styles.value}>
        {value.toFixed(decimals).replace(".", ",")}
        <Text style={styles.unit}> {unit}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.tile,
    padding: spacing.md,
    gap: spacing.xs,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  label: {
    ...typography.label,
    color: colors.textSecondary,
  },
  value: {
    ...typography.value,
    color: colors.textPrimary,
  },
  unit: {
    ...typography.label,
    color: colors.textSecondary,
  },
});
