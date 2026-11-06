/** Fonctions de mise en forme pour l'affichage (français). */

/** Date courte, ex. « lun. 3 nov. ». `ts` en secondes Unix. */
export function formatShortDate(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** Durée lisible, ex. « 42 min » ou « 3 h 05 ». */
export function formatDuration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return `${hours} h ${String(minutes).padStart(2, "0")}`;
}

/** Distance en km avec une décimale et virgule, ex. « 6,4 km ». */
export function formatDistance(km: number): string {
  return `${km.toFixed(1).replace(".", ",")} km`;
}
