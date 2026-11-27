/** Outils du partage avec les proches : code, lien de suivi, lien de carte. */
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";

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

/** Port du serveur HTTPS de la page de suivi sur le Mac (backend/web/serve_web.py, D34). */
const FOLLOW_PAGE_PORT = 8447;

/**
 * Lien de suivi à envoyer aux proches. Il ouvre la page de suivi (version web de
 * l'app), servie en HTTPS par le Mac (D34) : il marche que l'app soit lancée dans
 * Expo Go ou installée, et même quand le serveur de développement d'Expo est arrêté.
 * Fonctionne pour un appareil sur le même réseau ; depuis l'extérieur, il faudrait
 * héberger la page et le broker en ligne (évolution, voir D18).
 */
export function followLink(code: string): string | null {
  // Page déjà ouverte dans un navigateur : même adresse que la page actuelle.
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.origin}/suivre/${code}`;
  }
  // Expo Go : l'adresse du Mac vient du serveur Expo (« 192.168.1.20:8081 » → « 192.168.1.20 ») ;
  // app installée : elle est écrite dans l'app (app.config.js, D33).
  const fromExpo = Constants.expoConfig?.hostUri?.split(":")[0];
  const fromBuild = Constants.expoConfig?.extra?.serverHost;
  const host = fromExpo ?? (typeof fromBuild === "string" && fromBuild !== "" ? fromBuild : null);
  return host ? `https://${host}:${FOLLOW_PAGE_PORT}/suivre/${code}` : null;
}
