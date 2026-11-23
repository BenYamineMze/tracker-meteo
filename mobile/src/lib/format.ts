/** Fonctions de mise en forme pour l'affichage (français). */

/** Date courte, ex. « lun. 3 nov. ». `ts` en secondes Unix. */
export function formatShortDate(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** Heure courte, ex. « 18:30 ». `ts` en secondes Unix. */
export function formatTime(ts: number): string {
  return new Date(ts * 1000).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/** Durée lisible, ex. « 42 min » ou « 3 h 05 ». */
export function formatDuration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return `${hours} h ${String(minutes).padStart(2, "0")}`;
}

/** Temps écoulé lisible, ex. « à l'instant », « il y a 12 s », « il y a 3 min », « il y a 2 h ». */
export function formatAgo(seconds: number): string {
  if (seconds < 5) return "à l'instant";
  if (seconds < 60) return `il y a ${Math.floor(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  return `il y a ${Math.floor(minutes / 60)} h`;
}

/** Chrono « hh:mm:ss », ex. « 00:42:18 ». */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Nombre décimal à la française avec signe, ex. « -0,4 ». */
export function formatSigned(value: number, decimals = 1): string {
  const text = value.toFixed(decimals).replace(".", ",");
  return value > 0 ? `+${text}` : text;
}

/** Distance en km avec une décimale et virgule, ex. « 6,4 km ». */
export function formatDistance(km: number): string {
  return `${km.toFixed(1).replace(".", ",")} km`;
}
