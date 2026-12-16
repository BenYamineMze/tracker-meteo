import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Tile } from "@/components/Tile";
import { SessionRow } from "@/components/SessionRow";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import { loadCredentials } from "@/lib/credentials";
import { formatDuration } from "@/lib/format";
import { fetchSessions, HistoryError } from "@/lib/historyApi";
import { averageTemp, kmPerDay, totalDurationS } from "@/lib/stats";
import type { SessionSummary } from "@/types/history";

type Period = "week" | "month" | "all";

const periods: { key: Period; label: string }[] = [
  { key: "week", label: "Semaine" },
  { key: "month", label: "Mois" },
  { key: "all", label: "Tout" },
];

/** Titre de la carte de résumé. */
const periodCaptions: Record<Period, string> = {
  week: "Cette semaine",
  month: "Ce mois-ci",
  all: "Depuis le début",
};

/** Initiale du jour, indexée par Date.getDay() (0 = dimanche). */
const dayLetters = ["D", "L", "M", "M", "J", "V", "S"];

/** Nombre de jours couverts par chaque période (`null` = pas de limite). */
const periodDays: Record<Period, number | null> = { week: 7, month: 30, all: null };

/** Le serveur garde les résumés 30 jours : je demande toujours ce mois entier, puis je filtre. */
const SERVER_DAYS = 30;

/**
 * Historique des sorties terminées (D28).
 *
 * Deux sources, fusionnées :
 *   - le SERVEUR (API Historique, backend/history/api.py) : toutes les sorties des 30
 *     derniers jours, même après avoir fermé l'app ou changé de téléphone ;
 *   - le TÉLÉPHONE : les sorties terminées depuis l'ouverture de l'app (SessionContext).
 *     Elles s'affichent tout de suite, avant que le serveur ait calculé leur résumé,
 *     et restent visibles si le serveur est injoignable.
 */
