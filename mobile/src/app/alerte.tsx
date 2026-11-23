import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import { useNow } from "@/hooks/useNow";
import { formatAgo } from "@/lib/format";
import { mockAlert } from "@/mocks";
import type { SafetyLevel } from "@/types/mqtt";

const ledNames: Record<SafetyLevel, string> = { green: "verte", orange: "orange", red: "rouge" };

/**
 * Alerte de sécurité, affichée en plein écran par-dessus tout le reste.
 * Affiche la dernière alerte (T6), émise par la surveillance d'orage ou reçue
 * du broker. Sans alerte réelle (ouverture depuis la cloche ou les réglages),
 * une alerte d'exemple est montrée, clairement signalée comme telle.
 */
export default function AlerteScreen() {
  const insets = useSafeAreaInsets();
  const now = useNow(5_000); // « il y a X s » : une mise à jour toutes les 5 s suffit
  const { lastAlert, deviceState } = useMqtt();
  const { session, end } = useSession();

  const isExample = lastAlert === null;
  const alert = lastAlert ?? mockAlert;
  const safety = getSafetyColors(alert.level);

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg },
      ]}
    >
      <View style={styles.topBar}>
        <Text style={styles.topTitle}>{isExample ? "Exemple d'alerte" : "Alerte sécurité"}</Text>
        <Pressable onPress={() => router.back()} accessibilityLabel="Fermer" hitSlop={8}>
          <Ionicons name="close" size={24} color={colors.textPrimary} />
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: safety.background }]}>
        <Ionicons name="thunderstorm-outline" size={36} color={safety.text} />
        <Text style={[styles.title, { color: safety.text }]}>Orage probable</Text>
        <Text style={[styles.body, { color: safety.text }]}>{alert.message}.</Text>
        <Text style={[styles.body, { color: safety.text, fontWeight: "600" }]}>
          Mets-toi à l&apos;abri, loin des arbres isolés et de l&apos;eau.
        </Text>
        <View style={styles.ledRow}>
          {/* Couleur RÉELLE des LEDs (T3) : on voit le boîtier obéir à la commande rouge. */}
          {deviceState !== null && !isExample && (
            <View style={[styles.led, { backgroundColor: getSafetyColors(deviceState.level).solid }]} />
          )}
          <Text style={[styles.caption, { color: safety.text }]}>
            {isExample
              ? "Aucune alerte réelle pour l'instant"
              : `${deviceState ? `LED du boîtier : ${ledNames[deviceState.level]} · ` : ""}${formatAgo(now - alert.ts)}`}
          </Text>
        </View>
      </View>

      <View style={styles.tiles}>
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>Baisse de pression</Text>
          <Text style={styles.tileValue}>
            {alert.data.press_drop_hpa.toFixed(1).replace(".", ",")} hPa
          </Text>
        </View>
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>Sur</Text>
          <Text style={styles.tileValue}>{alert.data.window_min} min</Text>
        </View>
      </View>

      <View style={styles.actions}>
        {/* Publie la fin de sortie (T7, reason: "alert") : la sortie est notée comme interrompue. */}
        {session !== null && (
          <Pressable
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            onPress={() => {
              end("alert");
              router.dismissTo("/");
            }}
          >
            <Text style={styles.primaryText}>Terminer la sortie</Text>
          </Pressable>
        )}
        <Pressable
          style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          onPress={() => router.back()}
        >
          <Text style={styles.secondaryText}>
            {session !== null ? "J'ai compris, continuer" : "Fermer"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  topTitle: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  card: {
    borderRadius: radius.card,
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    ...typography.title,
  },
  body: {
    ...typography.body,
  },
  ledRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  led: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
  },
  caption: {
    ...typography.label,
  },
  tiles: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.tile,
    padding: spacing.md,
    gap: spacing.xs,
  },
  tileLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  tileValue: {
    ...typography.value,
    color: colors.textPrimary,
  },
  actions: {
    marginTop: "auto", // pousse les boutons en bas de l'écran
    gap: spacing.sm,
  },
  primary: {
    backgroundColor: colors.inverse,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 2,
    alignItems: "center",
  },
  primaryText: {
    ...typography.body,
    fontWeight: "600",
    color: colors.onInverse,
  },
  secondary: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 2,
    alignItems: "center",
  },
  secondaryText: {
    ...typography.body,
    color: colors.textPrimary,
  },
  pressed: {
    opacity: 0.8,
  },
});
