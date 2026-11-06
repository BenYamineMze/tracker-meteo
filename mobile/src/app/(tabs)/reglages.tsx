import { StyleSheet, Text } from "react-native";

import { Screen } from "@/components/Screen";
import { colors, typography } from "@/constants/theme";

/** Réglages : profils de seuils par activité, boîtier appairé. À construire. */
export default function ReglagesScreen() {
  return (
    <Screen>
      <Text style={styles.title}>Réglages</Text>
      <Text style={styles.body}>Écran à venir : seuils par activité et boîtier appairé.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...typography.title, color: colors.textPrimary },
  body: { ...typography.body, color: colors.textSecondary },
});
