import type { LevelReason } from "@/types/mqtt";

/** Texte affiché pour chaque cause de niveau orange ou rouge. */
export const reasonLabels: Record<LevelReason, string> = {
  temp_low: "Température basse",
  temp_high: "Forte chaleur",
  hum_high: "Humidité élevée",
  storm: "Orage probable",
};
