import { fileURLToPath } from "node:url";
import { vitePlugin as remix } from "@remix-run/dev";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

// This config is only used by Playwright. The deployed app has no fixture route.
export default defineConfig({
  resolve: { alias: { "@vercel/blob": fileURLToPath(new URL("./blob.ts", import.meta.url)) } },
  plugins: [remix({
    buildDirectory: ".e2e-build",
    routes: defineRoutes => defineRoutes(route => {
      route("/__fixture", "../e2e/reset.ts", { id: "test-fixture" });
    }),
  }), tsconfigPaths()],
});
