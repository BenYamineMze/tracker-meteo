import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DeviceCard } from "@/components/DeviceCard";
import { MetricTile } from "@/components/MetricTile";
import { StatusCard } from "@/components/StatusCard";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { DEVICE_ID, mockState, mockStatus, mockTelemetry } from "@/mocks";

/**
 * Écran d'accueil : état de sécurité, mesures en temps réel, boîtier.
 * Pour l'instant alimenté par les données simulées (src/mocks).
 */
export default function HomeScreen() {
  const insets = useSafeAreaInsets();

  // Plus tard, ces trois valeurs viendront des messages MQTT reçus.
  const telemetry = mockTelemetry;
  const state = mockState;
  const status = mockStatus;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.xl },
      ]}
    >
      {/* En-tête */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>MZ</Text>
          </View>
          <Text style={styles.hello}>Bonjour</Text>
        </View>
        <Ionicons name="notifications-outline" size={22} color={colors.textPrimary} />
      </View>

      <Text style={styles.title}>Prêt pour{"\n"}ta sortie ?</Text>

      <StatusCard state={state} />

      <View style={styles.tiles}>
        <MetricTile label="Temp." icon="thermometer-outline" value={telemetry.temp_c} unit="°C" decimals={1} />
        <MetricTile label="Humidité" icon="water-outline" value={telemetry.hum_pct} unit="%" />
        <MetricTile label="Pression" icon="speedometer-outline" value={telemetry.press_hpa} unit="hPa" />
      </View>

      <DeviceCard deviceId={DEVICE_ID} status={status} level={state.level} />

      {/* Démarrer une sortie — l'action n'est pas encore branchée */}
      <Pressable
        style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}
        onPress={() => {}}
      >
        <View style={styles.startIcon}>
          <Ionicons name="walk-outline" size={20} color={colors.textPrimary} />
        </View>
        <Text style={styles.startText}>Démarrer une sortie</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
  },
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
