import { describe, expect, it } from "vitest";
import { friendlyError } from "../src/logFile.js";
import { lanAddress } from "../src/network.js";
import { connectedText, parseSeen, readerAddressOf } from "../src/readerStep.js";
import { isPractice, serverEnv, type AppPaths } from "../src/serverEnv.js";
import { applyForm, defaultSettings, parseStored, viewOf, type Sealer, type SettingsForm } from "../src/settings.js";
import { isNewer, newerRelease, parseVersion } from "../src/updates.js";

const sealer: Sealer = { seal: (p) => `sealed:${p}`, unseal: (s) => s.replace(/^sealed:/, "") };

const form = (over: Partial<SettingsForm> = {}): SettingsForm => ({
  anthropicKey: "",
  openrouterKey: "",
  generateAt: "05:30",
  phoneAccess: false,
  dashboardPassword: "",
  kindlePort: 8080,
  dashboardPort: 8081,
  ...over,
});

const paths: AppPaths = {
  serverDir: "/app/server",
  webDir: "/app/web",
  readerDir: "/app/reader",
  configFile: "/data/config.yaml",
  dataDir: "/data/data",
};

describe("settings.json", () => {
  it("starts with the Docker example's defaults and its own secrets", () => {
    const a = defaultSettings();
    const b = defaultSettings();
    expect(a).toMatchObject({ generateAt: "05:30", phoneAccess: false, kindlePort: 8080, dashboardPort: 8081, setupDone: false });
    expect(a.adminToken).toMatch(/^[0-9a-f]{48}$/);
    expect(a.adminToken).not.toBe(b.adminToken);
    expect(a.sessionSecret).not.toBe(a.adminToken);
  });

  it("reads what it wrote, and falls back to defaults for anything missing or odd", () => {
    const saved = { ...defaultSettings(), generateAt: "06:15", kindlePort: 9090, setupDone: true, anthropicKey: "sealed:k" };
    expect(parseStored(JSON.stringify(saved))).toEqual(saved);
    const odd = parseStored(JSON.stringify({ generateAt: "25:00", kindlePort: 80, dashboardPort: "8081", phoneAccess: "yes", adminToken: "" }));
    expect(odd).toMatchObject({ generateAt: "05:30", kindlePort: 8080, dashboardPort: 8081, phoneAccess: false, setupDone: false });
    expect(odd.adminToken).toMatch(/^[0-9a-f]{48}$/);
    expect(parseStored("not json").generateAt).toBe("05:30");
    expect(parseStored(null).setupDone).toBe(false);
  });

  it("never shows the window a saved key, only that there is one", () => {
    const view = viewOf({ ...defaultSettings(), anthropicKey: "sealed:secret" });
    expect(view.hasAnthropicKey).toBe(true);
    expect(view.hasOpenrouterKey).toBe(false);
    expect(JSON.stringify(view)).not.toContain("secret");
  });
});

