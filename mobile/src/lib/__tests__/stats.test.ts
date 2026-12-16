import { describe, expect, it } from "vitest";

import { averageTemp, kmPerDay, totalDurationS } from "@/lib/stats";
import type { SessionSummary } from "@/types/history";

/** Heure locale → secondes Unix. */
const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).getTime() / 1000;

function session(start: number, km: number, minutes: number, temp: number | null): SessionSummary {
  return {
    session_id: `s-${start}`,
    activity: "run",
    place: "Test",
    start_ts: start,
    end_ts: start + minutes * 60,
    distance_km: km,
    avg_temp_c: temp,
    max_level: "green",
    end_reason: "user",
  };
}

describe("kmPerDay", () => {
  const now = at(2026, 12, 16, 15);

  it("7 barres, de la plus ancienne à aujourd'hui", () => {
    const bars = kmPerDay([], now);
    expect(bars).toHaveLength(7);
    expect(bars[6].dayTs).toBe(at(2026, 12, 16, 0));
    expect(bars[0].dayTs).toBe(at(2026, 12, 10, 0));
  });

  it("additionne les sorties d'un même jour et ignore les plus anciennes", () => {
    const bars = kmPerDay(
      [session(at(2026, 12, 14, 9), 5, 30, 20), session(at(2026, 12, 14, 18), 3, 20, 18), session(at(2026, 12, 1, 9), 10, 60, 10)],
      now,
    );
    expect(bars[4].km).toBe(8);
    expect(bars.reduce((sum, b) => sum + b.km, 0)).toBe(8);
  });
});

describe("totaux", () => {
  const list = [session(0, 1, 30, 20), session(10_000, 1, 56, null), session(20_000, 1, 10, 26)];

  it("temps total en secondes", () => {
    expect(totalDurationS(list)).toBe(96 * 60);
  });

  it("température moyenne sans les sorties sans mesure", () => {
    expect(averageTemp(list)).toBe(23);
    expect(averageTemp([])).toBeNull();
  });
});
