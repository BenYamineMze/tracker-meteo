import Ionicons from "@expo/vector-icons/Ionicons";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing, typography } from "@/constants/theme";
import { useShare } from "@/context/ShareContext";

/**
 * Demande de position d'un proche (T11, D31), côté SPORTIF.
 *
 * S'affiche par-dessus n'importe quel écran : la décision revient au sportif, et à lui
 * seul. S'il accepte, sa position est visible jusqu'à la fin de la sortie en cours ; puis
 * on revient à son réglage habituel. S'il refuse, le proche est prévenu, et ses nouvelles
 * demandes sont ignorées pendant 10 minutes.
 */
export function ShareRequestPrompt() {
  const { pendingRequest, acceptRequest, refuseRequest } = useShare();

  return (
    <Modal visible={pendingRequest !== null} transparent animationType="fade" onRequestClose={refuseRequest}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Ionicons name="location-outline" size={32} color={colors.accent} />
          <Text style={styles.title}>Demande de position</Text>
          <Text style={styles.body}>
            <Text style={styles.strong}>{pendingRequest?.from}</Text> demande à voir ta position.
          </Text>
          <Text style={styles.hint}>
            Si tu acceptes, ta position sera visible par tes proches jusqu&apos;à la fin de cette sortie.
            Tu pourras arrêter à tout moment dans l&apos;onglet Proches.
          </Text>
          <View style={styles.buttons}>
            <Pressable style={({ pressed }) => [styles.button, pressed && styles.pressed]} onPress={refuseRequest}>
              <Text style={styles.buttonText}>Refuser</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}
              onPress={acceptRequest}
            >
              <Text style={[styles.buttonText, styles.primaryText]}>Accepter</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: "center",
  },
  title: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  body: {
    ...typography.body,
    color: colors.textPrimary,
    textAlign: "center",
  },
  strong: {
    fontWeight: "600",
  },
  hint: {
    ...typography.label,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: "center",
  },
  buttons: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  button: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    backgroundColor: colors.tile,
  },
  primary: {
    backgroundColor: colors.inverse,
  },
  buttonText: {
    ...typography.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  primaryText: {
    color: colors.onInverse,
  },
  pressed: {
    opacity: 0.8,
  },
});
