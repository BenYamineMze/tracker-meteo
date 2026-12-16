import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import { isValidBounds, thresholdSegments } from "@/lib/safety";
import type { Bounds, SafetyLevel } from "@/types/mqtt";

type Props = {
  title: string;
  unit: string;
  bounds: Bounds;
  onChange: (bounds: Bounds) => void;
};

type BoundKey = keyof Bounds;

/** Ordre d'affichage et libellé de chaque borne. */
const rows: { key: BoundKey; level: SafetyLevel; label: string }[] = [
  { key: "red_below", level: "red", label: "Rouge en dessous de" },
  { key: "orange_below", level: "orange", label: "Orange en dessous de" },
  { key: "orange_above", level: "orange", label: "Orange au-dessus de" },
  { key: "red_above", level: "red", label: "Rouge au-dessus de" },
];

/**
 * Édition des bornes d'une grandeur avec des boutons − / +.
 * Une modification qui rendrait les bornes incohérentes est refusée.
 */
export function ThresholdEditor({ title, unit, bounds, onChange }: Props) {
  const change = (key: BoundKey, delta: number) => {
    const value = bounds[key];
    if (value === undefined) return;
    const next = { ...bounds, [key]: value + delta };
    if (isValidBounds(next)) onChange(next);
  };

  const { min, max, segments } = thresholdSegments(bounds);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>

      {/* Barre colorée : on voit d'un coup d'œil où commencent l'orange et le rouge. */}
      <View>
        <View style={styles.bar}>
          {segments.map((segment) => (
            <View
              key={`${segment.from}-${segment.level}`}
              style={{ flex: segment.to - segment.from, backgroundColor: getSafetyColors(segment.level).solid }}
            />
          ))}
        </View>
        <View style={styles.marks}>
          {segments.slice(1).map((segment) => (
            <Text
              key={segment.from}
              style={[styles.mark, { left: `${((segment.from - min) / (max - min)) * 100}%` }]}
            >
              {segment.from}
              {unit === "%" ? " %" : "°"}
            </Text>
          ))}
        </View>
      </View>
      {rows
        // Une borne absente du profil n'est pas contrôlée : on ne l'affiche pas.
        .filter(({ key }) => bounds[key] !== undefined)
        .map(({ key, level, label }) => (
          <View key={key} style={styles.row}>
            <View style={[styles.dot, { backgroundColor: getSafetyColors(level).solid }]} />
            <Text style={styles.label}>{label}</Text>
            <StepButton icon="remove" onPress={() => change(key, -1)} label={`Diminuer : ${label}`} />
            <Text style={styles.value}>
              {bounds[key]} {unit}
            </Text>
            <StepButton icon="add" onPress={() => change(key, 1)} label={`Augmenter : ${label}`} />
          </View>
        ))}
    </View>
  );
}

function StepButton({ icon, onPress, label }: { icon: "add" | "remove"; onPress: () => void; label: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.step, pressed && styles.pressed]}
      hitSlop={4}
    >
      <Ionicons name={icon} size={16} color={colors.textPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  bar: {
    flexDirection: "row",
    height: 12,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  marks: {
    height: 18,
    marginTop: spacing.xs,
  },
  mark: {
    position: "absolute",
    width: 44,
    marginLeft: -22,
    textAlign: "center",
    ...typography.label,
    color: colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  label: {
    ...typography.label,
    fontSize: 13,
    color: colors.textSecondary,
    flex: 1,
  },
  value: {
    ...typography.body,
    fontWeight: "600",
    color: colors.textPrimary,
    minWidth: 56,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  step: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.tile,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.6,
  },
});
