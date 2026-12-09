// Bundles the server into one ESM file, dist/server.mjs, for the desktop app (desktop/README.md).
// The repo and the container still run src/ with tsx; this is only so the app needs no tsx or
// node_modules at run time. sharp stays outside the bundle: it loads a native library per platform.
//
//   npm run bundle
//
// At run time, set EARLY_EDITION_KIDS_SERVER_DIR to the folder that holds prompts/, templates/ and
// package.json (src/paths.ts).

import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const serverDir = fileURLToPath(new URL("..", import.meta.url));

await build({
  absWorkingDir: serverDir,
  entryPoints: ["src/server.ts"],
  outfile: "dist/server.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: ["sharp"],
  // CommonJS packages (express, nunjucks) call require() for Node's own modules; give them one.
  banner: { js: 'import { createRequire as __eekCreateRequire } from "node:module"; const require = __eekCreateRequire(import.meta.url);' },
  legalComments: "linked",
  logLevel: "info",
});
