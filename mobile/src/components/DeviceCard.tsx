import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import type { DeviceStatus, SafetyLevel } from "@/types/mqtt";

type Props = {
  deviceId: string;
  /** Dernier message reçu sur le topic T2 `status`. */
  status: DeviceStatus;
  /** Niveau affiché par les LEDs (topic T3 `state`). */
  level: SafetyLevel;
};

const ledNames: Record<SafetyLevel, string> = {
  green: "verte",
  orange: "orange",
  red: "rouge",
};

/** Carte résumant l'état du boîtier : connexion et couleur des LEDs. */
export function DeviceCard({ deviceId, status, level }: Props) {
  const ledColor = getSafetyColors(level).solid;

  return (
    <View style={styles.card}>
      <View style={styles.icon}>
        <Ionicons name="hardware-chip-outline" size={22} color={colors.accentText} />
      </View>

      <View style={styles.texts}>
        <Text style={styles.title}>Boîtier {deviceId}</Text>

        {status.online ? (
          <View style={styles.row}>
            <View style={[styles.dot, { backgroundColor: ledColor }]} />
            <Text style={styles.caption}>
              Connecté · LED {ledNames[level]} · v{status.fw}
            </Text>
          </View>
        ) : (
          // Hors ligne : on ne connaît plus la couleur réelle des LEDs.
          <Text style={styles.caption}>Hors ligne</Text>
        )}
      </View>

      <Ionicons name="settings-outline" size={20} color={colors.accentText} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.accentBackground,
    borderRadius: radius.card,
    padding: spacing.lg,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...typography.heading,
    color: colors.accentText,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  caption: {
    ...typography.label,
    color: colors.accentText,
  },
});
