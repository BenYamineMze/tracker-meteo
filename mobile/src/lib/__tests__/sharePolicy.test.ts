import { describe, expect, it } from "vitest";

import { canSharePosition } from "@/lib/sharePolicy";

describe("canSharePosition", () => {
  it("« jamais » : pas de position, même pendant une alerte ou un SOS (D44)", () => {
    expect(canSharePosition({ policy: "never", granted: false, alert: false })).toBe(false);
    expect(canSharePosition({ policy: "never", granted: false, alert: true })).toBe(false);
  });

  it("« en cas d'alerte » : seulement après une alerte ou un SOS", () => {
    expect(canSharePosition({ policy: "alert", granted: false, alert: false })).toBe(false);
    expect(canSharePosition({ policy: "alert", granted: false, alert: true })).toBe(true);
  });

  it("« toute la sortie » : toujours", () => {
    expect(canSharePosition({ policy: "always", granted: false, alert: false })).toBe(true);
  });

  it("demande d'un proche acceptée à la main : elle l'emporte, même sur « jamais » (D31)", () => {
    expect(canSharePosition({ policy: "never", granted: true, alert: false })).toBe(true);
  });
});
