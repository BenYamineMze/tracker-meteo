import { StyleSheet, Text, View } from "react-native";

import { IconSquare } from "@/components/IconSquare";
import { activities } from "@/constants/activities";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { formatDistance, formatDuration, formatShortDate } from "@/lib/format";
import type { SessionSummary } from "@/types/history";
import type { SafetyLevel } from "@/types/mqtt";

/** Texte court du badge, selon le niveau le plus grave atteint. */
const badgeLabels: Record<SafetyLevel, string> = { green: "OK", orange: "Vigilance", red: "Alerte" };

type Props = {
  session: SessionSummary;
};

/** Une ligne de l'historique : activité, lieu, date, durée, distance, niveau atteint. */
export function SessionRow({ session }: Props) {
  const info = activities[session.activity];
  const duration = formatDuration(session.end_ts - session.start_ts);
  const interrupted = session.end_reason === "alert";
  const safety = getSafetyColors(session.max_level);

  return (
    <View style={styles.row}>
      <IconSquare icon={info.icon} tone="sky" size={40} />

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
        {/* Badge : niveau le plus grave atteint pendant la sortie */}
        <View style={[styles.badge, { backgroundColor: safety.background }]}>
          <Text style={[styles.badgeText, { color: safety.text }]}>{badgeLabels[session.max_level]}</Text>
        </View>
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
    alignItems: "flex-end",
    gap: spacing.xs,
  },
  badge: {
    borderRadius: radius.pill,
    paddingVertical: 2,
    paddingHorizontal: spacing.sm,
  },
  badgeText: {
    ...typography.label,
    fontWeight: "600",
  },
});
