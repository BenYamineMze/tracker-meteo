/**
 * Messages de l'espace de partage avec les proches (share/{code}/...).
 * Traduction TypeScript du contrat T9 et T10 (docs/architecture.md, décisions D13 à D15).
 */
import type { Activity, LevelReason, SafetyLevel } from "./mqtt";

/** Qui peut voir la position (D14). */
export type PositionPolicy = "never" | "alert" | "always";

/** Position partagée avec les proches. */
export type SharedPosition = {
  lat: number;
  lon: number;
  acc_m: number;
  ts: number;
};

/** T9 — share/{code}/status — retained. */
export type ShareStatus =
  | {
      ts: number;
      name: string;
      active: true;
      session_id: string;
      activity: Activity;
      started_ts: number;
      expected_return_ts: number | null;
      level: SafetyLevel;
      reasons: LevelReason[];
      /** Distance et temps estimé jusqu'à la maison (l'adresse n'est jamais publiée). */
      home: { distance_km: number; eta_min: number } | null;
      /** Présente seulement si le réglage de partage le permet. */
      position: SharedPosition | null;
      position_policy: PositionPolicy;
    }
  | {
      ts: number;
      name: string;
      active: false;
    };

/** T10 — share/{code}/alert — alerte orage relayée, SOS, ou « tout va bien ». */
export type ShareAlert = {
  id: string;
  ts: number;
  type: "storm" | "sos" | "ok";
  level: SafetyLevel;
  message: string;
  position: SharedPosition | null;
};