describe("saving the settings window", () => {
  it("seals new keys, keeps saved ones when the field is left empty, and removes one when asked", () => {
    const first = applyForm(defaultSettings(), form({ anthropicKey: "  sk-ant-abc  " }), sealer);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.settings.anthropicKey).toBe("sealed:sk-ant-abc");
    expect(first.settings.setupDone).toBe(true);

    const kept = applyForm(first.settings, form(), sealer);
    expect(kept.ok && kept.settings.anthropicKey).toBe("sealed:sk-ant-abc");

    const removed = applyForm(first.settings, form({ clearAnthropicKey: true }), sealer);
    expect(removed.ok && removed.settings.anthropicKey).toBe("");
  });

  it("needs a password before the dashboard opens to the network, and keeps a saved one", () => {
    const none = applyForm(defaultSettings(), form({ phoneAccess: true }), sealer);
    expect(none).toEqual({ ok: false, errors: ["Choose a dashboard password, so only you can open it from your phone."] });
    const short = applyForm(defaultSettings(), form({ phoneAccess: true, dashboardPassword: "abc" }), sealer);
    expect(short.ok).toBe(false);
    const good = applyForm(defaultSettings(), form({ phoneAccess: true, dashboardPassword: "correct horse" }), sealer);
    expect(good.ok && good.settings.dashboardPassword).toBe("sealed:correct horse");
    if (!good.ok) return;
    const again = applyForm(good.settings, form({ phoneAccess: true }), sealer);
    expect(again.ok && again.settings.dashboardPassword).toBe("sealed:correct horse");
  });

  it("says plainly what is wrong with the time and the ports", () => {
    const r = applyForm(defaultSettings(), form({ generateAt: "5.30", kindlePort: 80, dashboardPort: 8081 }), sealer);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual(["Choose a time to make the paper, such as 05:30.", "The Kindle port must be a number from 1024 to 65535."]);
    const same = applyForm(defaultSettings(), form({ kindlePort: 9000, dashboardPort: 9000 }), sealer);
    expect(!same.ok && same.errors).toEqual(["The Kindle and the dashboard need different ports."]);
    const spaced = applyForm(defaultSettings(), form({ anthropicKey: "sk-ant one" }), sealer);
    expect(!spaced.ok && spaced.errors).toEqual(["The Anthropic key has a space in it. Paste it again."]);
  });
});

describe("the server's environment", () => {
  it("opens the Kindle port to the network and keeps the dashboard on this computer", () => {
    const s = { ...defaultSettings(), anthropicKey: "sealed:sk-ant-abc", generateAt: "06:00" };
    const env = serverEnv(s, paths, sealer, "192.168.1.50");
    expect(env).toMatchObject({
      EARLY_EDITION_KIDS_DESKTOP: "1",
      EARLY_EDITION_KIDS_SERVER_DIR: "/app/server",
      EARLY_EDITION_KIDS_CONFIG: "/data/config.yaml",
      EARLY_EDITION_KIDS_DATA_DIR: "/data/data",
      HOST: "0.0.0.0",
      DASHBOARD_HOST: "127.0.0.1",
      PORT: "8080",
      DASHBOARD_PORT: "8081",
      GENERATE_AT: "06:00",
      LLM_API_KEY: "sk-ant-abc",
      KINDLE_BASE_URL: "http://192.168.1.50:8080",
    });
    expect(env.ADMIN_TOKEN).toBe(s.adminToken);
    expect(env).not.toHaveProperty("LLM_BASE_URL");
    expect(env).not.toHaveProperty("DASHBOARD_PASSWORD");
  });

  it("uses practice stories with no key, and the password with phone access", () => {
    const s = { ...defaultSettings(), phoneAccess: true, dashboardPassword: "sealed:correct horse" };
    const env = serverEnv(s, paths, sealer, null);
    expect(env.LLM_BASE_URL).toBe("stub");
    expect(isPractice(s)).toBe(true);
    expect(env.DASHBOARD_HOST).toBe("0.0.0.0");
    expect(env.DASHBOARD_PASSWORD).toBe("correct horse");
    expect(env).not.toHaveProperty("KINDLE_BASE_URL");
  });

  it("passes an OpenRouter key on its own", () => {
    const env = serverEnv({ ...defaultSettings(), openrouterKey: "sealed:sk-or-1" }, paths, sealer, null);
    expect(env.OPENROUTER_API_KEY).toBe("sk-or-1");
    expect(env).not.toHaveProperty("LLM_API_KEY");
    expect(env).not.toHaveProperty("LLM_BASE_URL");
  });
});

