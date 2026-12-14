import { describe, expect, it, vi } from "vitest";

import { isResumable, MAX_GAP_S, type SavedOuting } from "@/lib/activeOuting";

// Stockage et GPS natifs : absents des tests, seule la décision de reprise est vérifiée.
vi.mock("@/lib/storage", () => ({ loadJson: vi.fn(), saveJson: vi.fn() }));
vi.mock("@/lib/location", () => ({}));

const saved: SavedOuting = {
  session: { session_id: "s-1", activity: "hike", started_ts: 900, expected_return_ts: null },
  positions: [],
  mode: "gps",
  maxLevel: "green",
  temp: { sum: 0, count: 0 },
  saved_ts: 1000,
};

describe("reprise d'une sortie après une fermeture de l'app", () => {
  it("reprend une sortie interrompue récemment", () => {
    expect(isResumable(saved, 1000 + 60)).toBe(true);
    expect(isResumable(saved, 1000 + MAX_GAP_S)).toBe(true);
  });

  it("oublie une sortie trop ancienne", () => {
    expect(isResumable(saved, 1000 + MAX_GAP_S + 1)).toBe(false);
  });

  it("refuse une absence, des données abîmées ou une horloge qui recule", () => {
    expect(isResumable(null, 2000)).toBe(false);
    expect(isResumable({ ...saved, positions: undefined } as unknown as SavedOuting, 1060)).toBe(false);
    expect(isResumable({} as unknown as SavedOuting, 1060)).toBe(false);
    expect(isResumable(saved, 500)).toBe(false);
  });
});
