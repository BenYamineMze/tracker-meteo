import { describe, expect, it } from "vitest";

import { serverUrls } from "@/lib/server";

describe("adresses du serveur (D35)", () => {
  it("VPS : un nom de domaine, tout sur le port 443", () => {
    expect(serverUrls("vps.exemple.net")).toEqual({
      broker: "wss://vps.exemple.net/mqtt",
      history: "https://vps.exemple.net",
      follow: "https://vps.exemple.net",
    });
  });

  it("Mac : une adresse IP ou localhost, un port par service", () => {
    expect(serverUrls("172.20.10.2")).toEqual({
      broker: "wss://172.20.10.2:9443",
      history: "https://172.20.10.2:8445",
      follow: "https://172.20.10.2:8447",
    });
    expect(serverUrls("localhost").broker).toBe("wss://localhost:9443");
  });

  it("tout est chiffré, quel que soit le serveur", () => {
    for (const host of ["vps.exemple.net", "192.168.1.20"]) {
      const urls = serverUrls(host);
      expect(urls.broker.startsWith("wss://")).toBe(true);
      expect(urls.history.startsWith("https://") && urls.follow.startsWith("https://")).toBe(true);
    }
  });
});
