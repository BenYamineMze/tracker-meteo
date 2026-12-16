import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState, type ComponentProps } from "react";
import { Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";

import { FollowedPersonCard } from "@/components/FollowedPersonCard";
import { Screen } from "@/components/Screen";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useFollow } from "@/context/FollowContext";
import { useMqtt } from "@/context/MqttContext";
import { useShare } from "@/context/ShareContext";
import { followLink, formatShareCode } from "@/lib/share";
import type { PositionPolicy } from "@/types/share";

type IconName = ComponentProps<typeof Ionicons>["name"];

const POLICIES: { value: PositionPolicy; label: string; icon: IconName; hint: string }[] = [
  { value: "never", label: "Jamais", icon: "eye-off-outline", hint: "Tes proches voient ta sortie et tes alertes, jamais ta position." },
  {
    value: "alert",
    label: "En cas d'alerte",
    icon: "warning-outline",
    hint: "Ta position est envoyée automatiquement dès qu'une alerte orage ou un SOS se déclenche, puis jusqu'à la fin de la sortie.",
  },
  { value: "always", label: "Toute la sortie", icon: "location-outline", hint: "Tes proches voient ta position pendant toute la sortie." },
];

/**
 * Onglet Proches (D13) : ce que JE partage (code, lien, position) et les
 * personnes que JE suis. Une même personne peut faire les deux.
 */
