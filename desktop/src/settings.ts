/**
 * The app's own settings, kept in settings.json in the app's data folder. These are the things the
 * Docker setup passes as env vars. The paper itself (age, topics, feeds) is in config.yaml beside it.
 *
 * Keys and the dashboard password are kept sealed: encrypted with the operating system's keychain
 * (Electron's safeStorage) wherever that is available. This module never imports Electron, so the
 * sealing is passed in and the tests use a stand-in.
 */

import { randomBytes } from "node:crypto";

export interface Sealer {
  seal(plain: string): string;
  unseal(sealed: string): string;
}

export interface StoredSettings {
  /** "HH:MM", London time: when the paper is made each morning. */
  generateAt: string;
  /** Open the dashboard to the home network too, behind a password. Off: this computer only. */
  phoneAccess: boolean;
  kindlePort: number;
  dashboardPort: number;
  /** Sealed; "" when not set. */
  anthropicKey: string;
  openrouterKey: string;
  dashboardPassword: string;
  /** Made on first run and kept: the app uses it to ask for today's paper. */
  adminToken: string;
  sessionSecret: string;
  /** The first-run window has been saved at least once. */
  setupDone: boolean;
}

/** What the settings window sends. A blank key or password keeps the one already saved. */
export interface SettingsForm {
  anthropicKey: string;
  openrouterKey: string;
  /** Forget a saved key: the field's "Remove" button. */
  clearAnthropicKey?: boolean;
  clearOpenrouterKey?: boolean;
  generateAt: string;
  phoneAccess: boolean;
  dashboardPassword: string;
  kindlePort: number;
  dashboardPort: number;
}

/** What the settings window is shown: never the keys themselves, only whether they are saved. */
export interface SettingsView {
  hasAnthropicKey: boolean;
  hasOpenrouterKey: boolean;
  hasDashboardPassword: boolean;
  generateAt: string;
  phoneAccess: boolean;
  kindlePort: number;
  dashboardPort: number;
  setupDone: boolean;
}

export const MIN_PASSWORD = 8;

export function defaultSettings(): StoredSettings {
  return {
    generateAt: "05:30",
    phoneAccess: false,
    kindlePort: 8080,
    dashboardPort: 8081,
    anthropicKey: "",
    openrouterKey: "",
    dashboardPassword: "",
    adminToken: randomBytes(24).toString("hex"),
    sessionSecret: randomBytes(24).toString("hex"),
    setupDone: false,
  };
}

/** settings.json as read from disk, tolerant of missing or odd values: anything not usable takes its default. */
export function parseStored(text: string | null): StoredSettings {
  const base = defaultSettings();
  if (!text) return base;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return base;
  }
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  const str = (k: keyof StoredSettings) => (typeof r[k] === "string" ? (r[k] as string) : (base[k] as string));
  const port = (k: "kindlePort" | "dashboardPort") => (isPort(r[k]) ? (r[k] as number) : base[k]);
  return {
    generateAt: isTime(r.generateAt) ? (r.generateAt as string) : base.generateAt,
    phoneAccess: r.phoneAccess === true,
    kindlePort: port("kindlePort"),
    dashboardPort: port("dashboardPort"),
    anthropicKey: str("anthropicKey"),
    openrouterKey: str("openrouterKey"),
    dashboardPassword: str("dashboardPassword"),
    adminToken: str("adminToken") || base.adminToken,
    sessionSecret: str("sessionSecret") || base.sessionSecret,
    setupDone: r.setupDone === true,
  };
}

export function viewOf(s: StoredSettings): SettingsView {
  return {
    hasAnthropicKey: s.anthropicKey !== "",
    hasOpenrouterKey: s.openrouterKey !== "",
    hasDashboardPassword: s.dashboardPassword !== "",
    generateAt: s.generateAt,
    phoneAccess: s.phoneAccess,
    kindlePort: s.kindlePort,
    dashboardPort: s.dashboardPort,
    setupDone: s.setupDone,
  };
}

function isTime(v: unknown): boolean {
  return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

function isPort(v: unknown): boolean {
  return typeof v === "number" && Number.isInteger(v) && v >= 1024 && v <= 65535;
}

/**
 * Checks the form and folds it into the saved settings. Returns plain sentences for the window
 * when something is wrong, and saves nothing then.
 */
export function applyForm(
  current: StoredSettings,
  form: SettingsForm,
  sealer: Sealer,
): { ok: true; settings: StoredSettings } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const anthropicKey = form.anthropicKey.trim();
  const openrouterKey = form.openrouterKey.trim();
  const password = form.dashboardPassword;

  if (!isTime(form.generateAt)) errors.push("Choose a time to make the paper, such as 05:30.");
  if (!isPort(form.kindlePort)) errors.push("The Kindle port must be a number from 1024 to 65535.");
  if (!isPort(form.dashboardPort)) errors.push("The dashboard port must be a number from 1024 to 65535.");
  if (isPort(form.kindlePort) && form.kindlePort === form.dashboardPort) errors.push("The Kindle and the dashboard need different ports.");
  if (anthropicKey && /\s/.test(anthropicKey)) errors.push("The Anthropic key has a space in it. Paste it again.");
  if (openrouterKey && /\s/.test(openrouterKey)) errors.push("The OpenRouter key has a space in it. Paste it again.");
  if (form.phoneAccess) {
    if (password && password.length < MIN_PASSWORD) errors.push(`Make the dashboard password at least ${MIN_PASSWORD} characters.`);
    if (!password && !current.dashboardPassword) errors.push("Choose a dashboard password, so only you can open it from your phone.");
  }
  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    settings: {
      ...current,
      generateAt: form.generateAt,
      phoneAccess: form.phoneAccess,
      kindlePort: form.kindlePort,
      dashboardPort: form.dashboardPort,
      anthropicKey: anthropicKey ? sealer.seal(anthropicKey) : form.clearAnthropicKey ? "" : current.anthropicKey,
      openrouterKey: openrouterKey ? sealer.seal(openrouterKey) : form.clearOpenrouterKey ? "" : current.openrouterKey,
      dashboardPassword: password ? sealer.seal(password) : current.dashboardPassword,
      setupDone: true,
    },
  };
}
