/**
 * Early Edition Kids as a desktop app. It lives in the menu bar (macOS) or the system tray
 * (Windows, Linux), runs the server on this computer and opens the parent dashboard in a window.
 * See desktop/README.md.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, unwatchFile, watchFile, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  Notification,
  safeStorage,
  shell,
  Tray,
  type MenuItemConstructorOptions,
} from "electron";
import { LogFile } from "./logFile.js";
import { lanAddress } from "./network.js";
import { ServerProcess, type ServerState } from "./serverProcess.js";
import { isPractice, serverEnv, type AppPaths } from "./serverEnv.js";
import { applyForm, parseStored, viewOf, type Sealer, type SettingsForm, type StoredSettings } from "./settings.js";
import QRCode from "qrcode";
import { applyChild, childErrors, type ChildForm } from "./childSetup.js";
import { parseSeen, readerAddressOf } from "./readerStep.js";
import { newerRelease, type Release } from "./updates.js";

const APP_NAME = "Early Edition Kids";
app.setName(APP_NAME);
// For trying a build without touching the real settings and papers (desktop/README.md).
if (process.env.EARLY_EDITION_KIDS_USER_DATA) app.setPath("userData", path.resolve(process.env.EARLY_EDITION_KIDS_USER_DATA));

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// ---- where things are ----

const userData = app.getPath("userData");
const resources = app.isPackaged ? process.resourcesPath : path.join(__dirname, "..", "app-resources");
const paths: AppPaths = {
  serverDir: path.join(resources, "server"),
  webDir: path.join(resources, "web"),
  readerDir: path.join(resources, "reader"),
  configFile: path.join(userData, "config.yaml"),
  dataDir: path.join(userData, "data"),
};
const settingsFile = path.join(userData, "settings.json");
const assets = path.join(__dirname, "..", "assets");
const log = new LogFile(path.join(userData, "logs", "server.log"));

// ---- settings ----

const sealer: Sealer = {
  seal(plain) {
    if (safeStorage.isEncryptionAvailable()) return `safe:${safeStorage.encryptString(plain).toString("base64")}`;
    return `plain:${Buffer.from(plain, "utf8").toString("base64")}`;
  },
  unseal(sealed) {
    try {
      if (sealed.startsWith("safe:")) return safeStorage.decryptString(Buffer.from(sealed.slice(5), "base64"));
      if (sealed.startsWith("plain:")) return Buffer.from(sealed.slice(6), "base64").toString("utf8");
    } catch (err) {
      log.line(`could not read a saved key: ${(err as Error).message}`);
    }
    return "";
  },
};

function loadSettings(): StoredSettings {
  const text = existsSync(settingsFile) ? readFileSync(settingsFile, "utf8") : null;
  const s = parseStored(text);
  if (text === null) saveSettings(s); // keep the generated admin token and session secret
  return s;
}

function saveSettings(s: StoredSettings) {
  mkdirSync(userData, { recursive: true });
  writeFileSync(settingsFile, JSON.stringify(s, null, 2) + "\n", { mode: 0o600 });
}

/** config.yaml starts as the example (an 8-year-old football fan in the UK) for the parent to change. */
function ensureConfig() {
  if (!existsSync(paths.configFile)) {
    mkdirSync(userData, { recursive: true });
    copyFileSync(path.join(paths.serverDir, "config.example.yaml"), paths.configFile);
  }
  mkdirSync(paths.dataDir, { recursive: true });
}

// ---- state ----

let settings: StoredSettings;
let server: ServerProcess;
let tray: Tray | null = null;
let dashboardWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let release: Release | null = null;
let generating = false;
let quitting = false;
/** The welcome window is on its second step, setting up a Kindle or iPad: closing it opens the dashboard. */
let readerStep = false;

const kindleAddress = () => `http://${lanAddress(os.networkInterfaces()) ?? "localhost"}:${settings.kindlePort}`;
const dashboardUrl = () => `http://127.0.0.1:${settings.dashboardPort}/dashboard/`;

function startServer() {
  ensureConfig();
  server.start(serverEnv(settings, paths, sealer, lanAddress(os.networkInterfaces())), settings);
}

