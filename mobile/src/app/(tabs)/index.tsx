import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ActivitySelector } from "@/components/ActivitySelector";
import { DeviceCard } from "@/components/DeviceCard";
import { MetricTile } from "@/components/MetricTile";
import { Screen } from "@/components/Screen";
import { StatusCard } from "@/components/StatusCard";
import { ACTIVITIES, activities } from "@/constants/activities";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useActivity } from "@/context/ActivityContext";
import { evaluate, withRemoteAlert, type Evaluation } from "@/lib/safety";
import { DEVICE_ID, mockState, mockStatus, mockTelemetry } from "@/mocks";
import type { Activity, SafetyLevel } from "@/types/mqtt";

/**
 * Écran d'accueil : choix de l'activité, état de sécurité, mesures, boîtier.
 * Pour l'instant alimenté par les données simulées (src/mocks).
 */
export default function HomeScreen() {
  const { activity, setActivity, profiles } = useActivity();

  // Plus tard, ces trois valeurs viendront des messages MQTT reçus.
  // Pour tester un autre état : mockStates.orange ou mockStates.red.
  const telemetry = mockTelemetry;
  const state = mockState;
  const status = mockStatus;

  // Évaluation des conditions pour CHAQUE activité (D9), avec les profils
  // en vigueur (modifiables dans Réglages) ; une alerte distante (orage)
  // s'applique à toutes.
  const evaluations = {} as Record<Activity, Evaluation>;
  const levels = {} as Record<Activity, SafetyLevel>;
  for (const a of ACTIVITIES) {
    evaluations[a] = withRemoteAlert(evaluate(telemetry, profiles[a]), state);
    levels[a] = evaluations[a].level;
  }

  const current = evaluations[activity];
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

      <StatusCard evaluation={current} activityLabel={activityLabel} remote={state.source === "remote"} />

      <View style={styles.tiles}>
        <MetricTile label="Temp." icon="thermometer-outline" value={telemetry.temp_c} unit="°C" decimals={1} />
        <MetricTile label="Humidité" icon="water-outline" value={telemetry.hum_pct} unit="%" />
        <MetricTile label="Pression" icon="speedometer-outline" value={telemetry.press_hpa} unit="hPa" />
      </View>

      {/*
        Le boîtier applique le profil de l'activité choisie (T5) : ses LEDs
        affichent donc le même niveau que la carte d'état.
      */}
      <DeviceCard deviceId={DEVICE_ID} status={status} level={current.level} />

      {/* Démarrer une sortie — plus tard : publication de T7 `session` (start) */}
      <Pressable
        style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}
        onPress={() => router.push("/sortie")}
      >
        <View style={styles.startIcon}>
          <Ionicons name={activities[activity].icon} size={20} color={colors.textPrimary} />
        </View>
        <Text style={styles.startText}>Démarrer : {activityLabel.toLowerCase()}</Text>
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
