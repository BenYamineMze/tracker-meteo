import Ionicons from "@expo/vector-icons/Ionicons";
import type { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, radius, spacing } from "@/constants/theme";

/** Props que le navigateur d'onglets passe à une barre personnalisée. */
type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Icône de chaque onglet, par nom de fichier d'écran. */
const icons: Record<string, IconName> = {
  index: "home-outline",
  sortie: "map-outline",
  historique: "time-outline",
  proches: "people-outline",
  reglages: "options-outline",
};

/**
 * Barre d'onglets inspirée de la maquette : icônes seules,
 * onglet actif dans une pastille sombre.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom + spacing.sm }]}>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const { options } = descriptors[route.key];

        // Même comportement que la barre par défaut : on prévient le navigateur
        // de l'appui, puis on change d'onglet si personne ne l'a empêché.
        const onPress = () => {
          const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.title}
            style={[styles.tab, focused && styles.tabFocused]}
          >
            <Ionicons
              name={icons[route.name] ?? "ellipse-outline"}
              size={22}
              color={focused ? colors.onInverse : colors.textSecondary}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  tab: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  tabFocused: {
    backgroundColor: colors.inverse,
  },
});
