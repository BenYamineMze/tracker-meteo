import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ACTIVITIES, activities } from "@/constants/activities";
import { colors, getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import type { Activity, SafetyLevel } from "@/types/mqtt";

type Props = {
  selected: Activity;
  onSelect: (activity: Activity) => void;
  /** Niveau évalué pour chaque activité : affiché en pastille. Sans ce prop, pas de pastille. */
  levels?: Record<Activity, SafetyLevel>;
};

/**
 * Choix de l'activité. Chaque bouton montre aussi, par une pastille,
 * si les conditions actuelles conviennent à cette activité.
 */
export function ActivitySelector({ selected, onSelect, levels }: Props) {
  return (
    <View style={styles.row}>
      {ACTIVITIES.map((activity) => {
        const isSelected = activity === selected;
        const info = activities[activity];
        const textColor = isSelected ? colors.onInverse : colors.textPrimary;

        return (
          <Pressable
            key={activity}
            onPress={() => onSelect(activity)}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
            style={[styles.chip, isSelected && styles.chipSelected]}
          >
            <Ionicons name={info.icon} size={16} color={textColor} />
            <Text style={[styles.label, { color: textColor }]}>{info.label}</Text>
            {levels && (
              <View style={[styles.dot, { backgroundColor: getSafetyColors(levels[activity]).solid }]} />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  chip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  chipSelected: {
    backgroundColor: colors.inverse,
  },
  label: {
    ...typography.label,
    fontSize: 13,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
});
