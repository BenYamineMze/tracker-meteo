import { StyleSheet, Text } from "react-native";

import { Screen } from "@/components/Screen";
import { colors, typography } from "@/constants/theme";

/** Sortie en cours : chrono, trace GPS, tendance de pression. À construire. */
export default function SortieScreen() {
  return (
    <Screen>
      <Text style={styles.title}>Sortie en cours</Text>
      <Text style={styles.body}>Écran à venir : chrono, distance, trace GPS et tendance de pression.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...typography.title, color: colors.textPrimary },
  body: { ...typography.body, color: colors.textSecondary },
});
