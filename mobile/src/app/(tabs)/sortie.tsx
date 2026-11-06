import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MetricTile } from "@/components/MetricTile";
import { Screen } from "@/components/Screen";
import { Sparkline } from "@/components/Sparkline";
import { TrackMap } from "@/components/TrackMap";
import { activities } from "@/constants/activities";
import { reasonLabels } from "@/constants/labels";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { useActivity } from "@/context/ActivityContext";
import { useNow } from "@/hooks/useNow";
import { formatClock, formatSigned } from "@/lib/format";
import { reliablePositions, trackDistanceKm } from "@/lib/geo";
import { correctedSeries, stormLevel, trendHpaPerHour } from "@/lib/pressure";
import { evaluate, worstLevel } from "@/lib/safety";
import { mockPositions, mockSessionStart, mockTelemetry, mockTelemetryHistory } from "@/mocks";

/**
 * Sortie en cours : chrono, trace GPS, distance, altitude et tendance de pression.
 * Pour l'instant alimentée par une sortie simulée (src/mocks).
 */
export default function SortieScreen() {
  const { activity, profiles } = useActivity();
  const now = useNow();

  // Plus tard : messages reçus (T1) et positions GPS du téléphone (T8).
  const telemetry = mockTelemetry;
  const positions = reliablePositions(mockPositions);
  const startTs = mockSessionStart.ts;

  // Tendance de pression corrigée de l'altitude → risque d'orage (D7).
  const series = correctedSeries(mockTelemetryHistory, positions);
  const trend = trendHpaPerHour(series);
  const storm = stormLevel(trend);

  // Niveau affiché : le plus grave entre les seuils de l'activité et le risque d'orage.
  const evaluation = evaluate(telemetry, profiles[activity]);
  const level = worstLevel(evaluation.level, storm);
  const reasons = storm === "green" ? evaluation.reasons : ["storm" as const, ...evaluation.reasons];
  const safety = getSafetyColors(level);

  const distance = trackDistanceKm(positions);
  const altitude = positions.length > 0 ? positions[positions.length - 1].alt_m : 0;
  // Couleur de la courbe : neutre tant qu'il n'y a pas de risque (D6).
  const trendColor = storm === "green" ? colors.textSecondary : getSafetyColors(storm).solid;

  return (
    <Screen>
      <View style={styles.header}>
        <Ionicons name={activities[activity].icon} size={20} color={colors.textPrimary} />
        <Text style={styles.headerText}>{activities[activity].label} en cours</Text>
      </View>

      <Text style={styles.clock}>{formatClock(now - startTs)}</Text>

      {/* Niveau de sécurité actuel, en pastille */}
      <View style={[styles.pill, { backgroundColor: safety.background }]}>
        <View style={[styles.dot, { backgroundColor: safety.solid }]} />
        <Text style={[styles.pillText, { color: safety.text }]}>
          {safety.label}
          {reasons.length > 0 && ` · ${reasons.map((r) => reasonLabels[r]).join(", ")}`}
        </Text>
      </View>

      <TrackMap positions={positions} />

      <View style={styles.tiles}>
        <MetricTile label="Distance" icon="navigate-outline" value={distance} unit="km" decimals={2} />
        <MetricTile label="Altitude" icon="trending-up-outline" value={altitude} unit="m" />
        <MetricTile label="Temp." icon="thermometer-outline" value={telemetry.temp_c} unit="°C" decimals={1} />
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardLabel}>Pression (niveau de la mer)</Text>
          <Text style={[styles.cardLabel, { color: trendColor }]}>{formatSigned(trend)} hPa/h</Text>
        </View>
        <Sparkline values={series.map((p) => p.hpa)} color={trendColor} />
        <Text style={styles.cardHint}>
          Corrigée de l&apos;altitude : une montée ne déclenche pas de fausse alerte.
        </Text>
      </View>

      {/* Plus tard : publication de T7 `session` (end, reason: "user") */}
      <Pressable
        style={({ pressed }) => [styles.stopButton, pressed && styles.pressed]}
        onPress={() => router.navigate("/")}
      >
        <Ionicons name="stop" size={18} color={colors.onInverse} />
        <Text style={styles.stopText}>Terminer la sortie</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  headerText: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  clock: {
    ...typography.display,
    fontSize: 44,
    color: colors.textPrimary,
    fontVariant: ["tabular-nums"], // chiffres de largeur fixe : le chrono ne « tremble » pas
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: spacing.sm,
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  pillText: {
    ...typography.label,
    fontSize: 13,
  },
  tiles: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  cardLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  cardHint: {
    ...typography.label,
    color: colors.textMuted,
  },
  stopButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.inverse,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 2,
  },
  pressed: {
    opacity: 0.8,
  },
  stopText: {
    ...typography.body,
    fontWeight: "600",
    color: colors.onInverse,
  },
});
