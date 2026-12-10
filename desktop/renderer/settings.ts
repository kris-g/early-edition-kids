/** The settings window (the welcome window on first run). It talks to the app only through window.eek (src/preload.ts). */

import { INTERESTS, MAX_AGE, MIN_AGE, NATIONS, TEAMS, type ChildForm, type Nation } from "../src/childOptions.js";
import { connectedText } from "../src/readerStep.js";
import type { SettingsForm, SettingsView } from "../src/settings.js";

interface View extends SettingsView {
  openAtLogin: boolean | null;
  platform: string;
  configFile: string;
}

declare global {
  interface Window {
    eek: {
      get(): Promise<View>;
      check(form: SettingsForm & { openAtLogin?: boolean }): Promise<{ ok: true } | { ok: false; errors: string[] }>;
      save(form: SettingsForm & { openAtLogin?: boolean; child?: ChildForm }): Promise<{ ok: true; next?: "reader" } | { ok: false; errors: string[] }>;
      editConfig(): Promise<void>;
      readerInfo(): Promise<{ kindleAddress: string; readerAddress: string; qrSvg: string }>;
      readerSeen(): Promise<string | null>;
      copy(text: string): Promise<void>;
      finish(): Promise<void>;
    };
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const form = $<HTMLFormElement>("form");
const anthropicKey = $<HTMLInputElement>("anthropicKey");
const openrouterKey = $<HTMLInputElement>("openrouterKey");
const clearAnthropic = $<HTMLButtonElement>("clearAnthropic");
const clearOpenrouter = $<HTMLButtonElement>("clearOpenrouter");
const practiceNote = $("practiceNote");
const panels = { anthropic: $("anthropicPanel"), openrouter: $("openrouterPanel") };
const alsoSaved = $("alsoSaved");
const alsoText = $("alsoText");
const providerInputs = [...document.querySelectorAll<HTMLInputElement>('input[name="provider"]')];
const generateAt = $<HTMLInputElement>("generateAt");
const phoneAccess = $<HTMLInputElement>("phoneAccess");
const passwordRow = $("passwordRow");
const dashboardPassword = $<HTMLInputElement>("dashboardPassword");
const passwordHelp = $("passwordHelp");
const loginRow = $("loginRow");
const openAtLogin = $<HTMLInputElement>("openAtLogin");
const kindlePort = $<HTMLInputElement>("kindlePort");
const dashboardPort = $<HTMLInputElement>("dashboardPort");
const errors = $("errors");
const save = $<HTMLButtonElement>("save");

let removeAnthropic = false;
let removeOpenrouter = false;
let view: View;
type Provider = keyof typeof panels;
let provider: Provider = "anthropic";
const NAMES: Record<Provider, string> = { anthropic: "Anthropic", openrouter: "OpenRouter" };

const keySaved = (p: Provider) =>
  p === "anthropic" ? view.hasAnthropicKey && !removeAnthropic : view.hasOpenrouterKey && !removeOpenrouter;

/** Show only the chosen provider's key field. A key already saved for the other one stays, and a line says so. */
function choose(p: Provider) {
  provider = p;
  for (const input of providerInputs) input.checked = input.value === p;
  panels.anthropic.hidden = p !== "anthropic";
  panels.openrouter.hidden = p !== "openrouter";
  const other: Provider = p === "anthropic" ? "openrouter" : "anthropic";
  alsoSaved.hidden = !keySaved(other);
  alsoText.textContent = `Your ${NAMES[other]} key is saved too, so its models stay on the dashboard.`;
}

function showSaved(input: HTMLInputElement, button: HTMLButtonElement, saved: boolean) {
  input.placeholder = saved ? "Saved. Leave empty to keep it." : input.id === "anthropicKey" ? "sk-ant-…" : "sk-or-…";
  button.hidden = !saved;
}

function updatePractice() {
  const willHaveKey =
    anthropicKey.value.trim() !== "" ||
    openrouterKey.value.trim() !== "" ||
    (view.hasAnthropicKey && !removeAnthropic) ||
    (view.hasOpenrouterKey && !removeOpenrouter);
  practiceNote.hidden = willHaveKey;
}

function showErrors(list: string[]) {
  errors.replaceChildren(...list.map((text) => Object.assign(document.createElement("p"), { textContent: text })));
  errors.hidden = list.length === 0;
}

async function load() {
  view = await window.eek.get();
  if (view.setupDone) {
    $("heading").textContent = "Early Edition Kids settings";
    $("lede").textContent = "Changes take effect straight away: the paper's server restarts when you save.";
    save.textContent = "Save";
    document.title = "Early Edition Kids settings";
  } else {
    save.textContent = "Next";
  }
  showSaved(anthropicKey, clearAnthropic, view.hasAnthropicKey);
  showSaved(openrouterKey, clearOpenrouter, view.hasOpenrouterKey);
  choose(view.hasOpenrouterKey && !view.hasAnthropicKey ? "openrouter" : "anthropic");
  generateAt.value = view.generateAt;
  phoneAccess.checked = view.phoneAccess;
  passwordRow.hidden = !view.phoneAccess;
  if (view.hasDashboardPassword) {
    dashboardPassword.placeholder = "Saved. Leave empty to keep it.";
    passwordHelp.textContent = "Type a new one to change it: at least 8 characters.";
  }
  kindlePort.value = String(view.kindlePort);
  dashboardPort.value = String(view.dashboardPort);
  if (view.openAtLogin !== null) {
    loginRow.hidden = false;
    // On first run, starting at login is the sensible default for a paper made every morning.
    openAtLogin.checked = view.setupDone ? view.openAtLogin : true;
  }
  $("configFile").textContent = view.configFile;
  updatePractice();
}

for (const input of providerInputs) input.addEventListener("change", () => choose(input.value as Provider));
$("alsoRemove").addEventListener("click", () => (provider === "anthropic" ? clearOpenrouter : clearAnthropic).click());
anthropicKey.addEventListener("input", updatePractice);
openrouterKey.addEventListener("input", updatePractice);
clearAnthropic.addEventListener("click", () => {
  removeAnthropic = true;
  anthropicKey.value = "";
  showSaved(anthropicKey, clearAnthropic, false);
  choose(provider);
  updatePractice();
});
clearOpenrouter.addEventListener("click", () => {
  removeOpenrouter = true;
  openrouterKey.value = "";
  showSaved(openrouterKey, clearOpenrouter, false);
  choose(provider);
  updatePractice();
});
phoneAccess.addEventListener("change", () => {
  passwordRow.hidden = !phoneAccess.checked;
  if (phoneAccess.checked) dashboardPassword.focus();
});
$("editConfig").addEventListener("click", () => void window.eek.editConfig());

const formValues = () => ({
      anthropicKey: anthropicKey.value,
      openrouterKey: openrouterKey.value,
      clearAnthropicKey: removeAnthropic,
      clearOpenrouterKey: removeOpenrouter,
      generateAt: generateAt.value,
      phoneAccess: phoneAccess.checked,
      dashboardPassword: dashboardPassword.value,
      kindlePort: Number(kindlePort.value),
      dashboardPort: Number(dashboardPort.value),
      openAtLogin: view.openAtLogin === null ? undefined : openAtLogin.checked,
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  save.disabled = true;
  showErrors([]);
  try {
    // The first time, this page is checked and the child's page comes next; the save is at the end of that.
    if (!view.setupDone) {
      const checked = await window.eek.check(formValues());
      if (checked.ok) showChildStep();
      else showErrors(checked.errors);
      return;
    }
    const result = await window.eek.save(formValues());
    if (!result.ok) showErrors(result.errors);
    else if (result.next === "reader") void showReaderStep();
  } catch (err) {
    showErrors([(err as Error).message]);
  } finally {
    save.disabled = false;
  }
});

// ---- first run: the splash ----

const splash = $("splash");
const getStarted = $<HTMLButtonElement>("getStarted");
const welcome = $("welcome");

/** "Good morning", a letter at a time, once the sunrise mark has drawn itself. */
function spellGreeting() {
  const greeting = $("greeting");
  const text = greeting.textContent ?? "";
  greeting.replaceChildren(
    ...[...text].map((ch, i) => {
      const span = document.createElement("span");
      span.className = "letter";
      span.setAttribute("aria-hidden", "true");
      span.textContent = ch;
      span.style.animationDelay = `${1.85 + i * 0.055}s`;
      return span;
    }),
  );
}

function showSplash() {
  spellGreeting();
  splash.hidden = false;
  welcome.hidden = true;
  $("stepOne").hidden = false;
  getStarted.focus({ preventScroll: true });
}

/** A click or a key before the end skips to it; Get started (or Enter once it shows) lifts the splash away. */
function skipSplash() {
  splash.classList.add("done");
}

function leaveSplash() {
  if (splash.classList.contains("leaving")) return;
  splash.classList.add("done", "leaving");
  welcome.hidden = false;
  welcome.classList.add("arriving");
  const done = () => {
    splash.hidden = true;
    providerFocus();
  };
  splash.addEventListener("animationend", (e) => e.target === splash && done());
  setTimeout(done, 700);
}

const providerFocus = () => document.querySelector<HTMLInputElement>('input[name="provider"]:checked')?.focus({ preventScroll: true });

splash.addEventListener("click", (e) => {
  if (e.target === getStarted) leaveSplash();
  else skipSplash();
});
document.addEventListener("keydown", (e) => {
  if (splash.hidden) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    if (splash.classList.contains("done") || getComputedStyle(getStarted).opacity === "1") leaveSplash();
    else skipSplash();
  } else skipSplash();
});

// ---- first run: step 2, about the child ----

const childStep = $("childStep");
const childForm = $<HTMLFormElement>("childForm");
const childAge = $<HTMLSelectElement>("childAge");
const paperTitle = $<HTMLInputElement>("paperTitle");
const childName = $<HTMLInputElement>("childName");
const teamSelect = $<HTMLSelectElement>("team");
const nationSelect = $<HTMLSelectElement>("nation");
const footballPanel = $("footballPanel");
const childErrorsBox = $("childErrors");
const start = $<HTMLButtonElement>("start");

const option = (value: string, text: string, selected = false) => {
  const o = document.createElement("option");
  o.value = value;
  o.textContent = text;
  o.selected = selected;
  return o;
};
for (let age = MIN_AGE; age <= MAX_AGE; age++) childAge.append(option(String(age), `${age} years old`, age === 8));
for (const t of [...TEAMS].sort((a, b) => a.topic.localeCompare(b.topic))) teamSelect.append(option(t.id, t.topic.replace(/ FC$/, "")));
for (const n of NATIONS) nationSelect.append(option(n, n));

const LIKES = ["Football", ...INTERESTS];
const likeInputs = LIKES.map((name) => {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.value = name;
  input.checked = true;
  label.append(input, name);
  $("likes").append(label);
  return input;
});
const football = likeInputs[0];
football.addEventListener("change", () => (footballPanel.hidden = !football.checked));

/** A preview of the masthead with the name and the paper's name as typed. */
function previewMasthead() {
  $("mastTitle").textContent = paperTitle.value.trim() || "Early Edition";
  $("mastTag").textContent = `The news, written for ${childName.value.replace(/\s+/g, " ").trim() || "you"}`;
}
childName.addEventListener("input", previewMasthead);
paperTitle.addEventListener("input", previewMasthead);

function showChildStep() {
  welcome.hidden = true;
  childStep.hidden = false;
  childStep.classList.add("arriving");
  document.title = "About your child";
  window.scrollTo(0, 0);
  childName.focus({ preventScroll: true });
}

$("childBack").addEventListener("click", () => {
  childStep.hidden = true;
  welcome.hidden = false;
  document.title = "Welcome to Early Edition Kids";
  window.scrollTo(0, 0);
});

const childValues = (): ChildForm => ({
  name: childName.value,
  title: paperTitle.value,
  age: Number(childAge.value),
  interests: likeInputs.slice(1).filter((i) => i.checked).map((i) => i.value),
  football: football.checked,
  team: teamSelect.value || null,
  nation: (nationSelect.value || null) as Nation | null,
  mensOnly: $<HTMLInputElement>("mensOnly").checked,
  sportPage: $<HTMLInputElement>("sportPage").checked,
});

function showChildErrors(list: string[]) {
  childErrorsBox.replaceChildren(...list.map((e) => Object.assign(document.createElement("p"), { textContent: e })));
  childErrorsBox.hidden = list.length === 0;
}

childForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  start.disabled = true;
  start.textContent = "Starting…";
  showChildErrors([]);
  try {
    const result = await window.eek.save({ ...formValues(), child: childValues() });
    if (!result.ok) showChildErrors(result.errors);
    else if (result.next === "reader") {
      childStep.hidden = true;
      void showReaderStep();
    }
  } catch (err) {
    showChildErrors([(err as Error).message]);
  } finally {
    start.disabled = false;
    start.textContent = "Start Early Edition Kids";
  }
});

