import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { PositionMap } from "@/components/PositionMap";
import { activities } from "@/constants/activities";
import { reasonLabels } from "@/constants/labels";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { useMqtt } from "@/context/MqttContext";
import { useShare } from "@/context/ShareContext";
import { useNow } from "@/hooks/useNow";
import { formatAgo, formatDistance, formatDuration, formatTime } from "@/lib/format";
import { worstLevel } from "@/lib/safety";
import { formatShareCode } from "@/lib/share";
import type { SafetyLevel } from "@/types/mqtt";
import type { ShareAlert, ShareRequest, ShareStatus, ShareWeather } from "@/types/share";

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

const trendLabels: Record<NonNullable<ShareWeather["press_trend"]>, string> = {
  falling: "pression en baisse",
  stable: "pression stable",
  rising: "pression en hausse",
};

/** Sans réponse du sportif après ce délai, on suppose que son app est fermée. */
const ANSWER_TIMEOUT_S = 2 * 60;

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

          {/* Météo sur place, mesurée par son boîtier (D31) */}
          {status.weather ? (
            <Text style={[s.line, status.weather.press_trend === "falling" && styles.warning]}>
              {status.weather.temp_c.toFixed(1).replace(".", ",")} °C · {status.weather.hum_pct} %
              {status.weather.press_trend !== null && ` · ${trendLabels[status.weather.press_trend]}`}
            </Text>
          ) : null}

          {/* Distance, vitesse et boîtier (D31) */}
          {status.distance_km !== undefined && (
            <Text style={styles.hint}>
              {formatDistance(status.distance_km)} parcourus
              {status.speed_kmh ? ` · ${status.speed_kmh.toFixed(1).replace(".", ",")} km/h de moyenne` : ""}
              {status.device_online !== undefined &&
                ` · boîtier ${status.device_online ? "connecté" : "hors ligne"}`}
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

          {/* Position : la carte directement, sinon la possibilité de la demander (D31) */}
          {position ? (
            <View style={styles.mapBlock}>
              <PositionMap position={position} height={large ? 320 : 200} />
              <Text style={styles.hint}>
                Position {formatAgo(now - position.ts)} · précision {Math.round(position.acc_m)} m
                {status.position_granted ? " · partagée à ta demande" : ""}
              </Text>
            </View>
          ) : (
            <>
              <Text style={styles.hint}>Position partagée : {policyLabels[status.position_policy]}</Text>
              <PositionRequestButton code={code} />
            </>
          )}
        </>
      )}
    </View>
  );
}

/**
 * Demander à voir la position d'une personne qui ne la partage pas (T11, D31).
 * C'est elle qui décide : elle accepte (position visible jusqu'à la fin de sa sortie)
 * ou refuse. La réponse arrive par T12.
 */
function PositionRequestButton({ code }: { code: string }) {
  const now = useNow();
  const { publish, shareAnswers, connection } = useMqtt();
  const { name: myName } = useShare();
  // Mon prénom, pour que la personne sache qui demande. Pris dans mon partage s'il existe.
  const [typedName, setTypedName] = useState("");
  const [sent, setSent] = useState<ShareRequest | null>(null);
  const from = myName.trim() || typedName.trim();

  const answer = sent !== null && shareAnswers[code]?.request_id === sent.id ? shareAnswers[code] : undefined;

  const send = () => {
    if (from === "" || connection !== "connected") return;
    const ts = Math.floor(Date.now() / 1000);
    const request: ShareRequest = { id: `r-${ts}`, ts, from: from.slice(0, 40), kind: "position" };
    // QoS 1 : la demande ne doit pas se perdre ; pas retained : elle ne vaut que maintenant.
    publish(`share/${code}/request`, request, { qos: 1, retain: false });
    setSent(request);
  };

  if (answer?.result === "accepted") {
    return <Text style={styles.hint}>Demande acceptée : la position va s&apos;afficher.</Text>;
  }
  if (answer?.result === "refused") {
    return <Text style={styles.hint}>Demande refusée. Tu pourras redemander plus tard.</Text>;
  }
  if (answer?.result === "no_session") {
    return <Text style={styles.hint}>Pas de sortie en cours : il n&apos;y a pas de position à partager.</Text>;
  }
  if (sent !== null) {
    return (
      <Text style={styles.hint}>
        {now - sent.ts > ANSWER_TIMEOUT_S
          ? "Pas de réponse : son app est peut-être fermée."
          : "Demande envoyée, en attente de sa réponse…"}
      </Text>
    );
  }

  return (
    <View style={styles.request}>
      {myName.trim() === "" && (
        <TextInput
          value={typedName}
          onChangeText={setTypedName}
          placeholder="Ton prénom (pour qu'elle sache qui demande)"
          placeholderTextColor={colors.textMuted}
          maxLength={40}
          style={styles.input}
        />
      )}
      <Pressable
        onPress={send}
        disabled={from === ""}
        style={({ pressed }) => [styles.requestButton, from === "" && styles.disabled, pressed && styles.pressed]}
      >
        <Ionicons name="location-outline" size={16} color={colors.onInverse} />
        <Text style={styles.requestText}>Demander à voir sa position</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  warning: {
    color: getSafetyColors("orange").text,
    fontWeight: "600",
  },
  mapBlock: {
    gap: spacing.xs,
  },
  request: {
    gap: spacing.sm,
  },
  input: {
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.tile,
    borderRadius: radius.tile,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  requestButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    alignSelf: "flex-start",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.inverse,
  },
  requestText: {
    ...typography.label,
    fontSize: 13,
    color: colors.onInverse,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.8,
  },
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
