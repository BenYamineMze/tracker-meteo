/**
 * Règle de partage de la position avec les proches (D14, D31, D44).
 * Fonction pure : c'est le SEUL endroit où l'on décide, et elle est testée.
 */
import type { PositionPolicy } from "@/types/share";

export type ShareContext = {
  /** Réglage choisi par l'utilisateur dans l'onglet Proches. */
  policy: PositionPolicy;
  /** Demande d'un proche acceptée pour la sortie en cours (D31). */
  granted: boolean;
  /** Une alerte orage ou un SOS a eu lieu pendant la sortie, ou est en train d'être envoyé. */
  alert: boolean;
};

/**
 * Vrai si la position peut partir chez les proches.
 *
 * - une demande acceptée à la main (D31) l'emporte : c'est un consentement explicite, pour cette sortie ;
 * - « jamais » veut dire JAMAIS, même pendant une alerte ou un SOS (bug corrigé, D44) ;
 * - « toute la sortie » : toujours ;
 * - « en cas d'alerte » : seulement après une alerte ou un SOS.
 */
export function canSharePosition({ policy, granted, alert }: ShareContext): boolean {
  if (granted) return true;
  if (policy === "never") return false;
  if (policy === "always") return true;
  return alert;
}
