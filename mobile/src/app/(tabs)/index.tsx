import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ActivitySelector } from "@/components/ActivitySelector";
import { DeviceCard } from "@/components/DeviceCard";
import { MetricTile } from "@/components/MetricTile";
import { Screen } from "@/components/Screen";
import { StatusCard } from "@/components/StatusCard";
import { ACTIVITIES, activities } from "@/constants/activities";
import { DEVICE_ID } from "@/constants/mqtt";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useActivity } from "@/context/ActivityContext";
import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import { useNow } from "@/hooks/useNow";
import { formatAgo } from "@/lib/format";
import { evaluate, withRemoteAlert, type Evaluation } from "@/lib/safety";
import type { Activity, SafetyLevel } from "@/types/mqtt";

/**
 * Écran d'accueil : choix de l'activité, état de sécurité, mesures, boîtier.
 * Alimenté en temps réel par les messages MQTT du boîtier.
 */
export default function HomeScreen() {
  const { activity, setActivity, profiles } = useActivity();
  const { session } = useSession();
  const { connection, telemetry, status, deviceState } = useMqtt();
  const now = useNow();

  // Évaluation des conditions pour CHAQUE activité (D9), avec les profils
  // en vigueur (modifiables dans Réglages) ; une alerte distante (orage)
  // s'applique à toutes. Impossible tant qu'aucune mesure n'est arrivée.
  let evaluations: Record<Activity, Evaluation> | null = null;
  let levels: Record<Activity, SafetyLevel> | undefined;
  if (telemetry !== null) {
    evaluations = {} as Record<Activity, Evaluation>;
    levels = {} as Record<Activity, SafetyLevel>;
    for (const a of ACTIVITIES) {
      const local = evaluate(telemetry, profiles[a]);
      evaluations[a] = deviceState ? withRemoteAlert(local, deviceState) : local;
      levels[a] = evaluations[a].level;
    }
  }

  const activityLabel = activities[activity].label;

  return (
    <Screen>
      {/* En-tête */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>MZ</Text>
          </View>
          <Text style={styles.hello}>Bonjour</Text>
        </View>
        {/* Ouvre la dernière alerte (pour l'instant : l'alerte simulée) */}
        <Pressable onPress={() => router.push("/alerte")} accessibilityLabel="Alertes" hitSlop={8}>
          <Ionicons name="notifications-outline" size={22} color={colors.textPrimary} />
        </Pressable>
      </View>

      <Text style={styles.title}>Prêt pour{"\n"}ta sortie ?</Text>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Ton activité</Text>
        <ActivitySelector selected={activity} onSelect={setActivity} levels={levels} />
      </View>

      {evaluations !== null && telemetry !== null ? (
        <>
          <StatusCard
            evaluation={evaluations[activity]}
            activityLabel={activityLabel}
            remote={deviceState?.source === "remote"}
          />

          <View style={styles.section}>
            <View style={styles.tiles}>
              <MetricTile label="Temp." icon="thermometer-outline" value={telemetry.temp_c} unit="°C" decimals={1} />
              <MetricTile label="Humidité" icon="water-outline" value={telemetry.hum_pct} unit="%" />
              <MetricTile label="Pression" icon="speedometer-outline" value={telemetry.press_hpa} unit="hPa" />
            </View>
            {/* Fraîcheur de la mesure : une valeur ancienne ne doit pas passer pour actuelle. */}
            <Text style={styles.sectionLabel}>Mesure reçue {formatAgo(now - telemetry.ts)}</Text>
          </View>
        </>
      ) : (
        <View style={styles.waiting}>
          <Ionicons name="hourglass-outline" size={20} color={colors.textSecondary} />
          <Text style={styles.waitingText}>En attente des mesures du boîtier…</Text>
        </View>
      )}

      {/*
        Couleur RÉELLE des LEDs, publiée par le boîtier (T3). Comme il applique
        le profil de l'activité choisie (T5), elle doit correspondre à la carte d'état.
      */}
      <DeviceCard
        deviceId={DEVICE_ID}
        connection={connection}
        status={status}
        level={deviceState?.level ?? null}
      />

      {/* Sortie en cours : on y retourne. Sinon : préparation d'une nouvelle sortie. */}
      <Pressable
        style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}
        onPress={() => router.push(session !== null ? "/sortie" : "/demarrer")}
      >
        <View style={styles.startIcon}>
          <Ionicons
            name={activities[session?.activity ?? activity].icon}
            size={20}
            color={colors.textPrimary}
          />
        </View>
        <Text style={styles.startText}>
          {session !== null
            ? `Reprendre : ${activities[session.activity].label.toLowerCase()} en cours`
            : `Démarrer : ${activityLabel.toLowerCase()}`}
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  avatar: {
    width: 36,
    height: 36,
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
  hello: {
    ...typography.body,
    color: colors.textPrimary,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  section: {
    gap: spacing.sm,
  },
  sectionLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  tiles: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  waiting: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
  },
  waitingText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  startButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.inverse,
    borderRadius: radius.pill,
    padding: spacing.sm,
  },
  pressed: {
    opacity: 0.8,
  },
  startIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  startText: {
    ...typography.body,
    fontWeight: "600",
    color: colors.onInverse,
  },
});
