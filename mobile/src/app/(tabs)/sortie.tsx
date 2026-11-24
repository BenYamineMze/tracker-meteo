import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MetricTile } from "@/components/MetricTile";
import { Screen } from "@/components/Screen";
import { Sparkline } from "@/components/Sparkline";
import { TrackMap } from "@/components/TrackMap";
import { activities } from "@/constants/activities";
import { reasonLabels } from "@/constants/labels";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { useActivity } from "@/context/ActivityContext";
import { useMqtt } from "@/context/MqttContext";
import { useSession, type ActiveSession } from "@/context/SessionContext";
import { useShare } from "@/context/ShareContext";
import { useNow } from "@/hooks/useNow";
import { formatAgo, formatClock, formatDuration, formatSigned, formatTime } from "@/lib/format";
import { averageSpeedKmh, homeEstimate, trackDistanceKm, type LatLon } from "@/lib/geo";
import type { Position } from "@/types/mqtt";
import { analyzePressure } from "@/lib/pressure";
import { evaluate, worstLevel, type Evaluation } from "@/lib/safety";

/**
 * Sortie en cours : chrono, trace GPS, distance, altitude, retour à la maison,
 * heure de retour prévue et tendance de pression corrigée de l'altitude.
 */
export default function SortieScreen() {
  const { session, positions, end, home } = useSession();

  // Pas de sortie en cours : on invite à en démarrer une.
  if (session === null) {
    return (
      <Screen>
        <Text style={styles.title}>Sortie</Text>
        <View style={styles.empty}>
          <Ionicons name="map-outline" size={32} color={colors.textSecondary} />
          <Text style={styles.emptyTitle}>Aucune sortie en cours</Text>
          <Text style={styles.emptyText}>
            Démarre une sortie pour suivre ton parcours, ton retour à la maison et la météo en route.
          </Text>
          <Pressable
            style={({ pressed }) => [styles.mainButton, pressed && styles.pressed]}
            onPress={() => router.push("/demarrer")}
          >
            <Ionicons name="play" size={18} color={colors.onInverse} />
            <Text style={styles.mainButtonText}>Démarrer une sortie</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  return <ActiveSortie onEnd={() => end("user")} home={home} positions={positions} session={session} />;
}

type ActiveProps = {
  session: ActiveSession;
  positions: Position[];
  home: LatLon | null;
  onEnd: () => void;
};

/** Écran d'une sortie en cours (séparé pour que les hooks ne soient appelés que dans ce cas). */
function ActiveSortie({ session, positions, home, onEnd }: ActiveProps) {
  const { profiles } = useActivity();
  const { telemetry, history } = useMqtt();
  const { sendSos, sendOk, policy } = useShare();
  const now = useNow();
  // Dernier message envoyé aux proches, pour confirmer l'envoi à l'écran.
  const [sent, setSent] = useState<{ type: "sos" | "ok"; ts: number } | null>(null);
  const info = activities[session.activity];

  // Tendance de pression → risque d'orage (D7), même calcul que la surveillance
  // d'orage (StormWatch), CORRIGÉE de l'altitude grâce aux positions de la sortie.
  const pressure = analyzePressure(history, positions);
  const storm = pressure.level;

  // Niveau affiché : le plus grave entre les seuils de l'activité et le risque d'orage.
  let current: Evaluation | null = null;
  if (telemetry !== null) {
    const evaluation = evaluate(telemetry, profiles[session.activity]);
    current = {
      level: worstLevel(evaluation.level, storm),
      reasons: storm === "green" ? evaluation.reasons : ["storm", ...evaluation.reasons],
    };
  }
  const safety = getSafetyColors(current?.level ?? "green");

  const last = positions[positions.length - 1];
  const distance = trackDistanceKm(positions);
  const altitude = last?.alt_m ?? null;
  const homeInfo = last && home ? homeEstimate(last, home, session.activity, averageSpeedKmh(positions)) : null;

  // Heure de retour prévue : temps restant, ou retard.
  const expected = session.expected_return_ts;
  const lateBy = expected !== null ? now - expected : null;

  // Couleur de la courbe : neutre tant qu'il n'y a pas de risque (D6).
  const trendColor = storm === "green" ? colors.textSecondary : getSafetyColors(storm).solid;
  const warning = getSafetyColors("orange");

  return (
    <Screen>
      <View style={styles.header}>
        <Ionicons name={info.icon} size={20} color={colors.textPrimary} />
        <Text style={styles.headerText}>{info.label} en cours</Text>
      </View>

      <Text style={styles.clock}>{formatClock(now - session.started_ts)}</Text>

      {/* Niveau de sécurité actuel, en pastille (neutre tant qu'aucune mesure n'est arrivée) */}
      {current !== null ? (
        <View style={[styles.pill, { backgroundColor: safety.background }]}>
          <View style={[styles.dot, { backgroundColor: safety.solid }]} />
          <Text style={[styles.pillText, { color: safety.text }]}>
            {safety.label}
            {current.reasons.length > 0 && ` · ${current.reasons.map((r) => reasonLabels[r]).join(", ")}`}
          </Text>
        </View>
      ) : (
        <View style={[styles.pill, { backgroundColor: colors.surface }]}>
          <Text style={[styles.pillText, { color: colors.textSecondary }]}>En attente des mesures du boîtier…</Text>
        </View>
      )}

      {positions.length > 0 ? (
        <TrackMap positions={positions} />
      ) : (
        <View style={styles.waitingMap}>
          <Text style={styles.cardHint}>Recherche de la position…</Text>
        </View>
      )}

      <View style={styles.tiles}>
        <MetricTile label="Distance" icon="navigate-outline" value={distance} unit="km" decimals={2} />
        {altitude !== null && (
          <MetricTile label="Altitude" icon="trending-up-outline" value={altitude} unit="m" />
        )}
        {telemetry !== null && (
          <MetricTile label="Temp." icon="thermometer-outline" value={telemetry.temp_c} unit="°C" decimals={1} />
        )}
      </View>

      {/* Retour : heure prévue et maison */}
      <View style={styles.card}>
        <View style={styles.row}>
          <Ionicons name="time-outline" size={18} color={colors.textSecondary} />
          {expected === null || lateBy === null ? (
            <Text style={styles.rowText}>Pas d&apos;heure de retour prévue</Text>
          ) : lateBy > 0 ? (
            // Le retard est une information de sécurité : couleur orange (D6).
            <Text style={[styles.rowText, { color: warning.text, fontWeight: "600" }]}>
              En retard de {formatDuration(lateBy)} (retour prévu à {formatTime(expected)})
            </Text>
          ) : (
            <Text style={styles.rowText}>
              Retour prévu à {formatTime(expected)} · dans {formatDuration(-lateBy)}
            </Text>
          )}
        </View>
        <View style={styles.row}>
          <Ionicons name="home-outline" size={18} color={colors.textSecondary} />
          <Text style={styles.rowText}>
            {homeInfo !== null
              ? `Maison à ${homeInfo.distance_km.toFixed(1).replace(".", ",")} km · environ ${formatDuration(homeInfo.eta_min * 60)}`
              : home === null
                ? "Maison non définie (onglet Réglages)"
                : "Calcul en attente de la position…"}
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardLabel}>Tendance de pression</Text>
          <Text style={[styles.cardLabel, { color: trendColor }]}>
            {pressure.enough ? `${formatSigned(pressure.trend)} hPa/h` : "calcul en cours…"}
          </Text>
        </View>
        <Sparkline values={pressure.series.map((p) => p.hpa)} color={trendColor} />
        <Text style={styles.cardHint}>
          {!pressure.enough
            ? "Il faut au moins une minute de mesures pour estimer une tendance."
            : altitude !== null
              ? "Corrigée de l'altitude : une montée ne déclenche pas de fausse alerte."
              : "Altitude indisponible : pression brute, sans correction."}
        </Text>
      </View>

      {/* Messages aux proches (T10). Le SOS demande un appui long : pas de déclenchement par erreur. */}
      <View style={styles.proches}>
        <Pressable
          style={({ pressed }) => [styles.sosButton, pressed && styles.pressed]}
          onLongPress={() => {
            sendSos();
            setSent({ type: "sos", ts: Math.floor(Date.now() / 1000) });
          }}
          delayLongPress={1000}
          accessibilityLabel="SOS : maintenir pour prévenir tes proches"
        >
          <Ionicons name="alert-circle" size={20} color={getSafetyColors("red").text} />
          <Text style={[styles.sosText, { color: getSafetyColors("red").text }]}>SOS (maintenir)</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.okButton, pressed && styles.pressed]}
          onPress={() => {
            sendOk();
            setSent({ type: "ok", ts: Math.floor(Date.now() / 1000) });
          }}
        >
          <Ionicons name="checkmark-circle-outline" size={20} color={colors.textPrimary} />
          <Text style={styles.okText}>Tout va bien</Text>
        </Pressable>
      </View>
      {sent !== null && (
        <Text style={styles.cardHint}>
          {sent.type === "sos" ? "SOS envoyé à tes proches" : "« Tout va bien » envoyé"} ·{" "}
          {formatAgo(now - sent.ts)}
          {sent.type === "sos" && policy !== "never" && " · ta position est partagée jusqu'à la fin de la sortie"}
        </Text>
      )}

      {/* Publie la fin de sortie (T7, reason: "user") */}
      <Pressable
        style={({ pressed }) => [styles.mainButton, pressed && styles.pressed]}
        onPress={() => {
          onEnd();
          router.navigate("/");
        }}
      >
        <Ionicons name="stop" size={18} color={colors.onInverse} />
        <Text style={styles.mainButtonText}>Terminer la sortie</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  empty: {
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.xl,
  },
  emptyTitle: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  emptyText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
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
  waitingMap: {
    height: 160,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  rowText: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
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
  proches: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  sosButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    backgroundColor: getSafetyColors("red").background,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
  },
  sosText: {
    ...typography.body,
    fontWeight: "600",
  },
  okButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
  },
  okText: {
    ...typography.body,
    color: colors.textPrimary,
  },
  mainButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.inverse,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 2,
    paddingHorizontal: spacing.xl,
  },
  pressed: {
    opacity: 0.8,
  },
  mainButtonText: {
    ...typography.body,
    fontWeight: "600",
    color: colors.onInverse,
  },
});
