import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import type { Connection } from "@/context/MqttContext";
import type { DeviceStatus, SafetyLevel } from "@/types/mqtt";

type Props = {
  deviceId: string;
  /** Connexion de l'APP au broker. */
  connection: Connection;
  /** Dernier message reçu sur le topic T2 `status` (null : rien reçu). */
  status: DeviceStatus | null;
  /** Couleur réellement affichée par les LEDs (topic T3 `state`, null : inconnue). */
  level: SafetyLevel | null;
};

const ledNames: Record<SafetyLevel, string> = {
  green: "verte",
  orange: "orange",
  red: "rouge",
};

/** Carte résumant l'état du boîtier : connexion et couleur des LEDs. */
export function DeviceCard({ deviceId, connection, status, level }: Props) {
  // Texte à afficher quand on ne peut pas montrer l'état du boîtier.
  // L'ordre compte : sans broker, on ne sait rien du boîtier.
  let unavailable: string | null = null;
  if (connection === "connecting") unavailable = "Connexion au broker…";
  else if (connection === "offline") unavailable = "App non connectée au broker";
  else if (status === null) unavailable = "En attente du boîtier…";
  // Hors ligne : on ne connaît plus la couleur réelle des LEDs.
  else if (!status.online) unavailable = "Hors ligne";

  return (
    <View style={styles.card}>
      <View style={styles.icon}>
        <Ionicons name="hardware-chip-outline" size={22} color={colors.accentText} />
      </View>

      <View style={styles.texts}>
        <Text style={styles.title}>Boîtier {deviceId}</Text>

        {unavailable !== null || status === null || !status.online ? (
          <Text style={styles.caption}>{unavailable}</Text>
        ) : (
          <View style={styles.row}>
            {level !== null && (
              <View style={[styles.dot, { backgroundColor: getSafetyColors(level).solid }]} />
            )}
            <Text style={styles.caption}>
              Connecté · LED {level !== null ? ledNames[level] : "inconnue"} · v{status.fw}
            </Text>
          </View>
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
