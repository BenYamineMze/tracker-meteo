// Tests des calculs de distance (historique, temps de retour partagé aux proches).
import { describe, expect, it } from "vitest";

import { averageSpeedKmh, distanceKm, homeEstimate, reliablePositions, trackDistanceKm } from "@/lib/geo";
import type { Position } from "@/types/mqtt";

const point = (ts: number, lat: number, lon: number, acc_m = 5): Position => ({
  session_id: "s-1",
  ts,
  lat,
  lon,
  alt_m: null,
  acc_m,
});

describe("distances", () => {
  it("Paris → Lyon fait environ 392 km à vol d'oiseau", () => {
    expect(distanceKm({ lat: 48.8566, lon: 2.3522 }, { lat: 45.764, lon: 4.8357 })).toBeCloseTo(392, -1);
  });

  it("un degré de latitude fait environ 111 km", () => {
    expect(distanceKm({ lat: 45, lon: 6 }, { lat: 46, lon: 6 })).toBeCloseTo(111.2, 0);
  });

  it("additionne les segments d'une trace, et vaut 0 pour un seul point", () => {
    const trace = [point(0, 45, 6), point(60, 45.001, 6), point(120, 45.002, 6)];
    expect(trackDistanceKm(trace)).toBeCloseTo(2 * distanceKm(trace[0], trace[1]), 9);
    expect(trackDistanceKm([trace[0]])).toBe(0);
  });
});

describe("vitesse moyenne", () => {
  it("vaut null tant que la sortie est trop courte pour conclure", () => {
    expect(averageSpeedKmh([point(0, 45, 6)])).toBeNull();
    expect(averageSpeedKmh([point(0, 45, 6), point(60, 45.0001, 6)])).toBeNull();
  });

  it("calcule environ 5 km/h pour 1 km en 12 min", () => {
    const end = { lat: 45 + 1 / 111.2, lon: 6 }; // environ 1 km plus au nord
    expect(averageSpeedKmh([point(0, 45, 6), point(12 * 60, end.lat, end.lon)])).toBeCloseTo(5, 0);
  });
});

describe("filtrage et retour à la maison", () => {
  it("écarte les points plus imprécis que 30 m", () => {
    expect(reliablePositions([point(0, 45, 6, 8), point(10, 45, 6, 120)])).toHaveLength(1);
  });

  it("estime le retour avec la vitesse mesurée, sauf à la pêche", () => {
    const here = { lat: 45, lon: 6 };
    const home = { lat: 45 + 1 / 111.2, lon: 6 }; // 1 km
    // 1 km × 1,3 (détours) à 6 km/h = 13 min
    expect(homeEstimate(here, home, "hike", 6)).toEqual({ distance_km: 1, eta_min: 13 });
    // À la pêche, on ignore la vitesse (immobile) et on prend la marche (4,5 km/h) : 17 min
    expect(homeEstimate(here, home, "fishing", 0.2).eta_min).toBe(17);
  });
});
