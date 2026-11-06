import type Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";

import type { Activity, Thresholds } from "@/types/mqtt";

type ActivityInfo = {
  label: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  /** Profil de seuils envoyé au boîtier (T5) quand l'activité est choisie. */
  thresholds: Thresholds;
};

/** Ordre d'affichage des activités. */
export const ACTIVITIES: Activity[] = ["run", "hike", "fishing"];

/**
 * Profils par activité (décision D9).
 *
 * VALEURS PROVISOIRES, à justifier par des sources (Météo-France,
 * recommandations sport et chaleur / froid). Logique retenue :
 * - course : effort intense → sensible à la chaleur et à l'humidité, tolère le froid ;
 * - randonnée : effort long et modéré → tolérances intermédiaires ;
 * - pêche : immobile pendant des heures → sensible au froid, peu à l'humidité.
 */
export const activities: Record<Activity, ActivityInfo> = {
  run: {
    label: "Course",
    icon: "walk-outline",
    thresholds: {
      version: 1,
      activity: "run",
      temp_c: { orange_below: -5, red_below: -15, orange_above: 25, red_above: 30 },
      hum_pct: { orange_above: 80, red_above: 90 },
    },
  },
  hike: {
    label: "Randonnée",
    icon: "trail-sign-outline",
    thresholds: {
      version: 1,
      activity: "hike",
      temp_c: { orange_below: 0, red_below: -10, orange_above: 30, red_above: 35 },
      hum_pct: { orange_above: 90 },
    },
  },
  fishing: {
    label: "Pêche",
    icon: "fish-outline",
    thresholds: {
      version: 1,
      activity: "fishing",
      temp_c: { orange_below: 5, red_below: -5, orange_above: 32, red_above: 38 },
      hum_pct: { orange_above: 95 },
    },
  },
};
