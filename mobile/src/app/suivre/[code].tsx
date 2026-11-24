import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FollowedPersonCard } from "@/components/FollowedPersonCard";
import { colors, spacing, typography } from "@/constants/theme";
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
 */
export default function SuivreScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ code: string }>();
  const code = normalizeShareCode(params.code ?? "");
  const valid = isShareCode(code);

  const { followed, follow } = useFollow();
  const { connection, shareStatuses, shareAlerts } = useMqtt();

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
      {valid ? (
        <FollowedPersonCard code={code} status={shareStatuses[code]} alert={shareAlerts[code]} large />
      ) : (
        <Text style={styles.text}>Ce lien de suivi n&apos;est pas valide. Demande un nouveau lien.</Text>
      )}

      <View style={styles.footer}>
        <Text style={styles.hint}>
          {connection === "connected" ? "Mise à jour en direct" : "Connexion en cours…"}
        </Text>
        <Pressable onPress={() => router.replace("/proches")} hitSlop={8}>
          <Text style={styles.link}>Ouvrir l&apos;app</Text>
        </Pressable>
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
  text: {
    ...typography.body,
    fontSize: 20,
    color: colors.textPrimary,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  hint: {
    ...typography.label,
    color: colors.textMuted,
  },
  link: {
    ...typography.label,
    color: colors.accent,
  },
});
