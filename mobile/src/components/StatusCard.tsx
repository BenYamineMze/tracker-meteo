import { StyleSheet, Text, View } from "react-native";

import { reasonLabels } from "@/constants/labels";
import { getSafetyColors, radius, spacing, typography } from "@/constants/theme";
import type { Evaluation } from "@/lib/safety";

type Props = {
  /** Résultat de l'évaluation pour l'activité choisie (src/lib/safety.ts). */
  evaluation: Evaluation;
  /** Nom de l'activité évaluée, affiché sous le titre (ex. « Course »). */
  activityLabel: string;
  /** Vrai si le niveau est imposé par une alerte distante (orage). */
  remote?: boolean;
};

/**
 * Grande carte indiquant le niveau de sécurité pour l'activité choisie.
 * Ses couleurs dépendent uniquement du niveau (décision D6).
 */
export function StatusCard({ evaluation, activityLabel, remote = false }: Props) {
  const safety = getSafetyColors(evaluation.level);

  // Causes du niveau, traduites ; rien à afficher quand tout va bien.
  const reasons = evaluation.reasons.map((reason) => reasonLabels[reason]).join(" · ");

  return (
    <View style={[styles.card, { backgroundColor: safety.background }]}>
      <View style={styles.texts}>
        <Text style={[styles.caption, { color: safety.text }]}>{activityLabel} · état actuel</Text>
        <Text style={[styles.title, { color: safety.text }]}>{safety.label}</Text>
        {reasons.length > 0 && (
          <Text style={[styles.caption, { color: safety.text }]}>{reasons}</Text>
        )}
        {remote && (
          <Text style={[styles.caption, { color: safety.text }]}>Niveau imposé par une alerte</Text>
        )}
      </View>
      {/* Pastille : reproduit la LED du boîtier */}
      <View style={[styles.led, { backgroundColor: safety.solid }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.md,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  caption: {
    ...typography.label,
  },
  title: {
    ...typography.heading,
    fontSize: 19,
  },
  led: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
  },
});