async function restartServer() {
  ensureConfig();
  await server.restart(serverEnv(settings, paths, sealer, lanAddress(os.networkInterfaces())), settings);
}

// ---- windows ----

/** Show the Dock icon on macOS while a window is open, like any app; hide it again when none is. */
function syncDock() {
  if (process.platform !== "darwin" || !app.dock) return;
  const open = BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && w.isVisible());
  if (open) void app.dock.show();
  else app.dock.hide();
}

/** The dashboard's page colour (web/src/index.css), so a window opens without a flash of another. */
const windowBackground = () => (nativeTheme.shouldUseDarkColors ? "#111312" : "#f4f2ec");

const isLocal = (url: string) => {
  try {
    const u = new URL(url);
    return (u.hostname === "127.0.0.1" || u.hostname === "localhost") && Number(u.port) === settings.dashboardPort;
  } catch {
    return false;
  }
};

function openDashboard() {
  if (!settings.setupDone) return openSettings();
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.show();
    dashboardWindow.focus();
    return;
  }
  const win = new BrowserWindow({
    width: 1200,
    height: 860,
    minWidth: 380,
    minHeight: 500,
    title: APP_NAME,
    icon: path.join(assets, "icon.png"),
    backgroundColor: windowBackground(),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  dashboardWindow = win;
  // Story sources and other sites open in the parent's own browser, not in the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!isLocal(url)) {
      event.preventDefault();
      if (/^https?:/.test(url)) void shell.openExternal(url);
    }
  });
  // The server may still be starting: a page that tries again every two seconds.
  win.webContents.on("did-fail-load", (_e, _code, _description, url, isMainFrame) => {
    if (isMainFrame && isLocal(url)) void win.loadFile(path.join(assets, "waiting.html"), { query: { url: dashboardUrl() } });
  });
  win.on("closed", () => {
    dashboardWindow = null;
    syncDock();
  });
  void win.loadURL(dashboardUrl());
  syncDock();
}

