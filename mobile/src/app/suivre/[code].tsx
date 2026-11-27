import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FollowedPersonCard } from "@/components/FollowedPersonCard";
import { LoginForm } from "@/components/LoginForm";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useFollow } from "@/context/FollowContext";
import { useMqtt } from "@/context/MqttContext";
import { isShareCode, normalizeShareCode } from "@/lib/share";

/**
 * « Écran à la maison » : ouvert depuis le lien de suivi (…/suivre/K7Q2M9XA).
 *
 * Pensé pour une tablette ou une télé qui reste allumée, ou pour un proche qui
 * n'a pas l'app : grand format, aucun réglage, mise à jour en temps réel.
 * La personne est ajoutée à la liste suivie de cet appareil, pour qu'il
 * reçoive aussi ses alertes.
 *
 * Depuis la sécurisation du broker (D24), il faut un compte pour se connecter :
 * sans compte enregistré sur cet appareil (cas d'un navigateur qui ouvre le lien
 * pour la première fois), l'écran demande le compte « proche » donné par le
 * sportif. Ce compte ne peut que LIRE l'espace de partage (D30).
 */
export default function SuivreScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ code: string }>();
  const code = normalizeShareCode(params.code ?? "");
  const valid = isShareCode(code);

  const { followed, follow } = useFollow();
  const { connection, shareStatuses, shareAlerts, username, connectionError, setCredentials } = useMqtt();

  useEffect(() => {
    if (valid && !followed.includes(code)) follow(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, valid]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl },
      ]}
    >
      {valid && username === null && (
        <View style={styles.card}>
          <Text style={styles.title}>Connexion requise</Text>
          <Text style={styles.hint}>
            Pour suivre cette sortie, entre le compte que la personne t&apos;a donné. Ce compte permet
            seulement de voir ce qu&apos;elle partage.
          </Text>
          <LoginForm />
        </View>
      )}

      {valid ? (
        <FollowedPersonCard code={code} status={shareStatuses[code]} alert={shareAlerts[code]} large />
      ) : (
        <Text style={styles.text}>Ce lien de suivi n&apos;est pas valide. Demande un nouveau lien.</Text>
      )}

      <View style={styles.footer}>
        <Text style={styles.hint}>
          {username === null
            ? "Non connecté"
            : connection === "connected"
              ? "Mise à jour en direct"
              : (connectionError ?? "Connexion en cours…")}
        </Text>
        <View style={styles.links}>
          {/* Mauvais compte, ou mot de passe refusé : on revient au formulaire. */}
          {username !== null && connection !== "connected" && (
            <Pressable onPress={() => setCredentials(null)} hitSlop={8}>
              <Text style={styles.link}>Changer de compte</Text>
            </Pressable>
          )}
          <Pressable onPress={() => router.replace("/proches")} hitSlop={8}>
            <Text style={styles.link}>Ouvrir l&apos;app</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.xl,
    gap: spacing.xl,
    maxWidth: 900,
    width: "100%",
    alignSelf: "center",
  },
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
  text: {
    ...typography.body,
    fontSize: 20,
    color: colors.textPrimary,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.lg,
  },
  links: {
    flexDirection: "row",
    gap: spacing.lg,
  },
  hint: {
    ...typography.label,
    color: colors.textMuted,
    flexShrink: 1,
  },
  link: {
    ...typography.label,
    color: colors.accent,
  },
});
