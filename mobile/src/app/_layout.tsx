import { Stack } from "expo-router";

export default function RootLayout() {
  // Pas de barre de titre native : chaque écran dessine son propre en-tête.
  return <Stack screenOptions={{ headerShown: false }} />;
}
