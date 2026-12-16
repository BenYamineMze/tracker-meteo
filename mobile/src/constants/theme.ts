/**
 * Thème de l'application Tracker Météo-Activité.
 *
 * Règle (décision D6) : le vert, l'orange et le rouge sont RÉSERVÉS à l'état de sécurité.
 * Aucun élément décoratif ne doit les utiliser. Les écrans n'écrivent jamais
 * une couleur en dur : ils passent toujours par ce fichier.
 */

// ---------------------------------------------------------------------------
// Niveaux de sécurité — le type vient du contrat MQTT (src/types/mqtt.ts)
// ---------------------------------------------------------------------------

import type { SafetyLevel } from "@/types/mqtt";

export type { SafetyLevel };

type SafetyColors = {
  /** Couleur pleine : pastille LED, icône, bordure */
  solid: string;
  /** Fond pâle : grande carte d'état, badge */
  background: string;
  /** Texte lisible posé sur `background` */
  text: string;
  /** Libellé affiché à l'utilisateur */
  label: string;
  /** Texte lisible posé sur `solid` (grande carte de l'accueil) */
  onSolid: string;
};

export const safety: Record<SafetyLevel, SafetyColors> = {
  green: {
    solid: "#34A853",
    background: "#E6F4EA",
    text: "#1E5E30",
    label: "Conditions optimales",
    onSolid: "#0B2E16",
  },
  orange: {
    solid: "#F29900",
    background: "#FEF3DC",
    text: "#7A4A00",
    label: "Vigilance",
    onSolid: "#3D2600",
  },
  red: {
    solid: "#D93025",
    background: "#FCE8E6",
    text: "#8C1D18",
    label: "Danger, sortie déconseillée",
    onSolid: "#FFFFFF",
  },
};

/** Renvoie le jeu de couleurs correspondant à un niveau reçu du boîtier. */
export function getSafetyColors(level: SafetyLevel): SafetyColors {
  return safety[level];
}

// ---------------------------------------------------------------------------
// Couleurs neutres et accent
// ---------------------------------------------------------------------------

export const colors = {
  /** Fond de l'écran */
  background: "#F2F2F4",
  /** Fond des cartes principales */
  surface: "#FFFFFF",
  /** Fond des petites tuiles (mesures) */
  tile: "#F2F2F4",
  /** Bordures fines, séparateurs */
  border: "#E3E3E8",

  textPrimary: "#16161A",
  textSecondary: "#6B6B76",
  textMuted: "#9C9CA6",

  /** Accent (carte boîtier, liens) — bleu, volontairement éloigné du vert de sécurité */
  accent: "#2F6FDE",
  accentBackground: "#E3EDFC",
  accentText: "#173C7A",

  /** Teintes pastel des tuiles de l'accueil (jamais vert, orange ou rouge : D6) */
  sky: "#E6F1FB",
  skyText: "#0C447C",
  violet: "#EEEDFE",
  violetText: "#3C3489",

  /** Éléments sombres : onglet actif, bouton principal */
  inverse: "#16161A",
  onInverse: "#FFFFFF",
} as const;

/**
 * Teintes des tuiles et des carrés d'icônes (D42). Aucune n'est verte, orange
 * ou rouge : ces trois couleurs restent réservées à l'état de sécurité (D6).
 */
export type Tone = "sky" | "violet" | "plain" | "grey" | "dark";

export const tones: Record<Tone, { bg: string; fg: string }> = {
  sky: { bg: colors.sky, fg: colors.skyText },
  violet: { bg: colors.violet, fg: colors.violetText },
  plain: { bg: colors.surface, fg: colors.textPrimary },
  grey: { bg: colors.border, fg: colors.textPrimary },
  dark: { bg: colors.inverse, fg: colors.onInverse },
};

// ---------------------------------------------------------------------------
// Espacements, arrondis, typographie
// ---------------------------------------------------------------------------

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  /** Tuiles de mesure */
  tile: 16,
  /** Grandes cartes */
  card: 22,
  /** Boutons et badges en forme de pilule */
  pill: 999,
} as const;

export const typography = {
  /** Gros chiffres (chrono, mesure principale) */
  display: { fontSize: 34, fontWeight: "600" },
  /** Titre d'écran */
  title: { fontSize: 26, fontWeight: "600" },
  /** Valeur dans une tuile */
  value: { fontSize: 22, fontWeight: "600" },
  /** Titre de carte */
  heading: { fontSize: 17, fontWeight: "600" },
  body: { fontSize: 15, fontWeight: "400" },
  /** Libellé au-dessus d'une valeur */
  label: { fontSize: 12, fontWeight: "400" },
} as const;
