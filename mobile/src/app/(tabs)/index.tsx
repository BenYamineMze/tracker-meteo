import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { HeroCard } from "@/components/HeroCard";
import { Screen } from "@/components/Screen";
import { SessionRow } from "@/components/SessionRow";
import { Sparkline } from "@/components/Sparkline";
import { ACTIVITIES, activities } from "@/constants/activities";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { useActivity } from "@/context/ActivityContext";
import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import { useLastSession } from "@/hooks/useLastSession";
import { useNow } from "@/hooks/useNow";
import { formatAgo, formatSigned } from "@/lib/format";
import { analyzePressure } from "@/lib/pressure";
import { evaluate, withRemoteAlert, type Evaluation } from "@/lib/safety";
import type { Activity, SafetyLevel } from "@/types/mqtt";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Texte du risque d'orage, d'après la tendance de pression (D7). */
const stormText: Record<SafetyLevel, string> = {
  green: "pas d'orage prévu",
  orange: "risque d'orage",
  red: "orage probable",
};

/** Initiales affichées dans la pastille du compte (« mze » → « MZ »). */
function initials(name: string | null): string {
  return (name ?? "?").slice(0, 2).toUpperCase();
}

/** « mze » → « Mze ». */
function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Écran d'accueil (maquette G1, D42) : d'abord la grande carte de l'état de sécurité,
 * puis les raccourcis, la tendance de pression, les mesures et la dernière sortie.
 * Alimenté en temps réel par les messages MQTT du boîtier.
 */
