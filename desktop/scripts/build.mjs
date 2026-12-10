// Compiles the app's TypeScript into build/: the main process, the preload script and the
// settings window's script.
//
//   npm run build

import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const common = { absWorkingDir: desktop, bundle: true, logLevel: "info", sourcemap: "linked" };

await Promise.all([
  build({
    ...common,
    entryPoints: ["src/main.ts"],
    outfile: "build/main.cjs",
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["electron"],
  }),
  build({
    ...common,
    entryPoints: ["src/preload.ts"],
    outfile: "build/preload.cjs",
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["electron"],
  }),
  build({
    ...common,
    entryPoints: ["renderer/settings.ts"],
    outfile: "build/settings.js",
    platform: "browser",
    format: "iife",
    target: "chrome130",
  }),
]);
