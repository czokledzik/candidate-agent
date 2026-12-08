import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    {
      name: "md-as-text", // mirrors wrangler's Text module rule for *.md
      load(id) {
        if (id.endsWith(".md")) return `export default ${JSON.stringify(readFileSync(id, "utf8"))};`;
      },
    },
  ],
  // The Budget Durable Object imports cloudflare:workers, which only exists inside workerd.
  resolve: { alias: { "cloudflare:workers": new URL("./tests/stubs/cloudflare-workers.ts", import.meta.url).pathname } },
  test: { include: ["tests/**/*.test.ts"] },
});