export default function HistoriqueScreen() {
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState<Period>("week");
  // Heure de référence figée à l'ouverture de l'écran : un composant doit afficher
  // la même chose à chaque rendu, il ne peut donc pas appeler Date.now() directement.
  const [openedAt] = useState(() => Date.now() / 1000);

  const { finished } = useSession();
  const { username } = useMqtt();
  const [serverSessions, setServerSessions] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  /** Recharge la liste depuis le serveur. */
  const refresh = useCallback(async () => {
    const credentials = await loadCredentials();
    if (credentials === null) {
      setMessage("Connecte-toi dans Réglages > Compte pour retrouver toutes tes sorties.");
      return;
    }
    setLoading(true);
    try {
      setServerSessions(await fetchSessions(credentials, Date.now() / 1000 - SERVER_DAYS * 24 * 3600));
      setMessage(null);
    } catch (error) {
      const reason = error instanceof HistoryError ? error.message : "Historique indisponible.";
      setMessage(`${reason} Seules les sorties de cette session sont affichées.`);
    } finally {
      setLoading(false);
    }
  }, []);

  // Je recharge quand l'onglet s'affiche (ex. en revenant d'une sortie), et aussi, s'il
  // est déjà affiché, après une connexion (Réglages > Compte) ou la fin d'une sortie.
  useFocusEffect(
    useCallback(() => {
      refresh();
      // username et finished.length ne servent qu'à déclencher le rechargement.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refresh, username, finished.length]),
  );

  // Fusion : les sorties du serveur, plus celles du téléphone qu'il ne connaît pas encore.
  const known = new Set(serverSessions.map((session) => session.session_id));
  const merged = [...finished.filter((session) => !known.has(session.session_id)), ...serverSessions];

  // Filtre : ne garder que les sorties commencées dans la période choisie.
  const days = periodDays[period];
  const since = days === null ? 0 : openedAt - days * 24 * 3600;
  const sessions = merged
    .filter((session) => session.start_ts >= since)
    .sort((a, b) => b.start_ts - a.start_ts);

  const totalKm = sessions.reduce((sum, session) => sum + session.distance_km, 0);
  const avgTemp = averageTemp(sessions);
  // Les barres couvrent toujours les 7 derniers jours, quelle que soit la période choisie.
  const bars = kmPerDay(merged, openedAt);
  const maxKm = Math.max(...bars.map((bar) => bar.km), 1);

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg }]}
      data={sessions}
      keyExtractor={(session) => session.session_id}
      // Toucher une sortie ouvre son détail : trace GPS, courbes, alertes.
      renderItem={({ item }) => (
        <Pressable
          onPress={() => router.push({ pathname: "/sorties/[id]", params: { id: item.session_id } })}
          accessibilityRole="button"
          accessibilityLabel="Voir le détail de la sortie"
          style={({ pressed }) => pressed && styles.pressed}
        >
          <SessionRow session={item} />
        </Pressable>
      )}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      // Tirer la liste vers le bas pour la recharger depuis le serveur.
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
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

          {message !== null && <Text style={styles.message}>{message}</Text>}

          {/* Résumé de la période, avec les kilomètres des 7 derniers jours en barres */}
          <View style={styles.summary}>
            <View style={styles.summaryHeader}>
              <Text style={styles.summaryCaption}>{periodCaptions[period]}</Text>
              <View style={styles.summaryBadge}>
                <Text style={styles.summaryBadgeText}>
                  {sessions.length} sortie{sessions.length > 1 ? "s" : ""}
                </Text>
              </View>
            </View>
            <Text style={styles.summaryValue}>
              {totalKm.toFixed(1).replace(".", ",")}
              <Text style={styles.summaryUnit}> km</Text>
            </Text>
            <View style={styles.bars}>
              {bars.map((bar, i) => {
                const today = i === bars.length - 1;
                return (
                  <View key={bar.dayTs} style={styles.barColumn}>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.bar,
                          { height: `${Math.max(6, (bar.km / maxKm) * 100)}%` },
                          (today || bar.km === maxKm) && bar.km > 0 && styles.barStrong,
                        ]}
                      />
                    </View>
                    <Text style={[styles.barLabel, today && styles.barLabelToday]}>
                      {dayLetters[new Date(bar.dayTs * 1000).getDay()]}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.totals}>
            <Tile label="Temps total" icon="time-outline" value={formatDuration(totalDurationS(sessions))} tone="sky" />
            <Tile
              label="Temp. moyenne"
              icon="thermometer-outline"
              value={avgTemp === null ? "–" : String(Math.round(avgTemp))}
              unit={avgTemp === null ? undefined : "°C"}
              tone="violet"
            />
          </View>
          <Text style={styles.listTitle}>Sorties</Text>
        </View>
      }
      ListEmptyComponent={<Text style={styles.empty}>{loading ? "Chargement…" : "Aucune sortie sur cette période."}</Text>}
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
    gap: spacing.md,
  },
  summary: {
    backgroundColor: colors.inverse,
    borderRadius: radius.card + 2,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  summaryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  summaryCaption: {
    ...typography.label,
    fontSize: 14,
    color: colors.textMuted,
  },
  summaryBadge: {
    backgroundColor: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.textSecondary,
    borderRadius: radius.pill,
    paddingVertical: 2,
    paddingHorizontal: spacing.sm,
  },
  summaryBadgeText: {
    ...typography.label,
    color: colors.onInverse,
  },
  summaryValue: {
    fontSize: 40,
    fontWeight: "300",
    color: colors.onInverse,
  },
  summaryUnit: {
    fontSize: 16,
  },
  bars: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  barColumn: {
    flex: 1,
    alignItems: "center",
    gap: spacing.xs,
  },
  barTrack: {
    height: 70,
    width: "100%",
    justifyContent: "flex-end",
  },
  bar: {
    width: "100%",
    borderRadius: 6,
    backgroundColor: colors.textSecondary,
  },
  barStrong: {
    backgroundColor: colors.sky,
  },
  barLabel: {
    ...typography.label,
    color: colors.textMuted,
  },
  barLabelToday: {
    color: colors.onInverse,
    fontWeight: "600",
  },
  listTitle: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  pressed: {
    opacity: 0.7,
  },
  separator: {
    height: spacing.sm,
  },
  message: {
    ...typography.label,
    fontSize: 13,
    color: colors.textSecondary,
    backgroundColor: colors.surface,
    borderRadius: radius.tile,
    padding: spacing.md,
  },
  empty: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: spacing.xl,
  },
});
