import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { colors, radius, spacing, typography } from "@/constants/theme";
import { useMqtt } from "@/context/MqttContext";

type Props = {
  /** Texte d'aide sous le formulaire (dépend de l'écran). */
  hint?: string;
};

/**
 * Formulaire de connexion au broker sécurisé (compte d'app, D24).
 *
 * Utilisé dans Réglages > Compte, et sur l'écran de suivi ouvert depuis un lien,
 * où le proche doit entrer le compte que le sportif lui a donné.
 * Le mot de passe n'est jamais réaffiché une fois enregistré.
 */
export function LoginForm({ hint }: Props) {
  const { setCredentials, connectionError } = useMqtt();
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const submit = () => {
    if (loginName.trim() === "" || loginPassword === "") return;
    setCredentials({ username: loginName.trim(), password: loginPassword });
    setLoginPassword("");
  };

  return (
    <View style={styles.form}>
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
        onSubmitEditing={submit}
        placeholder="Mot de passe"
        placeholderTextColor={colors.textMuted}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
      />
      <Pressable style={({ pressed }) => [styles.button, pressed && styles.pressed]} onPress={submit}>
        <Text style={styles.buttonText}>Se connecter</Text>
      </Pressable>
      {connectionError !== null && <Text style={styles.error}>{connectionError}</Text>}
      {hint !== undefined && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.md,
  },
  input: {
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.tile,
    borderRadius: radius.tile,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  button: {
    alignSelf: "flex-start",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.inverse,
  },
  buttonText: {
    ...typography.label,
    fontSize: 13,
    color: colors.onInverse,
  },
  pressed: {
    opacity: 0.8,
  },
  error: {
    ...typography.label,
    fontSize: 13,
    color: colors.textPrimary,
    backgroundColor: colors.accentBackground,
    borderRadius: radius.tile,
    padding: spacing.sm,
  },
  hint: {
    ...typography.label,
    color: colors.textMuted,
  },
});
