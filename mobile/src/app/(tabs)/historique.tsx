import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MetricTile } from "@/components/MetricTile";
import { SessionRow } from "@/components/SessionRow";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useMqtt } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import { loadCredentials } from "@/lib/credentials";
import { fetchSessions, HistoryError } from "@/lib/historyApi";
import type { SessionSummary } from "@/types/history";

type Period = "week" | "month" | "all";

const periods: { key: Period; label: string }[] = [
  { key: "week", label: "Semaine" },
  { key: "month", label: "Mois" },
  { key: "all", label: "Tout" },
];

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

          <View style={styles.totals}>
            <MetricTile label="Sorties" icon="flag-outline" value={sessions.length} unit="" />
            <MetricTile label="Distance" icon="navigate-outline" value={totalKm} unit="km" decimals={1} />
          </View>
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
    gap: spacing.sm,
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
