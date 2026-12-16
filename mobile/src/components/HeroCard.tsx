import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ACTIVITIES, activities } from "@/constants/activities";
import { reasonAdvice, reasonLabels } from "@/constants/labels";
import { colors, getSafetyColors, radius, spacing } from "@/constants/theme";
import { nextTempLimit, type Evaluation } from "@/lib/safety";
import type { Activity, SafetyLevel } from "@/types/mqtt";

type Props = {
  /** Activité choisie et évaluation des conditions pour elle. */
  activity: Activity;
  evaluation: Evaluation;
  /** Niveau de chaque activité : le choix d'activité se fait dans la carte. */
  levels: Record<Activity, SafetyLevel>;
  onSelect: (activity: Activity) => void;
  temp: number;
  /** Vrai si le niveau est imposé par une alerte distante (orage). */
  remote: boolean;
};

/** Au-delà de cet écart, la borne est trop loin pour être utile à l'écran. */
const LIMIT_SHOWN_WITHIN_C = 10;

const levelNames: Record<SafetyLevel, string> = { green: "vert", orange: "orange", red: "rouge" };

/** Écrit 25.1 en « 25,1 ». */
function fr(value: number): string {
  return value.toFixed(1).replace(".", ",");
}

/**
 * Grande carte de l'accueil : ce qu'on doit savoir avant de sortir.
 * Elle prend la couleur PLEINE du niveau de sécurité (D6) : c'est la seule
 * grande surface verte, orange ou rouge de l'écran, on la voit tout de suite.
 */
export function HeroCard({ activity, evaluation, levels, onSelect, temp, remote }: Props) {
  const safety = getSafetyColors(evaluation.level);
  const ink = safety.onSolid;

  const mainReason = evaluation.reasons[0];
  const advice =
    mainReason === undefined
      ? "Bonne sortie"
      : `${reasonLabels[mainReason]} : ${reasonAdvice[mainReason]}`;

  const limit = nextTempLimit(temp, activities[activity].thresholds.temp_c);
  const showLimit = limit !== null && Math.abs(limit.value - temp) <= LIMIT_SHOWN_WITHIN_C;

  return (
    <View style={[styles.card, { backgroundColor: safety.solid }]}>
      {/* Anneau décoratif, dans la couleur du texte très atténuée. */}
      <View style={[styles.ring, { borderColor: ink }]} />

      {/* Choix de l'activité : la carte change de couleur selon l'activité. */}
      <View style={styles.activities}>
        {ACTIVITIES.map((a) => {
          const selected = a === activity;
          return (
            <Pressable
              key={a}
              onPress={() => onSelect(a)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${activities[a].label}, niveau ${levelNames[levels[a]]}`}
              hitSlop={4}
              style={[styles.chip, { borderColor: ink }, selected && { backgroundColor: ink }]}
            >
              <Ionicons name={activities[a].icon} size={13} color={selected ? safety.solid : ink} />
              <Text style={[styles.chipText, { color: selected ? safety.solid : ink }]}>
                {activities[a].label}
              </Text>
              {!selected && (
                <View style={[styles.dot, { backgroundColor: getSafetyColors(levels[a]).solid }]} />
              )}
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.temp, { color: ink }]}>
        {fr(temp)}
        <Text style={styles.degree}>°</Text>
      </Text>
      <Text style={[styles.level, { color: ink }]}>{safety.label}</Text>
      <Text style={[styles.advice, { color: ink }]}>{advice}</Text>
      {remote && <Text style={[styles.advice, { color: ink }]}>Niveau imposé par une alerte</Text>}

      {showLimit && (
        <View style={[styles.pill, { borderColor: ink }]}>
          <Text style={[styles.pillText, { color: ink }]}>
            Passe au {levelNames[limit.level]} à {fr(limit.value)} °C · encore {fr(Math.abs(limit.value - temp))}°
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.card + 2,
    padding: spacing.lg,
    gap: 2,
    overflow: "hidden",
  },
  ring: {
    position: "absolute",
    right: -50,
    bottom: -50,
    width: 170,
    height: 170,
    borderRadius: radius.pill,
    borderWidth: 22,
    opacity: 0.1,
  },
  activities: {
    flexDirection: "row",
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 5,
    paddingHorizontal: spacing.sm,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "500",
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
    // Anneau blanc : une pastille verte reste visible sur la carte verte.
    borderWidth: 2,
    borderColor: colors.surface,
  },
  temp: {
    fontSize: 52,
    fontWeight: "300",
    lineHeight: 58,
  },
  degree: {
    fontSize: 36,
  },
  level: {
    fontSize: 20,
    fontWeight: "600",
  },
  advice: {
    fontSize: 14,
  },
  pill: {
    alignSelf: "flex-start",
    marginTop: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 4,
    paddingHorizontal: spacing.md,
  },
  pillText: {
    fontSize: 12,
    fontWeight: "500",
  },
});
