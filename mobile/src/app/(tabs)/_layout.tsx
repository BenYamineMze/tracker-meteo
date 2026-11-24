import { Tabs } from "expo-router";

import { TabBar } from "@/components/TabBar";

/** Navigation par onglets : un onglet = un fichier de ce dossier. */
export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: "Accueil" }} />
      <Tabs.Screen name="sortie" options={{ title: "Sortie" }} />
      <Tabs.Screen name="historique" options={{ title: "Historique" }} />
      <Tabs.Screen name="proches" options={{ title: "Proches" }} />
      <Tabs.Screen name="reglages" options={{ title: "Réglages" }} />
    </Tabs>
  );
}
