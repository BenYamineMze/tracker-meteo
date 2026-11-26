import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { ActivitySelector } from "@/components/ActivitySelector";
import { Screen } from "@/components/Screen";
import { ThresholdEditor } from "@/components/ThresholdEditor";
import { activities } from "@/constants/activities";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useActivity } from "@/context/ActivityContext";
import { DEVICE_ID } from "@/constants/mqtt";
import { useMqtt, type Connection } from "@/context/MqttContext";
import { useSession } from "@/context/SessionContext";
import type { Activity } from "@/types/mqtt";

/**
 * Réglages : seuils de sécurité par activité (T5), boîtier appairé,
 * et un outil de démonstration pour déclencher l'alerte.
 */
export default function ReglagesScreen() {
  const { activity, profiles, updateProfile, resetProfile } = useActivity();
  const { brokerUrl, connection, username, setCredentials, connectionError } = useMqtt();
  // Formulaire du compte : le mot de passe n'est jamais réaffiché une fois enregistré.
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const { home, setHome, setHomeHere, locationMode, setLocationMode, session } = useSession();
  // Activité dont on modifie les seuils (par défaut : l'activité choisie).
  const [editing, setEditing] = useState<Activity>(activity);
  const profile = profiles[editing];
  const [homeError, setHomeError] = useState<string | null>(null);

  const onSetHome = async () => {
    setHomeError(null);
    try {
      await setHomeHere();
    } catch (e) {
      setHomeError(e instanceof Error ? e.message : "Position introuvable.");
    }
  };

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

      {/* Sortie : maison et source de position */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Sortie</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Ionicons name="home-outline" size={18} color={colors.textSecondary} />
            <Text style={styles.rowLabel}>Maison</Text>
            <Text style={styles.rowValue}>{home ? "Définie" : "Non définie"}</Text>
          </View>
          <View style={styles.buttons}>
            <Pressable
              style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}
              onPress={onSetHome}
            >
              <Text style={styles.smallButtonText}>Ma position actuelle</Text>
            </Pressable>
            {home !== null && (
              <Pressable
                style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}
                onPress={() => setHome(null)}
              >
                <Text style={styles.smallButtonText}>Effacer</Text>
              </Pressable>
            )}
          </View>
          {homeError !== null && <Text style={styles.hint}>{homeError}</Text>}
          <Text style={styles.hint}>
            La maison sert à estimer le temps de retour. Elle reste sur ce téléphone : tes proches ne
            verront que la distance, jamais l&apos;adresse.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.row}>
            <Ionicons name="navigate-outline" size={18} color={colors.textSecondary} />
            <Text style={styles.rowLabel}>Source de position</Text>
          </View>
          <View style={styles.buttons}>
            {(["gps", "demo"] as const).map((mode) => {
              const selected = locationMode === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => setLocationMode(mode)}
                  disabled={session !== null}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: session !== null }}
                  style={[styles.smallButton, selected && styles.smallButtonSelected]}
                >
                  <Text style={[styles.smallButtonText, selected && styles.smallButtonTextSelected]}>
                    {mode === "gps" ? "GPS du téléphone" : "Parcours de démo"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>
            {session !== null
              ? "Termine la sortie en cours pour changer de source."
              : "Le parcours de démo rejoue une boucle enregistrée : utile pour une présentation en salle."}
          </Text>
        </View>
      </View>

      {/* Compte : accès au broker sécurisé (WSS, identifiant + mot de passe, D24) */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Compte</Text>
        <View style={styles.card}>
          {username !== null ? (
            <>
              <View style={styles.row}>
                <Ionicons name="person-circle-outline" size={18} color={colors.textSecondary} />
                <Text style={styles.rowLabel}>Connecté en tant que</Text>
                <Text style={styles.rowValue}>{username}</Text>
              </View>
              <Pressable
                style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}
                onPress={() => setCredentials(null)}
              >
                <Text style={styles.smallButtonText}>Se déconnecter</Text>
              </Pressable>
            </>
          ) : (
            <>
              <TextInput
                value={loginName}
                onChangeText={setLoginName}
                placeholder="Identifiant"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
              <TextInput
                value={loginPassword}
                onChangeText={setLoginPassword}
                placeholder="Mot de passe"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
              <Pressable
                style={({ pressed }) => [styles.smallButton, styles.smallButtonSelected, pressed && styles.pressed]}
                onPress={() => {
                  if (loginName.trim() === "" || loginPassword === "") return;
                  setCredentials({ username: loginName.trim(), password: loginPassword });
                  setLoginPassword("");
                }}
              >
                <Text style={[styles.smallButtonText, styles.smallButtonTextSelected]}>Se connecter</Text>
              </Pressable>
            </>
          )}
          {connectionError !== null && <Text style={styles.error}>{connectionError}</Text>}
          <Text style={styles.hint}>
            Le mot de passe est rangé dans le stockage chiffré du téléphone et ne voyage que dans la
            connexion chiffrée (WSS).
          </Text>
        </View>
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
          <Text style={styles.demoText}>Voir la dernière alerte</Text>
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
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  smallButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.tile,
  },
  smallButtonSelected: {
    backgroundColor: colors.inverse,
  },
  smallButtonText: {
    ...typography.label,
    fontSize: 13,
    color: colors.textPrimary,
  },
  input: {
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.tile,
    borderRadius: radius.tile,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  error: {
    ...typography.label,
    fontSize: 13,
    color: colors.textPrimary,
    backgroundColor: colors.accentBackground,
    borderRadius: radius.tile,
    padding: spacing.sm,
  },
  smallButtonTextSelected: {
    color: colors.onInverse,
  },
});
