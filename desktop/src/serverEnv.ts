/**
 * The environment the server process is started with: the same variables the Docker image takes
 * (README "Run it with Docker", docs/CONTRACT.md "Runtime"), filled in from the app's settings.
 */

import type { Sealer, StoredSettings } from "./settings.js";

export interface AppPaths {
  /** The bundled server: dist/server.mjs, prompts/, templates/, package.json, node_modules/sharp. */
  serverDir: string;
  webDir: string;
  readerDir: string;
  /** The app's data folder: config.yaml, data/, logs/. */
  configFile: string;
  dataDir: string;
}

export function serverEnv(
  s: StoredSettings,
  paths: AppPaths,
  sealer: Sealer,
  lanAddress: string | null,
): Record<string, string> {
  const env: Record<string, string> = {
    EARLY_EDITION_KIDS_DESKTOP: "1",
    EARLY_EDITION_KIDS_SERVER_DIR: paths.serverDir,
    EARLY_EDITION_KIDS_WEB_DIR: paths.webDir,
    EARLY_EDITION_KIDS_READER_DIR: paths.readerDir,
    EARLY_EDITION_KIDS_CONFIG: paths.configFile,
    EARLY_EDITION_KIDS_DATA_DIR: paths.dataDir,
    // The Kindle and the iPad are on the home network; the dashboard stays on this computer unless
    // the parent turns on phone access, which needs a password.
    HOST: "0.0.0.0",
    DASHBOARD_HOST: s.phoneAccess ? "0.0.0.0" : "127.0.0.1",
    PORT: String(s.kindlePort),
    DASHBOARD_PORT: String(s.dashboardPort),
    GENERATE_AT: s.generateAt,
    ADMIN_TOKEN: s.adminToken,
    SESSION_SECRET: s.sessionSecret,
    NODE_ENV: "production",
  };
  const anthropic = s.anthropicKey ? sealer.unseal(s.anthropicKey) : "";
  const openrouter = s.openrouterKey ? sealer.unseal(s.openrouterKey) : "";
  if (anthropic) env.LLM_API_KEY = anthropic;
  if (openrouter) env.OPENROUTER_API_KEY = openrouter;
  // No key at all: practice stories under the real headlines.
  if (!anthropic && !openrouter) env.LLM_BASE_URL = "stub";
  if (s.phoneAccess && s.dashboardPassword) env.DASHBOARD_PASSWORD = sealer.unseal(s.dashboardPassword);
  if (lanAddress) env.KINDLE_BASE_URL = `http://${lanAddress}:${s.kindlePort}`;
  return env;
}

/** True when the paper will be practice text, so the menu can say so. */
export function isPractice(s: StoredSettings): boolean {
  return !s.anthropicKey && !s.openrouterKey;
}
