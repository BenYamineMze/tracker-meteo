import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// Tests unitaires de la logique de l'app (D32) : fonctions pures, sans téléphone ni réseau.
export default defineConfig({
  resolve: {
    // Même raccourci « @/… » que dans tsconfig.json.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
