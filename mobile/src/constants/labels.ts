import type { LevelReason } from "@/types/mqtt";

/** Texte affiché pour chaque cause de niveau orange ou rouge. */
export const reasonLabels: Record<LevelReason, string> = {
  temp_low: "Température basse",
  temp_high: "Forte chaleur",
  hum_high: "Humidité élevée",
  storm: "Orage probable",
};

/** Conseil court affiché sous le niveau, pour la cause principale. */
export const reasonAdvice: Record<LevelReason, string> = {
  temp_low: "couvre-toi bien",
  temp_high: "bois avant de partir",
  hum_high: "ralentis l'effort",
  storm: "reste à l'abri",
};