function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }
  const win = new BrowserWindow({
    width: 620,
    height: 760,
    resizable: true,
    minWidth: 480,
    minHeight: 520,
    title: settings.setupDone ? `${APP_NAME} settings` : `Welcome to ${APP_NAME}`,
    icon: path.join(assets, "icon.png"),
    backgroundColor: windowBackground(),
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  settingsWindow = win;
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.on("closed", () => {
    settingsWindow = null;
    syncDock();
    // Closing the welcome window without saving leaves the app waiting in the menu bar; closing it
    // on the reader step is the same as Skip for now.
    if (readerStep) finishReaderStep();
  });
  void win.loadFile(path.join(__dirname, "..", "renderer", "settings.html"));
  syncDock();
}

ipcMain.handle("settings:get", () => ({
  ...viewOf(settings),
  openAtLogin: canOpenAtLogin() ? app.getLoginItemSettings().openAtLogin : null,
  platform: process.platform,
  configFile: paths.configFile,
}));

type SaveForm = SettingsForm & { openAtLogin?: boolean; child?: ChildForm };

/** The welcome window's first page, checked before it moves on to the child's. Saves nothing. */
ipcMain.handle("settings:check", (_event, form: SaveForm) => {
  const result = applyForm(settings, form, sealer);
  return result.ok ? { ok: true } : result;
});

ipcMain.handle("settings:save", async (_event, form: SaveForm) => {
  const firstTime = !settings.setupDone;
  const result = applyForm(settings, form, sealer);
  if (!result.ok) return result;
  // The first time, the child's page goes into config.yaml before the first paper is made.
  if (firstTime && form.child) {
    const errors = childErrors(form.child);
    if (errors.length) return { ok: false, errors };
    try {
      writeFileSync(paths.configFile, applyChild(readFileSync(paths.configFile, "utf8"), form.child));
      ownConfigWrite = statSync(paths.configFile).mtimeMs;
    } catch (err) {
      log.line(`could not write the child's settings to config.yaml: ${(err as Error).message}`);
      return { ok: false, errors: ["Couldn't save your child's settings. Show logs, in the menu bar menu, says why."] };
    }
  }
  settings = result.settings;
  saveSettings(settings);
  if (canOpenAtLogin() && typeof form.openAtLogin === "boolean") app.setLoginItemSettings({ openAtLogin: form.openAtLogin, args: ["--hidden"] });
  await restartServer();
  updateMenu();
  if (firstTime && form.child?.name.trim()) void sendReaderName(form.child.name);
  // The first time, the welcome window goes on to its last step: setting up a Kindle or iPad.
  if (firstTime) {
    readerStep = true;
    return { ok: true, next: "reader" };
  }
  settingsWindow?.close();
  if (dashboardWindow && !dashboardWindow.isDestroyed()) dashboardWindow.loadURL(dashboardUrl());
  return { ok: true };
});

ipcMain.handle("settings:editConfig", () => editConfig());

/**
 * The child's first name, from the welcome window, into the server's database (PUT /admin/reader-name):
 * the masthead's line and the share cards' starting name. The server has just been restarted, so this
 * tries for up to 30 seconds while it comes up.
 */
async function sendReaderName(name: string) {
  for (let tries = 0; tries < 60; tries++) {
    try {
      const res = await fetch(`http://127.0.0.1:${settings.kindlePort}/admin/reader-name`, {
        method: "PUT",
        headers: { "X-Admin-Token": settings.adminToken, "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) return;
      log.line(`could not save the child's name: the server answered ${res.status}`);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  log.line("could not save the child's name: the server didn't start");
}

ipcMain.handle("reader:info", async () => {
  const kindle = kindleAddress();
  const reader = readerAddressOf(kindle);
  const qr = await QRCode.toString(reader, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
  return { kindleAddress: kindle, readerAddress: reader, qrSvg: qr };
});

/** When a Kindle or iPad last fetched a paper (GET /admin/seen on the Kindle port), or null. */
ipcMain.handle("reader:seen", async () => {
  try {
    const res = await fetch(`http://127.0.0.1:${settings.kindlePort}/admin/seen`, {
      headers: { "X-Admin-Token": settings.adminToken },
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? parseSeen(await res.json()) : null;
  } catch {
    return null;
  }
});

ipcMain.handle("reader:copy", (_event, text: unknown) => {
  if (typeof text === "string") clipboard.writeText(text);
});

ipcMain.handle("reader:finish", () => {
  finishReaderStep();
  settingsWindow?.close();
});

function finishReaderStep() {
  if (!readerStep) return;
  readerStep = false;
  openDashboard();
}

const canOpenAtLogin = () => process.platform === "darwin" || process.platform === "win32";

// ---- actions ----

function editConfig() {
  ensureConfig();
  void shell.openPath(paths.configFile).then((error) => {
    if (error) shell.showItemInFolder(paths.configFile);
  });
}

async function makePaperNow() {
  if (generating || server.status.state !== "running") return;
  generating = true;
  updateMenu();
  let text: string;
  try {
    const r = await fetch(`http://127.0.0.1:${settings.kindlePort}/admin/generate`, {
      method: "POST",
      headers: { "X-Admin-Token": settings.adminToken },
      signal: AbortSignal.timeout(30 * 60_000),
    });
    const body = (await r.json().catch(() => ({}))) as { status?: string; story_count?: number };
    text =
      body.status === "created"
        ? `Today's paper is ready, with ${body.story_count ?? "its"} stories.`
        : body.status === "exists"
          ? "Today's paper was already made. The dashboard can make a new version."
          : "The paper could not be made. The dashboard's run log says why.";
  } catch (err) {
    text = `The paper could not be made: ${(err as Error).message}`;
  } finally {
    generating = false;
    updateMenu();
  }
  if (Notification.isSupported()) new Notification({ title: APP_NAME, body: text }).show();
  else void dialog.showMessageBox({ message: text });
}

function statusLabel(s: ServerState): string {
  switch (s.state) {
    case "starting":
      return "Starting…";
    case "running":
      return isPractice(settings) ? "Running, with practice stories (no AI key)" : "Running";
    case "stopped":
      return settings.setupDone ? "Stopped" : "Waiting for setup";
    case "failed":
      return "Stopped: see below";
  }
}

// ---- tray ----

function trayImage() {
  if (process.platform === "darwin") {
    const image = nativeImage.createFromPath(path.join(assets, "trayTemplate.png"));
    image.setTemplateImage(true);
    return image;
  }
  return nativeImage.createFromPath(path.join(assets, process.platform === "win32" ? "tray-win.png" : "tray.png"));
}

function updateMenu() {
  if (!tray) return;
  const s = server.status;
  const running = s.state === "running";
  const address = kindleAddress();
  const items: MenuItemConstructorOptions[] = [
    { label: APP_NAME, enabled: false },
    { label: statusLabel(s), enabled: false },
  ];
  if (s.state === "failed") items.push({ label: s.message, enabled: false });
  items.push(
    { type: "separator" },
    { label: settings.setupDone ? "Open dashboard" : "Set up…", click: openDashboard, enabled: !settings.setupDone || running },
    {
      label: `Kindle address: ${address}`,
      toolTip: "Type this into the Kindle: Tools → Early Edition settings → Server address. Click to copy it.",
      click: () => clipboard.writeText(address),
      enabled: settings.setupDone,
    },
    { label: generating ? "Making today's paper…" : "Make today's paper now", click: () => void makePaperNow(), enabled: running && !generating },
    { type: "separator" },
    { label: "Settings…", click: openSettings },
    { label: "Edit the paper's settings file…", click: editConfig },
    { label: "Show logs", click: () => shell.showItemInFolder(log.file) },
    { label: "Show data folder", click: () => void shell.openPath(userData) },
  );
  if (s.state === "failed" || s.state === "stopped") items.push({ label: "Start the server again", click: () => void restartServer(), enabled: settings.setupDone });
  if (release) items.push({ type: "separator" }, { label: `Download version ${release.version}…`, click: () => void shell.openExternal(release!.url) });
  items.push({ type: "separator" }, { label: `Quit ${APP_NAME}`, role: "quit" });
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.setToolTip(`${APP_NAME}: ${statusLabel(s)}`);
}

// ---- config.yaml: a saved change restarts the server so it takes effect ----

/** The welcome window's own write to config.yaml, which restarts the server itself: not one to restart for again. */
let ownConfigWrite = 0;

function watchConfig() {
  watchFile(paths.configFile, { interval: 2000 }, (now, before) => {
    if (now.mtimeMs !== before.mtimeMs && now.mtimeMs !== ownConfigWrite && settings.setupDone) {
      log.line("config.yaml changed; restarting the server");
      void restartServer();
    }
  });
}

// ---- lifecycle ----

app.on("second-instance", () => openDashboard());
app.on("activate", () => openDashboard()); // clicking the Dock icon
// A menu-bar app keeps running with no windows open.
app.on("window-all-closed", () => {});

app.on("before-quit", (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  unwatchFile(paths.configFile);
  void server.stop().finally(() => app.exit(0));
});

void app.whenReady().then(() => {
  if (process.platform === "darwin") app.dock?.hide();
  settings = loadSettings();
  server = new ServerProcess(paths.serverDir, log);
  server.on("state", () => updateMenu());
  log.line(`${APP_NAME} ${app.getVersion()} starting; data in ${userData}`);

  tray = new Tray(trayImage());
  // Windows and Linux: a click on the icon opens the dashboard; the menu is on the right button.
  tray.on("click", () => {
    if (process.platform !== "darwin") openDashboard();
  });
  updateMenu();

  ensureConfig();
  watchConfig();
  if (settings.setupDone) {
    startServer();
    // Started by hand, the app opens the dashboard; at login (Windows passes --hidden) it stays in
    // the tray. On macOS it is a menu-bar app and opens nothing until asked.
    if (process.platform !== "darwin" && !process.argv.includes("--hidden")) openDashboard();
  } else {
    openSettings();
  }

  const checkForUpdate = async () => {
    release = await newerRelease(app.getVersion());
    updateMenu();
  };
  void checkForUpdate();
  setInterval(() => void checkForUpdate(), 24 * 60 * 60_000).unref();
});