export default function HomeScreen() {
  const { activity, setActivity, profiles } = useActivity();
  const { session, positions } = useSession();
  const { connection, telemetry, status, deviceState, history, username } = useMqtt();
  const lastSession = useLastSession();
  const now = useNow();

  // Évaluation des conditions pour CHAQUE activité (D9), avec les profils
  // en vigueur (modifiables dans Réglages) ; une alerte distante (orage)
  // s'applique à toutes. Impossible tant qu'aucune mesure n'est arrivée.
  let evaluations: Record<Activity, Evaluation> | null = null;
  let levels: Record<Activity, SafetyLevel> | null = null;
  if (telemetry !== null) {
    evaluations = {} as Record<Activity, Evaluation>;
    levels = {} as Record<Activity, SafetyLevel>;
    for (const a of ACTIVITIES) {
      const local = evaluate(telemetry, profiles[a]);
      evaluations[a] = deviceState ? withRemoteAlert(local, deviceState) : local;
      levels[a] = evaluations[a].level;
    }
  }

  // Tendance de pression : la même analyse que la surveillance d'orage (StormWatch).
  const pressure = analyzePressure(history, positions);

  // État du boîtier, du plus général au plus précis : sans broker, on ne sait rien.
  let deviceText = "En ligne";
  if (connection === "connecting") deviceText = "Connexion…";
  else if (connection === "offline") deviceText = "App hors ligne";
  else if (status === null) deviceText = "En attente";
  else if (!status.online) deviceText = "Hors ligne";
  const deviceOnline = deviceText === "En ligne";

  const shortcuts: { label: string; icon: IconName; href: Href; bg: string; fg: string }[] = [
    {
      label: session !== null ? "Reprendre" : "Démarrer",
      icon: "play",
      href: session !== null ? "/sortie" : "/demarrer",
      bg: colors.inverse,
      fg: colors.onInverse,
    },
    { label: "Historique", icon: "stats-chart-outline", href: "/historique", bg: colors.violet, fg: colors.violetText },
    { label: "Proches", icon: "people-outline", href: "/proches", bg: colors.sky, fg: colors.skyText },
    { label: "Boîtier", icon: "hardware-chip-outline", href: "/reglages", bg: colors.border, fg: colors.textPrimary },
  ];

  return (
    <Screen>
      {/* En-tête */}
      <View style={styles.header}>
        <View>
          <Text style={styles.hello}>Bonjour</Text>
          <Text style={styles.name}>{username !== null ? capitalize(username) : "Prêt pour ta sortie ?"}</Text>
        </View>
        <View style={styles.headerRight}>
          {/* Ouvre la dernière alerte */}
          <Pressable onPress={() => router.push("/alerte")} accessibilityLabel="Alertes" hitSlop={8}>
            <Ionicons name="notifications-outline" size={22} color={colors.textPrimary} />
          </Pressable>
          <Pressable onPress={() => router.push("/reglages")} accessibilityLabel="Compte" style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(username)}</Text>
          </Pressable>
        </View>
      </View>

      {/* Grande carte : état de sécurité de l'activité choisie */}
      {evaluations !== null && levels !== null && telemetry !== null ? (
        <HeroCard
          activity={activity}
          evaluation={evaluations[activity]}
          levels={levels}
          onSelect={setActivity}
          temp={telemetry.temp_c}
          remote={deviceState?.source === "remote"}
        />
      ) : (
        <View style={styles.waiting}>
          <Ionicons name="hourglass-outline" size={22} color={colors.textSecondary} />
          <Text style={styles.waitingTitle}>En attente des mesures du boîtier…</Text>
          <Text style={styles.caption}>Allume le boîtier et vérifie sa connexion Wi-Fi.</Text>
        </View>
      )}

      {/* Raccourcis */}
      <View style={styles.shortcuts}>
        {shortcuts.map((s) => (
          <Pressable
            key={s.label}
            onPress={() => router.push(s.href)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}
          >
            <View style={[styles.shortcutIcon, { backgroundColor: s.bg }]}>
              <Ionicons name={s.icon} size={20} color={s.fg} />
            </View>
            <Text style={styles.shortcutText}>{s.label}</Text>
          </Pressable>
        ))}
      </View>

      {telemetry !== null && (
        <>
          {/* Pression et risque d'orage */}
          <View style={styles.pressureCard}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardLabel, { color: colors.skyText }]}>Pression</Text>
              <Text style={[styles.caption, { color: colors.accent }]}>
                {pressure.enough ? `${Math.max(pressure.windowMin, 1)} min` : "tendance…"}
              </Text>
            </View>
            <View style={styles.pressureBody}>
              <Text style={[styles.bigValue, { color: colors.skyText }]}>
                {Math.round(telemetry.press_hpa)}
                <Text style={styles.unit}> hPa</Text>
              </Text>
              <View style={styles.sparkline}>
                <Sparkline values={pressure.series.map((p) => p.hpa)} color={colors.accent} height={44} />
              </View>
            </View>
            <Text style={[styles.caption, { color: colors.accent }]}>
              {pressure.enough
                ? `${formatSigned(pressure.trend)} hPa/h · ${stormText[pressure.level]}`
                : "Tendance calculée après 1 min de mesures"}
            </Text>
          </View>

          {/* Humidité et boîtier */}
          <View style={styles.tiles}>
            <View style={[styles.tile, { backgroundColor: colors.violet }]}>
              <Ionicons name="water-outline" size={18} color={colors.violetText} />
              <Text style={[styles.cardLabel, { color: colors.violetText }]}>Humidité</Text>
              <Text style={[styles.tileValue, { color: colors.violetText }]}>
                {Math.round(telemetry.hum_pct)}
                <Text style={styles.unit}> %</Text>
              </Text>
            </View>
            <Pressable
              onPress={() => router.push("/reglages")}
              accessibilityRole="button"
              style={({ pressed }) => [styles.tile, styles.deviceTile, pressed && styles.pressed]}
            >
              <Ionicons name="hardware-chip-outline" size={18} color={colors.textPrimary} />
              <Text style={styles.cardLabel}>Boîtier</Text>
              <View style={styles.deviceRow}>
                {/* Couleur RÉELLE des LEDs (T3) : elle doit correspondre à la grande carte. */}
                {deviceOnline && deviceState && (
                  <View style={[styles.dot, { backgroundColor: getSafetyColors(deviceState.level).solid }]} />
                )}
                <Text style={[styles.deviceText, deviceOnline && { color: colors.accent }]}>{deviceText}</Text>
              </View>
              {/* Fraîcheur : une valeur ancienne ne doit pas passer pour actuelle. */}
              <Text style={styles.caption}>mesure {formatAgo(now - telemetry.ts)}</Text>
            </Pressable>
          </View>
        </>
      )}

      {/* Dernière sortie */}
      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>Dernière sortie</Text>
        <Pressable onPress={() => router.push("/historique")} hitSlop={8}>
          <Text style={styles.link}>Tout voir</Text>
        </Pressable>
      </View>
      {lastSession !== null ? (
        <Pressable
          onPress={() => router.push({ pathname: "/sorties/[id]", params: { id: lastSession.session_id } })}
          accessibilityRole="button"
          accessibilityLabel="Voir le détail de la dernière sortie"
          style={({ pressed }) => pressed && styles.pressed}
        >
          <SessionRow session={lastSession} />
        </Pressable>
      ) : (
        <Text style={styles.caption}>
          Aucune sortie pour l&apos;instant : démarre ta première {activities[activity].label.toLowerCase()}.
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  hello: {
    ...typography.label,
    fontSize: 13,
    color: colors.textSecondary,
  },
  name: {
    ...typography.heading,
    fontSize: 20,
    color: colors.textPrimary,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.accentBackground,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    ...typography.label,
    fontWeight: "600",
    color: colors.accentText,
  },
  waiting: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.xl,
    gap: spacing.xs,
  },
  waitingTitle: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  shortcuts: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  shortcut: {
    alignItems: "center",
    gap: spacing.xs,
    width: 72,
  },
  shortcutIcon: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  shortcutText: {
    ...typography.label,
    color: colors.textPrimary,
  },
  pressed: {
    opacity: 0.7,
  },
  pressureCard: {
    backgroundColor: colors.sky,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pressureBody: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.md,
  },
  sparkline: {
    flex: 1,
  },
  cardLabel: {
    ...typography.label,
    fontSize: 13,
    color: colors.textPrimary,
  },
  bigValue: {
    fontSize: 32,
    fontWeight: "400",
  },
  unit: {
    fontSize: 14,
    fontWeight: "400",
  },
  caption: {
    ...typography.label,
    color: colors.textSecondary,
  },
  tiles: {
    flexDirection: "row",
    gap: spacing.md,
  },
  tile: {
    flex: 1,
    borderRadius: radius.tile + 2,
    padding: spacing.md,
    gap: 2,
  },
  deviceTile: {
    backgroundColor: colors.surface,
  },
  tileValue: {
    fontSize: 24,
    fontWeight: "500",
    marginTop: spacing.xs,
  },
  deviceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.xs,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
  },
  deviceText: {
    fontSize: 17,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  link: {
    ...typography.label,
    fontSize: 13,
    color: colors.accent,
  },
});
