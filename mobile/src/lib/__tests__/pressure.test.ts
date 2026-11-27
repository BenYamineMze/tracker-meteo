// Tests de la détection d'orage : c'est la logique la plus sensible de l'app
// (une erreur = une alerte manquée, ou une fausse alerte).
import { describe, expect, it } from "vitest";

import {
  analyzePressure,
  correctedSeries,
  hasEnoughHistory,
  seaLevelPressure,
  stormLevel,
  trendHpaPerHour,
  type PressurePoint,
} from "@/lib/pressure";
import type { Position, Telemetry } from "@/types/mqtt";

/** Série de pression qui varie de `hpaPerHour` par heure, une mesure toutes les 5 s. */
function series(hpaPerHour: number, durationS: number, start = 1015): PressurePoint[] {
  const points: PressurePoint[] = [];
  for (let t = 0; t <= durationS; t += 5) points.push({ ts: 1000 + t, hpa: start + (hpaPerHour * t) / 3600 });
  return points;
}

const telemetry = (points: PressurePoint[]): Telemetry[] =>
  points.map((p) => ({ ts: p.ts, temp_c: 15, hum_pct: 60, press_hpa: p.hpa }));

describe("tendance de pression", () => {
  it("retrouve la pente d'une baisse régulière", () => {
    expect(trendHpaPerHour(series(-3, 120))).toBeCloseTo(-3, 5);
  });

  it("vaut 0 pour une pression stable ou une série trop courte", () => {
    expect(trendHpaPerHour(series(0, 120))).toBeCloseTo(0, 5);
    expect(trendHpaPerHour([{ ts: 0, hpa: 1015 }])).toBe(0);
  });

  it("exige au moins 60 s de mesures avant de conclure", () => {
    expect(hasEnoughHistory(series(-3, 55))).toBe(false);
    expect(hasEnoughHistory(series(-3, 60))).toBe(true);
  });
});

describe("niveau d'orage", () => {
  it("applique les seuils : orange à -1 hPa/h, rouge à -2 hPa/h", () => {
    expect(stormLevel(0)).toBe("green");
    expect(stormLevel(-0.9)).toBe("green");
    expect(stormLevel(-1)).toBe("orange");
    expect(stormLevel(-1.9)).toBe("orange");
    expect(stormLevel(-2)).toBe("red");
    expect(stormLevel(-36)).toBe("red");
  });

  it("une hausse de pression n'est jamais une alerte", () => {
    expect(stormLevel(5)).toBe("green");
  });
});

describe("analyse complète", () => {
  it("détecte l'orage du scénario de démo (-36 hPa/h)", () => {
    const result = analyzePressure(telemetry(series(-36, 120)), []);
    expect(result.enough).toBe(true);
    expect(result.level).toBe("red");
  });

  it("ne conclut rien avant 60 s de mesures", () => {
    const result = analyzePressure(telemetry(series(-36, 30)), []);
    expect(result.enough).toBe(false);
    expect(result.level).toBe("green");
  });

  it("une montée en altitude ne déclenche pas de fausse alerte", () => {
    // Le randonneur monte de 100 m en 2 min : la pression brute baisse d'environ 12 hPa,
    // mais ramenée au niveau de la mer, elle reste stable.
    const positions: Position[] = [];
    const raw: Telemetry[] = [];
    for (let t = 0; t <= 120; t += 5) {
      const alt = 200 + (100 * t) / 120;
      positions.push({ session_id: "s-1", ts: 1000 + t, lat: 45, lon: 6, alt_m: alt, acc_m: 5 });
      // Pression mesurée à cette altitude, pour une pression au niveau de la mer de 1015 hPa.
      raw.push({ ts: 1000 + t, temp_c: 15, hum_pct: 60, press_hpa: 1015 * Math.pow(1 - alt / 44330, 5.255) });
    }
    expect(analyzePressure(raw, []).level).toBe("red"); // sans correction : fausse alerte
    expect(analyzePressure(raw, positions).level).toBe("green"); // avec correction : rien
  });
});

/**
 * Sortie simulée : altitude qui monte de `climbMPerHour`, pression au niveau de la mer qui
 * varie de `stormHpaPerHour`, bruit GPS de ± `noiseM` mètres. Point GPS toutes les 10 s,
 * mesure du boîtier toutes les 5 s, comme en vrai.
 */
function outing(climbMPerHour: number, stormHpaPerHour: number, noiseM = 0, durationS = 120) {
  const positions: Position[] = [];
  const raw: Telemetry[] = [];
  for (let t = 0; t <= durationS; t += 5) {
    const alt = 200 + (climbMPerHour * t) / 3600;
    const seaLevel = 1015 + (stormHpaPerHour * t) / 3600;
    if (t % 10 === 0) {
      // Bruit déterministe (pas de hasard : un test doit donner toujours le même résultat).
      const noise = noiseM * Math.sin(t * 1.7);
      positions.push({ session_id: "s-1", ts: 1000 + t, lat: 45, lon: 6, alt_m: alt + noise, acc_m: 5 });
    }
    raw.push({ ts: 1000 + t, temp_c: 15, hum_pct: 60, press_hpa: seaLevel * Math.pow(1 - alt / 44330, 5.255) });
  }
  return { raw, positions };
}

describe("montée réaliste (régression du bug corrigé en D32)", () => {
  it.each([300, 600, 1000])("une montée de %i m/h ne donne pas d'alerte", (climb) => {
    const { raw, positions } = outing(climb, 0);
    expect(analyzePressure(raw, positions).level).toBe("green");
  });

  it("un GPS bruité (± 10 m) sur le plat ne donne pas d'alerte", () => {
    const { raw, positions } = outing(0, 0, 10, 600);
    expect(analyzePressure(raw, positions).level).toBe("green");
  });

  it("un vrai orage pendant une montée est toujours détecté", () => {
    const { raw, positions } = outing(600, -36);
    expect(analyzePressure(raw, positions).level).toBe("red");
  });
});

describe("correction d'altitude", () => {
  it("ne change rien au niveau de la mer ou sans GPS", () => {
    expect(seaLevelPressure(1015, 0)).toBeCloseTo(1015, 5);
    const raw = telemetry(series(0, 10));
    expect(correctedSeries(raw, [])[0].hpa).toBe(raw[0].press_hpa);
  });

  it("augmente la pression mesurée en altitude", () => {
    // À 1 000 m, la pression est environ 12 % plus basse qu'au niveau de la mer.
    expect(seaLevelPressure(900, 1000)).toBeGreaterThan(1000);
  });
});
