import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { MetricTile } from "@/components/MetricTile";
import { Screen } from "@/components/Screen";
import { Sparkline } from "@/components/Sparkline";
import { TrackMap } from "@/components/TrackMap";
import { activities } from "@/constants/activities";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { loadCredentials } from "@/lib/credentials";
import { formatDistance, formatDuration, formatShortDate, formatTime } from "@/lib/format";
import { fetchSessionDetail, HistoryError } from "@/lib/historyApi";
import type { SessionDetail } from "@/types/history";
import type { SafetyLevel } from "@/types/mqtt";

const levelNames: Record<SafetyLevel, string> = { green: "Vert", orange: "Orange", red: "Rouge" };

/**
 * Détail d'une sortie terminée (D29), ouvert en touchant une ligne de l'Historique.
 *
 * Tout vient de l'API Historique (GET /v1/sessions/<id>) :
 *   - le résumé (durée, distance, température moyenne, niveau le plus grave) ;
 *   - la trace GPS, si la sortie a moins de 7 jours (au-delà, elle est effacée) ;
 *   - les courbes de température, d'humidité et de pression mesurées par le boîtier ;
 *   - les alertes déclenchées pendant la sortie.
 */
export default function SortieDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Si l'écran se ferme avant la réponse, je n'écris plus dans un état disparu.
    let active = true;
    (async () => {
      const credentials = await loadCredentials();
      try {
        if (credentials === null) throw new HistoryError("Connecte-toi dans Réglages > Compte.");
        const result = await fetchSessionDetail(credentials, id);
        if (active) setDetail(result);
      } catch (e) {
        // Sortie tout juste terminée : le serveur calcule encore son résumé.
        const message = e instanceof HistoryError ? e.message : "Détail indisponible.";
        if (active) setError(`${message} Si la sortie vient de se terminer, réessaie dans quelques secondes.`);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <Screen>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} accessibilityLabel="Retour" hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle}>Détail de la sortie</Text>
      </View>

      {detail === null && error === null && <ActivityIndicator style={styles.loader} />}
      {error !== null && <Text style={styles.message}>{error}</Text>}
      {detail !== null && <DetailContent detail={detail} />}
    </Screen>
  );
}

function DetailContent({ detail }: { detail: SessionDetail }) {
  const { session, positions, telemetry, alerts } = detail;
  const info = activities[session.activity];
  const safety = getSafetyColors(session.max_level);

  return (
    <>
      {/* En-tête : activité, date, comment la sortie s'est terminée */}
      <View style={styles.card}>
        <View style={styles.row}>
          <Ionicons name={info.icon} size={22} color={colors.textPrimary} />
          <Text style={styles.heading}>
            {info.label} · {session.place}
          </Text>
        </View>
        <Text style={styles.caption}>
          {formatShortDate(session.start_ts)}, de {formatTime(session.start_ts)} à {formatTime(session.end_ts)}
        </Text>
        <View style={[styles.badge, { backgroundColor: safety.background }]}>
          <View style={[styles.dot, { backgroundColor: safety.solid }]} />
          <Text style={[styles.badgeText, { color: safety.text }]}>
            Niveau le plus grave : {levelNames[session.max_level]}
            {session.end_reason === "alert" ? " · interrompue par une alerte" : ""}
          </Text>
        </View>
      </View>

      {/* Chiffres clés */}
      <View style={styles.tiles}>
        <MetricTile label="Distance" icon="navigate-outline" value={session.distance_km} unit="km" decimals={2} />
        {session.avg_temp_c !== null && (
          <MetricTile label="Temp. moy." icon="thermometer-outline" value={session.avg_temp_c} unit="°C" decimals={1} />
        )}
      </View>
      <Text style={styles.caption}>Durée : {formatDuration(session.end_ts - session.start_ts)}</Text>

      {/* Trace GPS */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Trace GPS</Text>
        {positions.length > 0 ? (
          <TrackMap positions={positions} height={240} />
        ) : (
          <Text style={styles.message}>
            {detail.positions_expired
              ? "Trace effacée : les positions ne sont gardées que 7 jours, pour protéger ta vie privée. Le résumé, lui, reste."
              : "Aucun point GPS assez précis pour cette sortie."}
          </Text>
        )}
        {positions.length > 0 && (
          <Text style={styles.caption}>
            {positions.length} points · {formatDistance(session.distance_km)}
          </Text>
        )}
      </View>

      {/* Courbes mesurées par le boîtier */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Mesures du boîtier</Text>
        {telemetry.length > 1 ? (
          <>
            <Chart title="Température" unit="°C" values={telemetry.map((m) => m.temp_c)} color="#E07A1F" decimals={1} />
            <Chart title="Humidité" unit="%" values={telemetry.map((m) => m.hum_pct)} color={colors.accent} decimals={0} />
            <Chart title="Pression" unit="hPa" values={telemetry.map((m) => m.press_hpa)} color="#7A4FD6" decimals={1} />
          </>
        ) : (
          <Text style={styles.message}>Pas assez de mesures du boîtier pendant cette sortie.</Text>
        )}
      </View>

      {/* Alertes */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Alertes</Text>
        {alerts.length === 0 ? (
          <Text style={styles.message}>Aucune alerte pendant cette sortie.</Text>
        ) : (
          alerts.map((alert) => (
            <View key={alert.ts} style={[styles.alert, { backgroundColor: getSafetyColors(alert.level).background }]}>
              <Ionicons name="thunderstorm-outline" size={18} color={getSafetyColors(alert.level).text} />
              <Text style={[styles.alertText, { color: getSafetyColors(alert.level).text }]}>
                {formatTime(alert.ts)} · {alert.message}
              </Text>
            </View>
          ))
        )}
      </View>
    </>
  );
}

type ChartProps = {
  title: string;
  unit: string;
  values: number[];
  color: string;
  decimals: number;
};

/** Une courbe avec son minimum et son maximum : on voit la tendance ET les valeurs. */
function Chart({ title, unit, values, color, decimals }: ChartProps) {
  const min = Math.min(...values).toFixed(decimals).replace(".", ",");
  const max = Math.max(...values).toFixed(decimals).replace(".", ",");
  return (
    <View style={styles.card}>
      <View style={styles.chartHeader}>
        <Text style={styles.chartTitle}>{title}</Text>
        <Text style={styles.caption}>
          min {min} · max {max} {unit}
        </Text>
      </View>
      <Sparkline values={values} color={color} height={56} />
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  topTitle: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  loader: {
    marginTop: spacing.xl,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  heading: {
    ...typography.heading,
    color: colors.textPrimary,
    flex: 1,
  },
  caption: {
    ...typography.label,
    fontSize: 13,
    color: colors.textSecondary,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    alignSelf: "flex-start",
    borderRadius: radius.pill,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  badgeText: {
    ...typography.label,
    fontSize: 13,
  },
  tiles: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  section: {
    gap: spacing.sm,
  },
  sectionLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  message: {
    ...typography.label,
    fontSize: 13,
    color: colors.textSecondary,
    backgroundColor: colors.surface,
    borderRadius: radius.tile,
    padding: spacing.md,
  },
  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  chartTitle: {
    ...typography.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  alert: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.tile,
    padding: spacing.md,
  },
  alertText: {
    ...typography.label,
    fontSize: 13,
    flex: 1,
  },
});
