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

/**
 * Lien de suivi à envoyer aux proches. Il ouvre la version web de l'app
 * (servie par le Mac en développement) sur l'« écran à la maison ».
 * Fonctionne pour un appareil sur le même Wi-Fi ; depuis l'extérieur, il
 * faudrait héberger l'app et le broker en ligne (évolution, voir D18).
 */
export function followLink(code: string): string | null {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.origin}/suivre/${code}`;
  }
  // Sur le téléphone : l'adresse du serveur de développement, ex. « 192.168.1.20:8081 ».
  const host = Constants.expoConfig?.hostUri;
  return host ? `http://${host}/suivre/${code}` : null;
}

/** Lien vers la position sur OpenStreetMap (fonctionne partout, sans clé ni application). */
export function mapLink(lat: number, lon: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
}