describe("this computer's address for the Kindle", () => {
  const nic = (address: string, internal = false) => ({ address, family: "IPv4" as const, internal, netmask: "", mac: "", cidr: null });

  it("picks the home network's address over loopback, VPNs and Docker", () => {
    expect(
      lanAddress({
        lo0: [nic("127.0.0.1", true)],
        utun3: [nic("100.101.102.103")],
        docker0: [nic("172.17.0.1")],
        en0: [nic("192.168.1.50")],
      }),
    ).toBe("192.168.1.50");
    expect(lanAddress({ "vEthernet (WSL)": [nic("172.20.0.1")], "Wi-Fi": [nic("10.0.0.12")] })).toBe("10.0.0.12");
  });

  it("skips link-local addresses and is null with no network", () => {
    expect(lanAddress({ en0: [nic("169.254.3.4")] })).toBeNull();
    expect(lanAddress({ lo0: [nic("127.0.0.1", true)] })).toBeNull();
  });
});

describe("a newer release", () => {
  it("compares versions", () => {
    expect(parseVersion("v1.2.3")).toEqual([1, 2, 3]);
    expect(parseVersion("v1.2.3-beta.1")).toBeNull();
    expect(isNewer("v0.3.0", "0.2.0")).toBe(true);
    expect(isNewer("v0.2.10", "0.2.9")).toBe(true);
    expect(isNewer("v0.2.0", "0.2.0")).toBe(false);
    expect(isNewer("v0.1.9", "0.2.0")).toBe(false);
  });

  it("offers the release page, and says nothing when GitHub cannot be reached", async () => {
    const reply = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
    expect(await newerRelease("0.2.0", reply({ tag_name: "v0.3.0", html_url: "https://github.com/x/releases/tag/v0.3.0" }))).toEqual({
      version: "0.3.0",
      url: "https://github.com/x/releases/tag/v0.3.0",
    });
    expect(await newerRelease("0.3.0", reply({ tag_name: "v0.3.0", html_url: "u" }))).toBeNull();
    const offline = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await newerRelease("0.2.0", offline)).toBeNull();
  });
});

describe("why the server stopped, in a sentence", () => {
  const ports = { kindlePort: 8080, dashboardPort: 8081 };

  it("names the port another program holds", () => {
    expect(friendlyError("Kindle API on http://0.0.0.0:8080\ncannot listen: listen EADDRINUSE: address already in use 127.0.0.1:8081\n", ports)).toBe(
      "Port 8081 (the dashboard port) is in use by another program. Choose another in Settings.",
    );
  });

  it("gives a config error's own message, not its stack trace", () => {
    const out = "file:///app/server/dist/server.mjs:123\n    throw new ConfigError(...)\n\nConfigError: config: story_count: Too small\n    at loadConfig (file:///app/server/dist/server.mjs:9:1)\n\nNode.js v24.23.0\n";
    expect(friendlyError(out, ports)).toBe("The paper settings file has a problem: config: story_count: Too small");
  });

  it("falls back to pointing at the logs", () => {
    expect(friendlyError("", ports)).toBe("The server stopped. Show logs has the details.");
  });
});

describe("the welcome window's reader step", () => {
  it("puts the tablet reader on the Kindle's address", () => {
    expect(readerAddressOf("http://192.168.1.50:8080")).toBe("http://192.168.1.50:8080/read/");
    expect(readerAddressOf("http://192.168.1.50:8080/")).toBe("http://192.168.1.50:8080/read/");
  });

  it("reads seen_at from the server, and nothing else", () => {
    expect(parseSeen({ seen_at: "2026-12-10T06:42:00.000Z" })).toBe("2026-12-10T06:42:00.000Z");
    expect(parseSeen({ seen_at: null })).toBeNull();
    expect(parseSeen({ seen_at: "soon" })).toBeNull();
    expect(parseSeen(null)).toBeNull();
  });

  it("says Connected in London time once a reader has fetched the paper", () => {
    expect(connectedText(null)).toBeNull();
    expect(connectedText("2026-12-10T06:42:00.000Z")).toBe("Connected: a Kindle or tablet fetched the paper at 06:42.");
    expect(connectedText("2026-07-10T05:42:00.000Z")).toBe("Connected: a Kindle or tablet fetched the paper at 06:42.");
  });
});
