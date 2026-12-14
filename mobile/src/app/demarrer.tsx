import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ActivitySelector } from "@/components/ActivitySelector";
import { outingGuard } from "@/lib/outingGuard";
import { activities } from "@/constants/activities";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useActivity } from "@/context/ActivityContext";
import { useSession } from "@/context/SessionContext";
import { useNow } from "@/hooks/useNow";
import { formatTime } from "@/lib/format";

/** Durées proposées pour l'heure de retour prévue (en minutes ; null = pas d'heure de retour). */
const RETURN_OPTIONS: { label: string; minutes: number | null }[] = [
  { label: "Sans", minutes: null },
  { label: "30 min", minutes: 30 },
  { label: "1 h", minutes: 60 },
  { label: "2 h", minutes: 120 },
  { label: "3 h", minutes: 180 },
  { label: "5 h", minutes: 300 },
];

/**
 * Préparation d'une sortie : activité, heure de retour prévue, puis départ.
 * L'heure de retour sera visible par les proches, qui verront un éventuel retard (D15).
 */
export default function DemarrerScreen() {
  const insets = useSafeAreaInsets();
  const now = useNow(30_000);
  const { activity, setActivity } = useActivity();
  const { start, locationMode } = useSession();

  const [returnMinutes, setReturnMinutes] = useState<number | null>(120);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const expectedReturnTs = returnMinutes === null ? null : Math.floor(now + returnMinutes * 60);

  const onStart = async () => {
    setError(null);
    setStarting(true);
    try {
      await start(expectedReturnTs);
      // Ferme cette feuille et ouvre l'onglet Sortie.
      router.dismissTo("/sortie");
    } catch (e) {
      // Par exemple : accès à la position refusé.
      setError(e instanceof Error ? e.message : "Impossible de démarrer la sortie.");
      setStarting(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
    >
      <View style={styles.topBar}>
        <Text style={styles.title}>Nouvelle sortie</Text>
        <Pressable onPress={() => router.back()} accessibilityLabel="Annuler" hitSlop={8}>
          <Ionicons name="close" size={24} color={colors.textPrimary} />
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Activité</Text>
        <ActivitySelector selected={activity} onSelect={setActivity} />
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Je compte rentrer dans</Text>
        <View style={styles.chips}>
          {RETURN_OPTIONS.map(({ label, minutes }) => {
            const selected = minutes === returnMinutes;
            return (
              <Pressable
                key={label}
                onPress={() => setReturnMinutes(minutes)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>
          {expectedReturnTs === null
            ? "Sans heure de retour, tes proches ne pourront pas voir si tu es en retard."
            : `Retour prévu vers ${formatTime(expectedReturnTs)}. Tes proches verront si tu es en retard.`}
        </Text>
      </View>

      <View style={styles.card}>
        <Ionicons
          name={locationMode === "gps" ? "navigate-outline" : "play-circle-outline"}
          size={20}
          color={colors.textSecondary}
        />
        <Text style={styles.cardText}>
          {locationMode === "gps"
            ? outingGuard !== null
              ? "Position : GPS du téléphone, même écran éteint"
              : "Position : GPS du téléphone (app ouverte)"
            : "Position : parcours de démonstration"}
        </Text>
      </View>

      {error !== null && <Text style={styles.error}>{error}</Text>}

      <Pressable
        style={({ pressed }) => [styles.startButton, (pressed || starting) && styles.pressed]}
        onPress={onStart}
        disabled={starting}
      >
        {starting ? (
          <ActivityIndicator color={colors.onInverse} />
        ) : (
          <>
            <Ionicons name={activities[activity].icon} size={20} color={colors.onInverse} />
            <Text style={styles.startText}>C&apos;est parti</Text>
          </>
        )}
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
    padding: spacing.lg,
    gap: spacing.xl,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  section: {
    gap: spacing.sm,
  },
  label: {
    ...typography.label,
    color: colors.textSecondary,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  chipSelected: {
    backgroundColor: colors.inverse,
  },
  chipText: {
    ...typography.body,
    color: colors.textPrimary,
  },
  chipTextSelected: {
    color: colors.onInverse,
  },
  hint: {
    ...typography.label,
    color: colors.textMuted,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.tile,
    padding: spacing.md,
  },
  cardText: {
    ...typography.body,
    color: colors.textSecondary,
    flex: 1,
  },
  error: {
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.accentBackground,
    borderRadius: radius.tile,
    padding: spacing.md,
  },
  startButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.inverse,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 2,
    minHeight: 52,
  },
  pressed: {
    opacity: 0.8,
  },
  startText: {
    ...typography.body,
    fontWeight: "600",
    color: colors.onInverse,
  },
});
