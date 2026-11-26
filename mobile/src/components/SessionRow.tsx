import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { activities } from "@/constants/activities";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { formatDistance, formatDuration, formatShortDate } from "@/lib/format";
import type { SessionSummary } from "@/types/history";

type Props = {
  session: SessionSummary;
};

/** Une ligne de l'historique : activité, lieu, date, durée, distance, niveau atteint. */
export function SessionRow({ session }: Props) {
  const info = activities[session.activity];
  const duration = formatDuration(session.end_ts - session.start_ts);
  const interrupted = session.end_reason === "alert";

  return (
    <View style={styles.row}>
      <View style={styles.icon}>
        <Ionicons name={info.icon} size={20} color={colors.textPrimary} />
      </View>

      <View style={styles.texts}>
        <Text style={styles.title} numberOfLines={1}>
          {info.label} · {session.place}
        </Text>
        <Text style={styles.caption}>
          {formatShortDate(session.start_ts)} · {formatDistance(session.distance_km)} ·{" "}
          {interrupted ? "interrompue" : duration}
        </Text>
      </View>

      <View style={styles.right}>
        {/* Pastille : niveau le plus grave atteint pendant la sortie */}
        <View style={[styles.dot, { backgroundColor: getSafetyColors(session.max_level).solid }]} />
        <Text style={styles.caption}>
          {session.avg_temp_c === null ? "–" : `${Math.round(session.avg_temp_c)}°`}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.tile,
    padding: spacing.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.tile,
    alignItems: "center",
    justifyContent: "center",
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...typography.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  caption: {
    ...typography.label,
    color: colors.textSecondary,
  },
  right: {
    alignItems: "center",
    gap: spacing.xs,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
  },
});