// ---- first run: step 3, a Kindle or iPad ----

const readerStep = $("readerStep");
const readerStatus = $("readerStatus");
const readerStatusText = $("readerStatusText");
const skipReader = $<HTMLButtonElement>("skipReader");
const finishReader = $<HTMLButtonElement>("finishReader");
const readerPanels = { kindle: $("kindlePanel"), ipad: $("ipadPanel") };

async function showReaderStep() {
  welcome.hidden = true;
  readerStep.hidden = false;
  readerStep.classList.add("arriving");
  document.title = "Set up a Kindle or tablet";
  window.scrollTo(0, 0);
  const info = await window.eek.readerInfo();
  $("kindleAddress").textContent = info.kindleAddress;
  $("readerAddress").textContent = info.readerAddress;
  // The QR code is an SVG the app made from the reader's address, not text from anywhere else.
  $("qr").innerHTML = info.qrSvg;
  void watchForReader();
}

/** Every two seconds, ask whether a Kindle or iPad has fetched the paper yet, until one has. */
async function watchForReader() {
  const text = connectedText(await window.eek.readerSeen().catch(() => null));
  if (!text) {
    setTimeout(() => void watchForReader(), 2000);
    return;
  }
  readerStatus.classList.add("connected");
  readerStatusText.textContent = text;
  skipReader.hidden = true;
  finishReader.hidden = false;
  finishReader.focus();
}

for (const input of document.querySelectorAll<HTMLInputElement>('input[name="reader"]')) {
  input.addEventListener("change", () => {
    readerPanels.kindle.hidden = input.value !== "kindle";
    readerPanels.ipad.hidden = input.value !== "ipad";
  });
}

for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
  button.addEventListener("click", async () => {
    await window.eek.copy($(button.dataset.copy!).textContent ?? "");
    button.textContent = "Copied";
    setTimeout(() => (button.textContent = "Copy"), 1500);
  });
}

skipReader.addEventListener("click", () => void window.eek.finish());
finishReader.addEventListener("click", () => void window.eek.finish());

void load().then(() => {
  if (!view.setupDone) showSplash();
  document.body.classList.remove("loading");
});
