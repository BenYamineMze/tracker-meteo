// Tests de la validation des messages reçus : tout ce qui vient du réseau est vérifié
// avant d'être affiché ou utilisé (dossier sécurité, risque R12).
import { describe, expect, it } from "vitest";

import {
  isShareAnswer,
  isShareRequest,
  isShareStatus,
  isTelemetry,
  parseJson,
} from "@/lib/validate";

const activeStatus = {
  ts: 1000,
  name: "Mze",
  active: true,
  session_id: "s-1",
  activity: "hike",
  started_ts: 900,
  expected_return_ts: null,
  level: "green",
  reasons: [],
  home: null,
  position: null,
  position_policy: "alert",
};

describe("mesures du boîtier (T1)", () => {
  it("accepte une mesure valide", () => {
    expect(isTelemetry({ ts: 1, temp_c: 21.5, hum_pct: 40, press_hpa: 1015 })).toBe(true);
  });

  it("refuse un champ manquant ou du mauvais type", () => {
    expect(isTelemetry({ ts: 1, temp_c: 21.5, hum_pct: 40 })).toBe(false);
    expect(isTelemetry({ ts: 1, temp_c: "21", hum_pct: 40, press_hpa: 1015 })).toBe(false);
    expect(isTelemetry(null)).toBe(false);
  });
});

describe("statut partagé (T9)", () => {
  it("accepte un statut d'une ancienne version (sans les champs D31)", () => {
    expect(isShareStatus(activeStatus)).toBe(true);
  });

  it("accepte les champs D31 valides", () => {
    expect(
      isShareStatus({
        ...activeStatus,
        weather: { temp_c: 18, hum_pct: 70, press_trend: "falling" },
        distance_km: 3.2,
        speed_kmh: null,
        device_online: true,
        position_granted: false,
      }),
    ).toBe(true);
  });

  it("refuse des champs D31 invalides", () => {
    expect(isShareStatus({ ...activeStatus, distance_km: -1 })).toBe(false);
    expect(isShareStatus({ ...activeStatus, weather: { temp_c: 18, hum_pct: 70, press_trend: "chute" } })).toBe(false);
  });

  it("refuse un nom vide ou trop long (il est affiché tel quel)", () => {
    expect(isShareStatus({ ...activeStatus, name: "" })).toBe(false);
    expect(isShareStatus({ ...activeStatus, name: "x".repeat(41) })).toBe(false);
  });

  it("refuse une position hors de la Terre", () => {
    expect(isShareStatus({ ...activeStatus, position: { lat: 120, lon: 0, acc_m: 5, ts: 1 } })).toBe(false);
  });
});

describe("demande et réponse de position (T11, T12)", () => {
  it("accepte une demande valide", () => {
    expect(isShareRequest({ id: "r-1", ts: 1, from: "Marie", kind: "position" })).toBe(true);
  });

  it("refuse un prénom vide ou trop long, ou une autre demande que la position", () => {
    expect(isShareRequest({ id: "r-1", ts: 1, from: "", kind: "position" })).toBe(false);
    expect(isShareRequest({ id: "r-1", ts: 1, from: "x".repeat(41), kind: "position" })).toBe(false);
    expect(isShareRequest({ id: "r-1", ts: 1, from: "Marie", kind: "trace" })).toBe(false);
  });

  it("n'accepte que les trois réponses prévues", () => {
    expect(isShareAnswer({ request_id: "r-1", ts: 2, result: "accepted" })).toBe(true);
    expect(isShareAnswer({ request_id: "r-1", ts: 2, result: "no_session" })).toBe(true);
    expect(isShareAnswer({ request_id: "r-1", ts: 2, result: "maybe" })).toBe(false);
  });
});

describe("décodage JSON", () => {
  it("renvoie undefined pour un message vide ou invalide", () => {
    expect(parseJson("")).toBeUndefined();
    expect(parseJson("{pas du json")).toBeUndefined();
    expect(parseJson('{"a":1}')).toEqual({ a: 1 });
  });
});
