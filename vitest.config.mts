import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vitest/config";

const alias = { "@": fileURLToPath(new URL("./", import.meta.url)) };

/** Convex imports .wasm files as compiled modules; Vite needs telling how. */
const wasmModules: Plugin = {
  name: "wasm-modules",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(".wasm")) return null;
    const bytes = readFileSync(id).toString("base64");
    return `export default new WebAssembly.Module(Uint8Array.from(atob("${bytes}"), (c) => c.charCodeAt(0)));`;
  },
};

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: "unit", environment: "node", include: ["tests/*.test.ts"] },
      },
      {
        // The real Convex functions, in the runtime Convex uses.
        plugins: [wasmModules],
        resolve: { alias },
        test: {
          name: "backend",
          environment: "edge-runtime",
          env: { CONVEX_CLOUD_URL: "https://backend.orbit.test" },
          silent: "passed-only",
          include: ["tests/backend/*.test.ts"],
          server: { deps: { inline: ["convex-test", "@convex-dev/auth", "password-hash-wasm"] } },
        },
      },
    ],
  },
});
