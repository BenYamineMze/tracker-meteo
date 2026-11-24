import Ionicons from "@expo/vector-icons/Ionicons";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { activities } from "@/constants/activities";
import { reasonLabels } from "@/constants/labels";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { useNow } from "@/hooks/useNow";
import { formatAgo, formatDuration, formatTime } from "@/lib/format";
import { worstLevel } from "@/lib/safety";
import { formatShareCode, mapLink } from "@/lib/share";
import type { SafetyLevel } from "@/types/mqtt";
import type { ShareAlert, ShareStatus } from "@/types/share";

type Props = {
  code: string;
  status: ShareStatus | undefined;
  alert: ShareAlert | undefined;
  /** Grand format pour l'écran à la maison (tablette, télé). */
  large?: boolean;
  onRemove?: () => void;
};

/** Au-delà de ce délai sans nouvelles pendant une sortie, on le signale au proche. */
const STALE_AFTER_S = 60;
/** Une alerte plus ancienne n'est plus mise en avant. */
const ALERT_VISIBLE_S = 2 * 60 * 60;

const policyLabels = {
  never: "jamais",
  alert: "en cas d'alerte",
  always: "pendant la sortie",
} as const;

/**
 * Situation d'une personne suivie, vue par un proche (D13 à D15).
 * Le retard est calculé ICI, chez le proche : il est signalé même si le
 * téléphone du sportif ne répond plus.
 */
export function FollowedPersonCard({ code, status, alert, large = false, onRemove }: Props) {
  const now = useNow();
  const s = large ? bigStyles : smallStyles;

  // Alerte récente, mise en avant en haut de la carte.
  const recentAlert = alert && now - alert.ts < ALERT_VISIBLE_S ? alert : undefined;

  // Situation résumée par une couleur : la plus grave entre le niveau partagé,
  // un retard, une absence de nouvelles et une alerte récente.
  let overall: SafetyLevel = "green";
  let late = 0;
  let stale = 0;
  if (status?.active) {
    overall = status.level;
    if (status.expected_return_ts !== null && now > status.expected_return_ts) {
      late = now - status.expected_return_ts;
      overall = worstLevel(overall, "orange");
    }
    if (now - status.ts > STALE_AFTER_S) {
      stale = now - status.ts;
      overall = worstLevel(overall, "orange");
    }
  }
  if (recentAlert && recentAlert.type !== "ok") overall = worstLevel(overall, recentAlert.level);
  const safety = getSafetyColors(overall);
  // Position : celle de l'alerte récente en priorité, sinon celle du statut.
  const position = recentAlert?.position ?? (status?.active ? status.position : null);

  return (
    <View style={[s.card, status?.active && { borderColor: safety.solid, borderWidth: 2 }]}>
      <View style={styles.header}>
        <View style={[styles.dot, { backgroundColor: status?.active ? safety.solid : colors.border }]} />
        <Text style={s.name} numberOfLines={1}>
          {status?.name ?? "En attente…"}
        </Text>
        <Text style={styles.code}>{formatShareCode(code)}</Text>
        {onRemove && (
          <Pressable onPress={onRemove} accessibilityLabel="Ne plus suivre" hitSlop={8}>
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        )}
      </View>

      {recentAlert && (
        <View style={[styles.banner, { backgroundColor: getSafetyColors(recentAlert.level).background }]}>
          <Ionicons
            name={recentAlert.type === "sos" ? "alert-circle" : recentAlert.type === "ok" ? "checkmark-circle" : "thunderstorm"}
            size={large ? 28 : 20}
            color={getSafetyColors(recentAlert.level).text}
          />
          <Text style={[s.bannerText, { color: getSafetyColors(recentAlert.level).text }]}>
            {recentAlert.message} · {formatAgo(now - recentAlert.ts)}
          </Text>
        </View>
      )}

      {status === undefined ? (
        <Text style={s.line}>
          Aucune nouvelle pour l&apos;instant. Vérifie le code, ou attends que la personne ouvre l&apos;app.
        </Text>
      ) : !status.active ? (
        <Text style={s.line}>Pas de sortie en cours · dernière nouvelle {formatAgo(now - status.ts)}</Text>
      ) : (
        <>
          <Text style={s.line}>
            {activities[status.activity].label} depuis {formatDuration(now - status.started_ts)}
          </Text>
          <Text style={[s.line, { color: getSafetyColors(status.level).text, fontWeight: "600" }]}>
            {getSafetyColors(status.level).label}
            {status.reasons.length > 0 && ` · ${status.reasons.map((r) => reasonLabels[r]).join(", ")}`}
          </Text>

          {status.expected_return_ts !== null && (
            <Text style={[s.line, late > 0 && { color: getSafetyColors("orange").text, fontWeight: "600" }]}>
              {late > 0
                ? `En retard de ${formatDuration(late)} (retour prévu à ${formatTime(status.expected_return_ts)})`
                : `Retour prévu à ${formatTime(status.expected_return_ts)}`}
            </Text>
          )}

          {status.home !== null && (
            <Text style={s.line}>
              À {status.home.distance_km.toFixed(1).replace(".", ",")} km de la maison · environ{" "}
              {formatDuration(status.home.eta_min * 60)}
            </Text>
          )}

          {stale > 0 && (
            <Text style={[s.line, { color: getSafetyColors("orange").text, fontWeight: "600" }]}>
              Pas de nouvelles depuis {formatDuration(stale)} (téléphone éteint ou sans réseau ?)
            </Text>
          )}

          {position ? (
            <Pressable onPress={() => Linking.openURL(mapLink(position.lat, position.lon))} hitSlop={4}>
              <Text style={[s.line, styles.link]}>
                Voir la position sur la carte · {formatAgo(now - position.ts)}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.hint}>
              Position partagée : {policyLabels[status.position_policy]}
            </Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
  },
  code: {
    ...typography.label,
    color: colors.textMuted,
    fontVariant: ["tabular-nums"],
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.tile,
    padding: spacing.md,
  },
  link: {
    color: colors.accent,
  },
  hint: {
    ...typography.label,
    color: colors.textMuted,
  },
});

const smallStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: "transparent",
    padding: spacing.lg,
    gap: spacing.sm,
  },
  name: {
    ...typography.heading,
    color: colors.textPrimary,
    flex: 1,
  },
  line: {
    ...typography.body,
    color: colors.textPrimary,
  },
  bannerText: {
    ...typography.body,
    fontWeight: "600",
    flex: 1,
  },
});

const bigStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: "transparent",
    padding: spacing.xl,
    gap: spacing.md,
  },
  name: {
    ...typography.title,
    fontSize: 32,
    color: colors.textPrimary,
    flex: 1,
  },
  line: {
    ...typography.body,
    fontSize: 20,
    color: colors.textPrimary,
  },
  bannerText: {
    ...typography.body,
    fontSize: 22,
    fontWeight: "600",
    flex: 1,
  },
});
