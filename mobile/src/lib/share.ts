/** Outils du partage avec les proches : code, lien de suivi, lien de carte. */
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";

import { getServerHost } from "@/constants/mqtt";
import { serverUrls } from "@/lib/server";

/**
 * Alphabet du code de partage : sans les caractères qui se confondent à
 * l'œil ou à l'oral (0/O, 1/I/L), puisque le code peut être dicté ou recopié.
 */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const SHARE_CODE_LENGTH = 8;

/**
 * Génère un code de partage aléatoire, ex. « K7Q2M9XA ».
 * On utilise le générateur cryptographique du téléphone : `Math.random()` est
 * prévisible, et ce code donne accès à la sortie d'une personne.
 * 31^8 ≈ 850 milliards de codes possibles : impossible à deviner au hasard.
 */
export function generateShareCode(): string {
  const bytes = Crypto.getRandomBytes(SHARE_CODE_LENGTH);
  let code = "";
  for (const byte of bytes) code += ALPHABET[byte % ALPHABET.length];
  return code;
}

/** Nettoie un code saisi par l'utilisateur : majuscules, sans espaces ni tirets. */
export function normalizeShareCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Vrai si la chaîne a la forme d'un code de partage. */
export function isShareCode(code: string): boolean {
  return code.length === SHARE_CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c));
}

/** Affichage lisible : « K7Q2-M9XA ». */
export function formatShareCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/**
 * Lien de suivi à envoyer aux proches : la page de suivi (version web de l'app), servie
 * en HTTPS par le même serveur que le broker. Avec le VPS (D35), il marche depuis
 * n'importe quel réseau ; avec le Mac (D34), seulement sur le réseau local.
 */
export function followLink(code: string): string {
  // Page déjà ouverte dans un navigateur : même adresse que la page actuelle.
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.origin}/suivre/${code}`;
  }
  return `${serverUrls(getServerHost()).follow}/suivre/${code}`;
}
