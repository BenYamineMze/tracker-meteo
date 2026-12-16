import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { IconSquare } from "@/components/IconSquare";
import { Screen } from "@/components/Screen";
import { Sparkline } from "@/components/Sparkline";
import { Tile } from "@/components/Tile";
import { TrackMap } from "@/components/TrackMap";
import { activities } from "@/constants/activities";
import { reasonAdvice, reasonLabels } from "@/constants/labels";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { useActivity } from "@/context/ActivityContext";
import { useMqtt } from "@/context/MqttContext";
import { useSession, type ActiveSession } from "@/context/SessionContext";
import { useShare } from "@/context/ShareContext";
import { useNow } from "@/hooks/useNow";
import { formatAgo, formatClock, formatDuration, formatSigned, formatTime } from "@/lib/format";
import { averageSpeedKmh, homeEstimate, MAX_ACCURACY_M, trackDistanceKm, type LatLon } from "@/lib/geo";
import type { Fix, LocationMode } from "@/lib/location";
import type { Position } from "@/types/mqtt";
import { analyzePressure } from "@/lib/pressure";
import { evaluate, worstLevel, type Evaluation } from "@/lib/safety";

/**
 * Sortie en cours : chrono, trace GPS, distance, altitude, retour à la maison,
 * heure de retour prévue et tendance de pression corrigée de l'altitude.
 */
