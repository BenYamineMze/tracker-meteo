import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ActivitySelector } from "@/components/ActivitySelector";
import { Screen } from "@/components/Screen";
import { ThresholdEditor } from "@/components/ThresholdEditor";
import { activities } from "@/constants/activities";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useActivity } from "@/context/ActivityContext";
import { DEVICE_ID } from "@/constants/mqtt";
import { useMqtt, type Connection } from "@/context/MqttContext";
import type { Activity } from "@/types/mqtt";

/**
 * Réglages : seuils de sécurité par activité (T5), boîtier appairé,
 * et un outil de démonstration pour déclencher l'alerte.
 */
export default function ReglagesScreen() {
  const { activity, profiles, updateProfile, resetProfile } = useActivity();
  const { brokerUrl, connection } = useMqtt();
  // Activité dont on modifie les seuils (par défaut : l'activité choisie).
  const [editing, setEditing] = useState<Activity>(activity);
  const profile = profiles[editing];

  return (
    <Screen>
      <Text style={styles.title}>Réglages</Text>

      {/* Seuils */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Seuils de sécurité</Text>
        <ActivitySelector selected={editing} onSelect={setEditing} />

        <ThresholdEditor
          title="Température"
          unit="°C"
          bounds={profile.temp_c}
          onChange={(temp_c) => updateProfile(editing, { ...profile, temp_c })}
        />
        <ThresholdEditor
          title="Humidité"
          unit="%"
          bounds={profile.hum_pct}
          onChange={(hum_pct) => updateProfile(editing, { ...profile, hum_pct })}
        />

        <View style={styles.footer}>
          {/* Le profil de l'activité choisie est envoyé au boîtier (T5) par ThresholdsSync. */}
          <Text style={styles.hint}>
            Profil « {activities[editing].label} » · version {profile.version}
          </Text>
          <Pressable onPress={() => resetProfile(editing)} hitSlop={8}>
            <Text style={styles.link}>Valeurs par défaut</Text>
          </Pressable>
        </View>
        <Text style={styles.hint}>
          L&apos;orage (chute de pression) reste une alerte rouge pour toutes les activités.
        </Text>
      </View>

      {/* Boîtier */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Boîtier</Text>
        <View style={styles.card}>
          <Row icon="hardware-chip-outline" label="Identifiant" value={DEVICE_ID} />
          <Row icon="server-outline" label="Broker" value={brokerUrl} />
          <Row icon="pulse-outline" label="Connexion" value={connectionLabels[connection]} />
        </View>
      </View>

      {/* Démonstration */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Démonstration</Text>
        <Pressable
          style={({ pressed }) => [styles.card, styles.demoButton, pressed && styles.pressed]}
          onPress={() => router.push("/alerte")}
        >
          <Ionicons name="thunderstorm-outline" size={20} color={colors.textPrimary} />
          <Text style={styles.demoText}>Simuler une alerte orage</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
    </Screen>
  );
}

const connectionLabels: Record<Connection, string> = {
  connecting: "Connexion…",
  connected: "Connecté",
  offline: "Déconnecté",
};

type RowProps = {
  icon: "hardware-chip-outline" | "server-outline" | "pulse-outline";
  label: string;
  value: string;
};

function Row({ icon, label, value }: RowProps) {
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={colors.textSecondary} />
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  section: {
    gap: spacing.sm,
  },
  sectionLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  hint: {
    ...typography.label,
    color: colors.textMuted,
  },
  link: {
    ...typography.label,
    fontSize: 13,
    color: colors.accent,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  rowLabel: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
  },
  rowValue: {
    ...typography.body,
    color: colors.textSecondary,
  },
  demoButton: {
    flexDirection: "row",
    alignItems: "center",
  },
  demoText: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
  },
  pressed: {
    opacity: 0.8,
  },
});
