import { describe, expect, it } from "vitest";

import { nextTempLimit, thresholdSegments } from "@/lib/safety";

const run = { orange_below: -5, red_below: -15, orange_above: 25, red_above: 30 };

describe("nextTempLimit", () => {
  it("vert par temps doux : la borne orange la plus proche (ici le chaud)", () => {
    expect(nextTempLimit(20, run)).toEqual({ value: 25, level: "orange" });
  });

  it("vert par temps froid : la borne orange du froid", () => {
    expect(nextTempLimit(-2, run)).toEqual({ value: -5, level: "orange" });
  });

  it("déjà orange (chaleur) : la prochaine borne est le rouge", () => {
    expect(nextTempLimit(26.5, run)).toEqual({ value: 30, level: "red" });
  });

  it("déjà rouge : plus de borne côté chaud, on renvoie la borne du froid", () => {
    expect(nextTempLimit(31, run)).toEqual({ value: -5, level: "orange" });
  });

  it("aucune borne : null", () => {
    expect(nextTempLimit(20, {})).toBeNull();
  });
});

describe("thresholdSegments", () => {
  it("course : rouge, orange, vert, orange, rouge", () => {
    const { min, max, segments } = thresholdSegments(run);
    expect(segments.map((s) => s.level)).toEqual(["red", "orange", "green", "orange", "red"]);
    expect(min).toBeLessThan(-15);
    expect(max).toBeGreaterThan(30);
    expect(segments[2]).toEqual({ from: -5, to: 25, level: "green" });
  });

  it("humidité sans borne basse : vert, orange, rouge", () => {
    const { segments } = thresholdSegments({ orange_above: 80, red_above: 90 });
    expect(segments.map((s) => s.level)).toEqual(["green", "orange", "red"]);
  });
});