export default function SortieScreen() {
  const { session, positions, end, home, resumedAfterS } = useSession();

  // Pas de sortie en cours : on invite à en démarrer une.
  if (session === null) {
    return (
      <Screen>
        <Text style={styles.title}>Sortie</Text>
        <View style={styles.empty}>
          <IconSquare icon="map-outline" tone="sky" size={56} />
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

  return (
    <ActiveSortie
      onEnd={() => end("user")}
      home={home}
      positions={positions}
      session={session}
      resumedAfterS={resumedAfterS}
    />
  );
}

/**
 * Message sur l'état du GPS, affiché sous la trace.
 * - pas encore de signal ;
 * - signal trop imprécis (fréquent à l'intérieur) : les points sont écartés ;
 * - un seul point : la trace n'apparaît qu'en se déplaçant (un point tous les 10 m) ;
 * - sinon : précision actuelle et nombre de points.
 */
function gpsStatus(lastFix: Fix | null, count: number, mode: LocationMode): { ok: boolean; message: string } {
  if (mode === "demo") return { ok: true, message: `Parcours de démonstration · ${count} points` };
  if (lastFix === null) return { ok: true, message: "Recherche du signal GPS…" };
  if (lastFix.acc_m > MAX_ACCURACY_M) {
    return {
      ok: false,
      message: `Position trop imprécise (± ${lastFix.acc_m} m) : les points ne sont pas enregistrés. Sors à l'extérieur, loin des bâtiments.`,
    };
  }
  if (count <= 1) {
    return {
      ok: true,
      message: `Position trouvée (± ${lastFix.acc_m} m). La trace se dessine quand tu te déplaces : un point tous les 10 m.`,
    };
  }
  return { ok: true, message: `GPS ± ${lastFix.acc_m} m · ${count} points` };
}

type ActiveProps = {
  session: ActiveSession;
  positions: Position[];
  home: LatLon | null;
  onEnd: () => void;
  /** Durée de l'interruption, si l'app a été fermée pendant la sortie. */
  resumedAfterS: number | null;
};

/** Écran d'une sortie en cours (séparé pour que les hooks ne soient appelés que dans ce cas). */
function ActiveSortie({ session, positions, home, onEnd, resumedAfterS }: ActiveProps) {
  const { profiles } = useActivity();
  const { telemetry, history } = useMqtt();
  const { lastFix, locationMode } = useSession();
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
  const gps = gpsStatus(lastFix, positions.length, locationMode);
  const altitude = last?.alt_m ?? null;
  const homeInfo = last && home ? homeEstimate(last, home, session.activity, averageSpeedKmh(positions)) : null;

  // Heure de retour prévue : temps restant, ou retard.
  const expected = session.expected_return_ts;
  const lateBy = expected !== null ? now - expected : null;

  // Couleur de la courbe : neutre tant qu'il n'y a pas de risque (D6).
  const trendColor = storm === "green" ? colors.textSecondary : getSafetyColors(storm).solid;
  const warning = getSafetyColors("orange");

  // Grande carte : couleur PLEINE du niveau (D6, D42), ou sombre tant qu'aucune mesure n'est arrivée.
  const heroBg = current !== null ? safety.solid : colors.inverse;
  const heroInk = current !== null ? safety.onSolid : colors.onInverse;
  const mainReason = current?.reasons[0];

  return (
    <Screen>
      <View style={styles.header}>
        <IconSquare icon={info.icon} tone="grey" size={36} />
        <Text style={styles.headerText}>{info.label} en cours</Text>
        {gps.ok && lastFix !== null && locationMode === "gps" && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>GPS ± {lastFix.acc_m} m</Text>
          </View>
        )}
      </View>

      {/* Chrono et niveau de sécurité dans la même grande carte */}
      <View style={[styles.hero, { backgroundColor: heroBg }]}>
        <View style={[styles.ring, { borderColor: heroInk }]} />
        <Text style={[styles.heroCaption, { color: heroInk }]}>Temps de sortie</Text>
        <Text style={[styles.clock, { color: heroInk }]}>{formatClock(now - session.started_ts)}</Text>
        {current !== null ? (
          <>
            <Text style={[styles.heroLevel, { color: heroInk }]}>
              {safety.label}
              {current.reasons.length > 0 && ` · ${current.reasons.map((r) => reasonLabels[r].toLowerCase()).join(", ")}`}
            </Text>
            <Text style={[styles.heroCaption, { color: heroInk }]}>
              {mainReason !== undefined ? `Conseil : ${reasonAdvice[mainReason]}` : "Bonne sortie"}
            </Text>
          </>
        ) : (
          <Text style={[styles.heroCaption, { color: heroInk }]}>En attente des mesures du boîtier…</Text>
        )}
      </View>

      {/* L'app a été fermée en pleine sortie (D36) : le dire, la surveillance a un trou. */}
      {resumedAfterS !== null && (
        <Text style={styles.resumed}>
          Sortie reprise : l&apos;app était fermée, rien n&apos;a été surveillé pendant{" "}
          {resumedAfterS < 60 ? "moins d'une minute" : formatDuration(resumedAfterS)}.
        </Text>
      )}

      {positions.length > 0 ? (
        <TrackMap positions={positions} />
      ) : (
        <View style={styles.waitingMap}>
          <Ionicons name="locate-outline" size={24} color={colors.textMuted} />
        </View>
      )}
      {/* Explique ce que fait le GPS : sans ça, un cadre vide avec un point ne veut rien dire. */}
      {(!gps.ok || positions.length <= 1 || locationMode === "demo") && (
        <View style={styles.row}>
          <Ionicons
            name={gps.ok ? "navigate-circle-outline" : "warning-outline"}
            size={16}
            color={gps.ok ? colors.textSecondary : getSafetyColors("orange").text}
          />
          <Text style={[styles.cardHint, { flex: 1 }, !gps.ok && { color: getSafetyColors("orange").text }]}>
            {gps.message}
          </Text>
        </View>
      )}

      <View style={styles.tiles}>
        <Tile label="Distance" icon="navigate-outline" value={distance.toFixed(2).replace(".", ",")} unit="km" tone="sky" />
        {altitude !== null && (
          <Tile label="Altitude" icon="trending-up-outline" value={String(Math.round(altitude))} unit="m" tone="violet" />
        )}
        {telemetry !== null && (
          <Tile label="Temp." icon="thermometer-outline" value={telemetry.temp_c.toFixed(1).replace(".", ",")} unit="°C" />
        )}
      </View>

      {/* Retour : heure prévue et maison */}
      <View style={styles.card}>
        <View style={styles.row}>
          <IconSquare icon="time-outline" tone="sky" size={36} />
          {expected === null || lateBy === null ? (
            <Text style={styles.rowText}>Pas d&apos;heure de retour prévue</Text>
          ) : lateBy > 0 ? (
            // Le retard est une information de sécurité : couleur orange (D6).
            <Text style={[styles.rowText, { color: warning.text, fontWeight: "600" }]}>
              En retard de {formatDuration(lateBy)} (retour prévu à {formatTime(expected)})
            </Text>
          ) : (
            <View style={styles.rowTexts}>
              <Text style={styles.rowTitle}>Retour prévu à {formatTime(expected)}</Text>
              <Text style={styles.cardHint}>dans {formatDuration(-lateBy)}</Text>
            </View>
          )}
        </View>
        <View style={styles.row}>
          <IconSquare icon="home-outline" tone="violet" size={36} />
          <Text style={styles.rowText}>
            {homeInfo !== null
              ? `Maison à ${homeInfo.distance_km.toFixed(1).replace(".", ",")} km · environ ${formatDuration(homeInfo.eta_min * 60)}`
              : home === null
                ? "Maison non définie (onglet Réglages)"
                : "Calcul en attente de la position…"}
          </Text>
        </View>
      </View>

      <View style={styles.pressureCard}>
        <View style={styles.cardHeader}>
          <Text style={[styles.cardLabel, { color: colors.skyText }]}>Tendance de pression</Text>
          <Text style={[styles.cardLabel, { color: storm === "green" ? colors.accent : trendColor }]}>
            {pressure.enough ? `${formatSigned(pressure.trend)} hPa/h` : "calcul en cours…"}
          </Text>
        </View>
        <Sparkline values={pressure.series.map((p) => p.hpa)} color={storm === "green" ? colors.accent : trendColor} />
        <Text style={[styles.cardHint, { color: colors.skyText }]}>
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
          <Ionicons name="alert-circle" size={20} color={getSafetyColors("red").onSolid} />
          <Text style={[styles.sosText, { color: getSafetyColors("red").onSolid }]}>SOS (maintenir)</Text>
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
  resumed: {
    ...typography.label,
    fontSize: 13,
    color: getSafetyColors("orange").text,
    backgroundColor: getSafetyColors("orange").background,
    borderRadius: radius.tile,
    padding: spacing.md,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  empty: {
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.xl,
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
  badge: {
    marginLeft: "auto",
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingVertical: 4,
    paddingHorizontal: spacing.md,
  },
  badgeText: {
    ...typography.label,
    color: colors.textSecondary,
  },
  hero: {
    borderRadius: radius.card + 2,
    padding: spacing.lg,
    gap: 2,
    overflow: "hidden",
  },
  ring: {
    position: "absolute",
    right: -50,
    bottom: -50,
    width: 170,
    height: 170,
    borderRadius: radius.pill,
    borderWidth: 22,
    opacity: 0.1,
  },
  heroCaption: {
    fontSize: 14,
  },
  heroLevel: {
    fontSize: 17,
    fontWeight: "600",
  },
  rowTexts: {
    flex: 1,
  },
  rowTitle: {
    ...typography.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  pressureCard: {
    backgroundColor: colors.sky,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  headerText: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  clock: {
    fontSize: 48,
    fontWeight: "300",
    fontVariant: ["tabular-nums"], // chiffres de largeur fixe : le chrono ne « tremble » pas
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
    backgroundColor: getSafetyColors("red").solid,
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
