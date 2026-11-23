import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MetricTile } from "@/components/MetricTile";
import { SessionRow } from "@/components/SessionRow";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useSession } from "@/context/SessionContext";
import { mockHistory } from "@/mocks";

type Period = "week" | "month" | "all";

const periods: { key: Period; label: string }[] = [
  { key: "week", label: "Semaine" },
  { key: "month", label: "Mois" },
  { key: "all", label: "Tout" },
];

/** Nombre de jours couverts par chaque période (`null` = pas de limite). */
const periodDays: Record<Period, number | null> = { week: 7, month: 30, all: null };

/**
 * Historique des sorties terminées.
 * Plus tard, la liste viendra du back-end (base de séries temporelles).
 */
export default function HistoriqueScreen() {
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState<Period>("week");
  // Heure de référence figée à l'ouverture de l'écran : un composant doit afficher
  // la même chose à chaque rendu, il ne peut donc pas appeler Date.now() directement.
  const [openedAt] = useState(() => Date.now() / 1000);

  // Filtre : ne garder que les sorties commencées dans la période choisie.
  const days = periodDays[period];
  const since = days === null ? 0 : openedAt - days * 24 * 3600;
  // Sorties réelles terminées depuis l'ouverture de l'app, puis exemples simulés.
  // Quand la base de données sera en place, cette liste viendra du back-end.
  const { finished } = useSession();
  const sessions = [...finished, ...mockHistory].filter((session) => session.start_ts >= since);

  const totalKm = sessions.reduce((sum, session) => sum + session.distance_km, 0);

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg }]}
      data={sessions}
      keyExtractor={(session) => session.session_id}
      renderItem={({ item }) => <SessionRow session={item} />}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      // Tout ce qui est au-dessus de la liste : titre, filtres, totaux.
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.title}>Historique</Text>

          <View style={styles.filters}>
            {periods.map(({ key, label }) => {
              const selected = key === period;
              return (
                <Pressable
                  key={key}
                  onPress={() => setPeriod(key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[styles.filter, selected && styles.filterSelected]}
                >
                  <Text style={[styles.filterText, selected && styles.filterTextSelected]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.totals}>
            <MetricTile label="Sorties" icon="flag-outline" value={sessions.length} unit="" />
            <MetricTile label="Distance" icon="navigate-outline" value={totalKm} unit="km" decimals={1} />
          </View>
        </View>
      }
      ListEmptyComponent={<Text style={styles.empty}>Aucune sortie sur cette période.</Text>}
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  header: {
    gap: spacing.lg,
    marginBottom: spacing.lg,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  filters: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  filter: {
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  filterSelected: {
    backgroundColor: colors.inverse,
  },
  filterText: {
    ...typography.label,
    fontSize: 13,
    color: colors.textPrimary,
  },
  filterTextSelected: {
    color: colors.onInverse,
  },
  totals: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  separator: {
    height: spacing.sm,
  },
  empty: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: spacing.xl,
  },
});