export default function ProchesScreen() {
  const { code, name, setName, policy, setPolicy, regenerateCode, positionGranted, stopGrant } = useShare();
  const { followed, follow, unfollow } = useFollow();
  const { shareStatuses, shareAlerts, username } = useMqtt();

  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  const link = code ? followLink(code) : null;

  const onShare = async () => {
    if (!code) return;
    const message = link
      ? `Suis ma sortie en direct : ${link}\n(ou code ${formatShareCode(code)} dans l'app)`
      : `Mon code de suivi : ${formatShareCode(code)}`;
    try {
      await Share.share({ message });
    } catch {
      // Partage indisponible (certains navigateurs) : le lien reste affiché et sélectionnable.
    }
  };

  const onFollow = () => {
    const error = follow(input);
    setInputError(error);
    if (error === null) setInput("");
  };

  return (
    <Screen>
      <Text style={styles.title}>Proches</Text>

      {/* ------------------------------ Mon partage ------------------------------ */}
      <View style={styles.hero}>
        <View style={styles.ring} />
        <Text style={styles.heroCaption}>Ton code de suivi</Text>
        <Text style={styles.code} selectable>
          {code ? formatShareCode(code) : "…"}
        </Text>
        {link && (
          <Text style={styles.link} selectable>
            {link}
          </Text>
        )}

        <Text style={[styles.heroCaption, { marginTop: spacing.sm }]}>Ton prénom, affiché chez tes proches</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          // Sans prénom, mes proches voient le nom de mon compte.
          placeholder={username ? `Ton prénom (sinon « ${username} »)` : "Ton prénom"}
          placeholderTextColor={colors.textMuted}
          maxLength={40}
          style={[styles.input, { backgroundColor: colors.surface }]}
        />

        <View style={styles.buttons}>
          <Pressable style={({ pressed }) => [styles.primary, pressed && styles.pressed]} onPress={onShare}>
            <Ionicons name="share-outline" size={18} color={colors.onInverse} />
            <Text style={styles.primaryText}>Envoyer le lien</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            onPress={() => setConfirmRegenerate(true)}
          >
            <Text style={styles.secondaryText}>Nouveau code</Text>
          </Pressable>
        </View>

        {confirmRegenerate && (
          <View style={styles.confirm}>
            <Text style={styles.hint}>
              Tous ceux qui te suivent perdront l&apos;accès. Il faudra leur renvoyer le nouveau lien.
            </Text>
            <View style={styles.buttons}>
              <Pressable
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                onPress={() => {
                  regenerateCode();
                  setConfirmRegenerate(false);
                }}
              >
                <Text style={styles.secondaryText}>Confirmer</Text>
              </Pressable>
              <Pressable onPress={() => setConfirmRegenerate(false)} hitSlop={8}>
                <Text style={styles.cancel}>Annuler</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Qui voit ma position ?</Text>
        <View style={styles.policies}>
          {POLICIES.map(({ value, label, icon }) => {
            const selected = policy === value;
            return (
              <Pressable
                key={value}
                onPress={() => setPolicy(value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.policy, selected && styles.policySelected]}
              >
                <Ionicons name={icon} size={22} color={colors.textPrimary} />
                <Text style={[styles.policyText, selected && styles.policyTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>{POLICIES.find((p) => p.value === policy)?.hint}</Text>
        {/* Demande d'un proche acceptée (D31) : elle prime sur le réglage jusqu'à la fin de la sortie. */}
        {positionGranted && (
          <View style={[styles.confirm, { backgroundColor: colors.surface }]}>
            <Text style={styles.hint}>
              Tu as accepté une demande : ta position est visible par tes proches jusqu&apos;à la fin de cette
              sortie.
            </Text>
            <Pressable style={({ pressed }) => [styles.secondary, pressed && styles.pressed]} onPress={stopGrant}>
              <Text style={styles.secondaryText}>Arrêter de partager</Text>
            </Pressable>
          </View>
        )}
        <Text style={styles.hint}>
          Ton adresse n&apos;est jamais partagée : tes proches voient seulement ta distance de la maison. Les
          boutons SOS et « Tout va bien » sont sur l&apos;écran Sortie.
        </Text>
      </View>

      {/* ------------------------- Personnes que je suis ------------------------- */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Personnes que je suis</Text>
        <View style={[styles.card, styles.row]}>
          <TextInput
            value={input}
            onChangeText={(text) => {
              setInput(text);
              setInputError(null);
            }}
            placeholder="Code, ex. K7Q2-M9XA"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            onSubmitEditing={onFollow}
            style={[styles.input, { flex: 1 }]}
          />
          <Pressable style={({ pressed }) => [styles.primary, pressed && styles.pressed]} onPress={onFollow}>
            <Text style={styles.primaryText}>Suivre</Text>
          </Pressable>
        </View>
        {inputError !== null && <Text style={styles.error}>{inputError}</Text>}

        {followed.length === 0 ? (
          <Text style={styles.hint}>
            Demande son code ou son lien à la personne que tu veux suivre. Tu verras sa sortie, son retour
            prévu et ses alertes.
          </Text>
        ) : (
          followed.map((followedCode) => (
            <View key={followedCode} style={styles.section}>
              <FollowedPersonCard
                code={followedCode}
                status={shareStatuses[followedCode]}
                alert={shareAlerts[followedCode]}
                onRemove={() => unfollow(followedCode)}
              />
              <Pressable
                onPress={() => router.push({ pathname: "/suivre/[code]", params: { code: followedCode } })}
                hitSlop={4}
              >
                <Text style={styles.link}>Ouvrir en écran à la maison</Text>
              </Pressable>
            </View>
          ))
        )}
      </View>
    </Screen>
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
  sectionTitle: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  hero: {
    backgroundColor: colors.sky,
    borderRadius: radius.card + 2,
    padding: spacing.lg,
    gap: spacing.xs,
    overflow: "hidden",
  },
  ring: {
    position: "absolute",
    right: -50,
    top: -50,
    width: 170,
    height: 170,
    borderRadius: radius.pill,
    borderWidth: 22,
    borderColor: colors.accent,
    opacity: 0.08,
  },
  heroCaption: {
    ...typography.label,
    fontSize: 13,
    color: colors.skyText,
  },
  policies: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  policy: {
    flex: 1,
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.tile + 2,
    borderWidth: 2,
    borderColor: colors.surface,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  policySelected: {
    borderColor: colors.inverse,
  },
  policyText: {
    ...typography.label,
    fontSize: 13,
    color: colors.textPrimary,
    textAlign: "center",
  },
  policyTextSelected: {
    fontWeight: "600",
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  input: {
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.tile,
    borderRadius: radius.tile,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  code: {
    ...typography.display,
    fontSize: 30,
    color: colors.skyText,
    letterSpacing: 2,
    fontVariant: ["tabular-nums"],
  },
  link: {
    ...typography.label,
    fontSize: 13,
    color: colors.accent,
  },
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  primary: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.inverse,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  primaryText: {
    ...typography.body,
    fontWeight: "600",
    color: colors.onInverse,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  secondaryText: {
    ...typography.body,
    color: colors.textPrimary,
  },
  cancel: {
    ...typography.body,
    color: colors.textSecondary,
  },
  confirm: {
    gap: spacing.sm,
    backgroundColor: colors.tile,
    borderRadius: radius.tile,
    padding: spacing.md,
  },
  hint: {
    ...typography.label,
    color: colors.textMuted,
  },
  error: {
    ...typography.label,
    color: colors.textPrimary,
  },
  pressed: {
    opacity: 0.8,
  },
});
