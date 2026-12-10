/**
 * Two Express apps (CONTRACT.md "Auth"): the Kindle app on PORT (device API, story files, admin
 * generate) and the dashboard app on DASHBOARD_PORT (web app and its JSON API). Neither serves the
 * other's routes. Each profile (CONTRACT.md "Profiles") has its own context and database and is
 * mounted at /p/<id>/ on both; the profile that owns the root data is also mounted at the root, so
 * a single-child setup looks exactly as it always has. The dashboard has no login unless
 * DASHBOARD_PASSWORD is set (dashboard/login.ts); otherwise a proxy such as Authelia guards it.
 */

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import express, { type NextFunction, type Request, type Response, Router } from "express";
import {
  DEFAULT_PROFILE,
  dbPath,
  isStub,
  issuesDir,
  loadProfiles,
  settingsFromEnv,
  type Config,
  type ProfilesConfig,
  type Settings,
} from "./config.js";
import { migrateStoredModelIds } from "./aisettings.js";
import { aboutView } from "./dashboard/about.js";
import { dashboardApi } from "./dashboard/api.js";
import { Jobs } from "./dashboard/jobs.js";
import { DashboardLogin } from "./dashboard/login.js";
import type { AboutView, ProfilesView } from "./dashboard/types.js";
import { webApp } from "./dashboard/static.js";
import { HttpError, safeEqual } from "./http.js";
import { Database, utcnowIso } from "./db.js";
import type { FeedFetcher, PageFetcher } from "./feeds.js";
import type { LLM } from "./llm.js";
import {
  Mutex,
  buildContext,
  isImageExt,
  resultApi,
  storyFile,
  storyImageField,
  storyImageFile,
  storyPath,
  type Context,
  type GenerateResult,
} from "./pipeline.js";
import { CONTENT_TYPES, type ImageFetcher } from "./images.js";
import { ensureKindlePhoto, kindleImageField } from "./kindlephoto.js";
import { readerRouter, readerSettings } from "./reader.js";
import { generateAll, resolveProfileLayout, type Profile } from "./profiles.js";
import { kindleSeenAt, markKindleSeen } from "./kindleseen.js";
import { ReaderNameError, readerName, setReaderName } from "./readername.js";
import { beforeReset, readingSince } from "./readingreset.js";
import { parseWordToKnow, renderStory } from "./render.js";
import { isIsoDate, londonDate } from "./timeutil.js";
import { Sports, sportsFile, type JsonFetcher } from "./sports/index.js";
import { SPORT_VIEWED, sportViewedPayload } from "./dashboard/sport.js";
import { sportSettings } from "./sports/settings.js";
import { unlockRule, unlockStatus } from "./sports/unlock.js";
import { minSecondsFor, minutesFor } from "./weights.js";
import { readingSettings } from "./reading.js";

export const EVENT_TYPES = new Set(["issue_downloaded", "list_shown", "story_opened", "story_closed", SPORT_VIEWED]);
const STORY_EVENT_TYPES = new Set(["story_opened", "story_closed"]);
export const MAX_EVENTS = 500;
export { HttpError, safeEqual };

export interface AppOptions {
  settings?: Settings;
  /** One profile, "default" (tests). Without this or `profiles`, the config file is read. */
  config?: Config;
  /** Several profiles (tests). */
  profiles?: ProfilesConfig;
  writer?: LLM;
  checker?: LLM;
  feedFetcher?: FeedFetcher;
  pageFetcher?: PageFetcher;
  imageFetcher?: ImageFetcher;
  /** Gets the Sport page's feeds (tests); the network otherwise. */
  sportsFetcher?: JsonFetcher;
  clock?: () => Date;
}

/** A profile with its dashboard jobs. */
export interface AppProfile extends Profile {
  jobs: Jobs;
}

export interface EarlyEditionKidsApp {
  /** PORT (8080): Kindle routes, /admin/generate and /healthz only. */
  kindleApp: express.Express;
  /** DASHBOARD_PORT (8081): /dashboard/*, /api/dashboard/* and /healthz only, plus /login and /logout when DASHBOARD_PASSWORD is set. */
  dashboardApp: express.Express;
  /** Every profile, in config order. */
  profiles: AppProfile[];
  /** The root profile's context (or the first profile's when no profile owns the root data). */
  ctx: Context;
  jobs: Jobs;
  /** The Sport page's data, one for the server (docs/sports-page.md). */
  sports: Sports;
  /** Whether any profile shows the Sport page now (a parent can turn it on), so it is worth fetching. */
  sportsWanted: () => boolean;
  close(): void;
}

declare global {
  namespace Express {
    interface Locals {
      clock: () => Date;
    }
  }
}

function baseApp(clock: () => Date): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("etag", false);
  app.locals.clock = clock;
  app.get("/healthz", (_req, res) => {
    res.type("text/plain").send("ok");
  });
  return app;
}

function finish(app: express.Express): express.Express {
  app.use((_req, _res, next) => next(new HttpError(404, "Not Found")));
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).set(err.headers).json({ detail: err.detail });
      return;
    }
    if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") {
      res.status(err.type === "entity.too.large" ? 413 : 422).json({ detail: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ detail: "internal error" });
  });
  return app;
}

/** Build both apps, one context and database per profile (migrations run here). */
export function createApp(opts: AppOptions = {}): EarlyEditionKidsApp {
  const settings = opts.settings ?? settingsFromEnv();
  const parsed: ProfilesConfig =
    opts.profiles ??
    (opts.config ? { profiles: [{ id: DEFAULT_PROFILE, config: opts.config }], explicit: false } : loadProfiles(settings.configPath));
  const layout = resolveProfileLayout(
    settings.dataDir,
    parsed.profiles.map((p) => p.id),
    parsed.explicit,
  );
  if (layout.warning) console.warn(layout.warning);
  // One lock for every profile, so two papers are never made at once.
  const lock = new Mutex();
  // One Sport page for the server, in the root data folder whichever profile owns it.
  const sports = new Sports(sportsFile(settings.dataDir), opts.sportsFetcher);
  const dbs: Database[] = [];
  const profiles: AppProfile[] = parsed.profiles.map(({ id, config }) => {
    const pSettings: Settings = { ...settings, dataDir: layout.dirs.get(id)! };
    mkdirSync(pSettings.dataDir, { recursive: true });
    const db = new Database(dbPath(pSettings));
    db.init();
    dbs.push(db);
    migrateStoredModelIds(pSettings, db);
    mkdirSync(issuesDir(pSettings), { recursive: true });
    const ctx = buildContext(pSettings, config, db, {
      profileId: id,
      profileRoot: id === layout.root,
      lock,
      writer: opts.writer,
      checker: opts.checker,
      feedFetcher: opts.feedFetcher,
      pageFetcher: opts.pageFetcher,
      imageFetcher: opts.imageFetcher,
      sports,
    });
    if (ctx.llmSetupError) console.warn(`LLM not configured: ${ctx.llmSetupError} (generation will use the catch-up fallback)`);
    return { id, title: config.title, root: id === layout.root, ctx, jobs: new Jobs() };
  });
  const clock = opts.clock ?? (() => new Date());
  const main = profiles.find((p) => p.root) ?? profiles[0];
  const login = settings.dashboardPassword
    ? new DashboardLogin({ password: settings.dashboardPassword, user: settings.dashboardUser, secret: settings.sessionSecret, clock })
    : null;
  const sportsWanted = () => profiles.some((p) => sportSettings(p.ctx.db, p.ctx.config).enabled);
  const kindleApp = finish(kindleRoutes(baseApp(clock), profiles, settings, sports, sportsWanted));
  const dashboardApp = finish(dashboardRoutes(baseApp(clock), profiles, clock, settings, login, sports, sportsWanted));
  const llm = isStub(settings) ? "stub" : `${settings.llmProvider || "openai"}${settings.llmProvider === "anthropic" ? "" : `@${settings.llmBaseUrl || "unset"}`}`;
  const where = parsed.explicit ? ` profiles=${profiles.map((p) => (p.root ? `${p.id} (root)` : p.id)).join(",")}` : "";
  console.log(
    `Early Edition Kids ready: data=${settings.dataDir} config=${settings.configPath}${where} llm=${llm} fts=${main.ctx.db.ftsEnabled}${login ? " login=on" : ""}`,
  );
  return { kindleApp, dashboardApp, profiles, ctx: main.ctx, jobs: main.jobs, sports, sportsWanted, close: () => dbs.forEach((db) => db.close()) };
}

/** The Kindle routes for one profile, relative to where they are mounted (/ or /p/<id>), with the iPad reader. */
function kindleRouter(ctx: Context, settings: Settings): Router {
  const app = Router();
  // The iPad reader (CONTRACT.md "iPad reader"): its pages, and what it needs to know about the profile.
  app.use("/read", readerRouter(ctx, settings.readerDir));
  app.get("/api/reader", (_req, res) => {
    res.set("Cache-Control", "no-store").json(readerSettings(ctx));
  });

  app.get("/api/issue/today", (req, res) => {
    markKindleSeen(ctx.db, req.app.locals.clock());
    const today = londonDate(req.app.locals.clock());
    const payload = issuePayload(ctx, today, req.app.locals.clock());
    if (!payload) throw new HttpError(404, `no issue for ${today} yet`);
    res.json(payload);
  });

  app.get("/api/issue/:date", (req, res) => {
    const date = String(req.params.date);
    if (!isIsoDate(date)) throw new HttpError(404, "not a date");
    const payload = issuePayload(ctx, date, req.app.locals.clock());
    if (!payload) throw new HttpError(404, `no issue for ${date}`);
    res.json(payload);
  });

  app.get(/^\/issues\/(\d{4}-\d{2}-\d{2})\/v(\d+)\/(\d+)\.html$/, (req, res) => {
    const params = req.params as unknown as Record<string, string>;
    const [date, version, position] = [params[0], Number(params[1]), Number(params[2])];
    const row = ctx.db.queryOne("SELECT * FROM stories WHERE issue_date = ? AND issue_version = ? AND position = ?", [
      date,
      version,
      position,
    ]);
    if (!row) throw new HttpError(404, "not found");
    // ?photo=1: the Kindle has the story's photo (its kindle_image, saved as <story id>.jpg beside
    // this page) and wants the page that shows it. A story without a photo gets the plain page.
    if (req.query.photo === "1" && kindleImageField(row)) {
      const photo = { src: `${Number(row.id)}.jpg`, alt: row.image_alt ?? null };
      res.set("Content-Type", "text/html; charset=utf-8").send(renderStory(row, ctx.config.readingWpm, photo));
      return;
    }
    const file = storyFile(ctx.settings, date, version, position);
    const html = existsSync(file) ? readFileSync(file, "utf8") : renderStory(row, ctx.config.readingWpm);
    res.set("Content-Type", "text/html; charset=utf-8").send(html);
  });

  // The Kindle's copy of a story photo (CONTRACT.md "Story photos"), made on first request.
  app.get(/^\/issues\/(\d{4}-\d{2}-\d{2})\/v(\d+)\/(\d+)\.kindle\.jpg$/, async (req, res) => {
    const params = req.params as unknown as Record<string, string>;
    const [date, version, position] = [params[0], Number(params[1]), Number(params[2])];
    const row = ctx.db.queryOne("SELECT * FROM stories WHERE issue_date = ? AND issue_version = ? AND position = ?", [
      date,
      version,
      position,
    ]);
    const bytes = row ? await ensureKindlePhoto(ctx.settings, row) : null;
    if (!bytes) throw new HttpError(404, "not found");
    res
      .set({ "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=604800", "X-Content-Type-Options": "nosniff" })
      .send(bytes);
  });

  // Story photos (CONTRACT.md "Story photos"), beside the story HTML. Served for hidden stories too.
  app.get(/^\/issues\/(\d{4}-\d{2}-\d{2})\/v(\d+)\/(\d+)\.(jpg|png|webp)$/, (req, res) => {
    const params = req.params as unknown as Record<string, string>;
    const [date, version, position, ext] = [params[0], Number(params[1]), Number(params[2]), params[3]];
    const row = ctx.db.queryOne("SELECT image_ext FROM stories WHERE issue_date = ? AND issue_version = ? AND position = ?", [
      date,
      version,
      position,
    ]);
    if (!row || row.image_ext !== ext || !isImageExt(ext)) throw new HttpError(404, "not found");
    const file = storyImageFile(ctx.settings, date, version, position, ext);
    if (!existsSync(file)) throw new HttpError(404, "not found");
    res
      .set({ "Content-Type": CONTENT_TYPES[ext], "Cache-Control": "public, max-age=604800", "X-Content-Type-Options": "nosniff" })
      .send(readFileSync(file));
  });

  // The Sport page (docs/sports-page.md 5.3): the same data for every profile that shows it.
  app.get("/api/sports", (req, res) => {
    const now: Date = req.app.locals.clock();
    const s = sportSettings(ctx.db, ctx.config);
    const view = s.enabled && ctx.sports ? ctx.sports.view(ctx.config, now) : null;
    if (!view) throw new HttpError(404, s.enabled ? "the Sport page isn't ready" : "the Sport page is off for this paper");
    // Today's lock from every device's reading, so reading on the Kindle opens Sport on the iPad too.
    const status = unlockStatus(ctx, londonDate(now), s);
    view.unlock = status ? { needed: status.needed, counted: status.counted, unlocked: status.unlocked } : null;
    res.set("Cache-Control", "no-store").json(view);
  });

  app.post("/api/events", express.json({ limit: "5mb" }), (req, res) => {
    markKindleSeen(ctx.db, req.app.locals.clock());
    res.json(ingestEvents(ctx, req.body));
  });
  return app;
}

/** The admin endpoints need X-Admin-Token. */
function requireAdmin(req: Request, settings: Settings) {
  if (!settings.adminToken) throw new HttpError(403, "ADMIN_TOKEN is not set on the server");
  const token = req.get("x-admin-token");
  if (!token || !safeEqual(token, settings.adminToken)) throw new HttpError(403, "bad admin token");
}

function kindleRoutes(app: express.Express, profiles: AppProfile[], settings: Settings, sports: Sports, sportsWanted: () => boolean): express.Express {
  for (const p of profiles) app.use(`/p/${p.id}`, kindleRouter(p.ctx, settings));
  const root = profiles.find((p) => p.root);
  if (root) app.use(kindleRouter(root.ctx, settings));

  app.post("/admin/generate", async (req, res) => {
    requireAdmin(req, settings);
    const now = req.app.locals.clock();
    // The Sport page is fetched with the morning paper, alongside it: it never holds the paper up.
    if (sportsWanted()) sports.refreshInBackground(now);
    const date = typeof req.query.date === "string" && req.query.date ? req.query.date : null;
    if (date !== null && !isIsoDate(date)) throw new HttpError(422, "date must be YYYY-MM-DD");
    const only = typeof req.query.profile === "string" && req.query.profile ? req.query.profile : null;
    const targets = only === null ? profiles : profiles.filter((p) => p.id === only);
    if (!targets.length) throw new HttpError(404, `no profile ${JSON.stringify(only)}`);
    const results = await generateAll(targets, date ?? londonDate(now), now, parseBool(req.query.force));
    const { status, body } = generateResponse(targets, results);
    res.status(status).json(body);
  });

  // When a Kindle or iPad last fetched a paper, from any profile: the desktop app's welcome window
  // watches this to say "Connected" once the first one does.
  app.get("/admin/seen", (req, res) => {
    requireAdmin(req, settings);
    const times = profiles.map((p) => kindleSeenAt(p.ctx.db)).filter((t): t is string => t !== null).sort();
    res.set("Cache-Control", "no-store").json({ seen_at: times.at(-1) ?? null });
  });

  // The first child's name, from the desktop app's welcome window (CONTRACT.md "Reader name").
  // The dashboard's Devices page sets it too, for any child.
  app.put("/admin/reader-name", express.json(), (req, res) => {
    requireAdmin(req, settings);
    const only = typeof req.query.profile === "string" && req.query.profile ? req.query.profile : null;
    const target = only === null ? (profiles.find((p) => p.root) ?? profiles[0]) : profiles.find((p) => p.id === only);
    if (!target) throw new HttpError(404, "no such profile");
    try {
      res.json({ name: setReaderName(target.ctx.db, req.body) });
    } catch (err) {
      if (err instanceof ReaderNameError) throw new HttpError(400, err.message);
      throw err;
    }
  });

  // Fetch the Sport page now (docs/sports-page.md section 3), for testing or after a failure.
  app.post("/admin/sports", async (req, res) => {
    requireAdmin(req, settings);
    const r = await sports.refresh(req.app.locals.clock());
    res.status(r.status === "failed" ? 503 : 200).json(r);
  });

  return app;
}

/** Failed results carry their last run-log line as `detail`, as the single-profile response always has. */
const resultBody = (r: GenerateResult) =>
  r.status === "failed" ? { ...resultApi(r), detail: r.detail.at(-1) ?? "generation failed" } : resultApi(r);

/**
 * One profile: exactly the single-profile response. Several: the root profile's result (or the
 * first's) at the top, every result under `profiles`, and 503 if any failed.
 */
export function generateResponse(targets: Profile[], results: Map<string, GenerateResult>) {
  const main = targets.find((p) => p.root) ?? targets[0];
  const top = results.get(main.id)!;
  if (targets.length === 1) return { status: top.status === "failed" ? 503 : 200, body: resultBody(top) as Record<string, unknown> };
  const failed = targets.filter((p) => results.get(p.id)!.status === "failed");
  const body: Record<string, unknown> = {
    ...resultApi(top),
    profiles: Object.fromEntries(targets.map((p) => [p.id, resultBody(results.get(p.id)!)])),
  };
  if (failed.length) body.detail = failed.map((p) => `${p.id}: ${results.get(p.id)!.detail.at(-1) ?? "generation failed"}`).join("; ");
  return { status: failed.length ? 503 : 200, body };
}

const notFound = (_req: Request, res: Response) => {
  res.status(404).json({ error: "That could not be found." });
};

function dashboardRoutes(
  app: express.Express,
  profiles: AppProfile[],
  clock: () => Date,
  settings: Settings,
  login: DashboardLogin | null,
  sports: Sports,
  sportsWanted: () => boolean,
): express.Express {
  if (login) {
    app.use(login.routes());
    app.use(login.guard());
  }
  const root = profiles.find((p) => p.root) ?? null;
  app.get("/api/dashboard/profiles", (req, res) => {
    const body: ProfilesView = {
      profiles: profiles.map((p) => ({ id: p.id, title: p.title })),
      root: root?.id ?? null,
      login: login !== null,
      ...kindleBase(req, settings),
    };
    res.set("Cache-Control", "no-store").json(body);
  });
  // The server itself, not a child's paper, so only here and never under /p/<id>.
  app.get("/api/dashboard/about", (_req, res) => {
    const body: AboutView = aboutView(undefined, sportsWanted() ? sports.status() : null);
    res.set("Cache-Control", "no-store").json(body);
  });
  for (const p of profiles) app.use(`/api/dashboard/p/${p.id}`, dashboardApi({ ctx: p.ctx, clock, jobs: p.jobs }));
  app.use("/api/dashboard/p", notFound);
  if (root) app.use("/api/dashboard", dashboardApi({ ctx: root.ctx, clock, jobs: root.jobs }));
  else app.use("/api/dashboard", notFound);
  app.get("/", (_req, res) => res.redirect(302, "/dashboard/"));
  app.use("/dashboard", (req, res, next) => {
    if (req.originalUrl === "/dashboard" || req.originalUrl.startsWith("/dashboard?")) {
      res.redirect(301, "/dashboard/" + req.originalUrl.slice("/dashboard".length));
      return;
    }
    next();
  });
  app.use("/dashboard", webApp(settings.webDir));
  return app;
}

/**
 * The Kindle port as the family's devices reach it (for the dashboard's "Read on an iPad" card):
 * KINDLE_BASE_URL, or else this request's host name with the Kindle PORT, which is right when both
 * ports are on one machine (a plain docker run) but not behind a proxy on another host name.
 */
export function kindleBase(req: Request, settings: Settings): { kindle_base_url: string; kindle_base_url_derived: boolean } {
  if (settings.kindleBaseUrl) return { kindle_base_url: settings.kindleBaseUrl, kindle_base_url_derived: false };
  const host = req.hostname || "localhost";
  return { kindle_base_url: `http://${host}:${settings.port}`, kindle_base_url_derived: true };
}

export function parseBool(v: unknown): boolean {
  return typeof v === "string" && ["true", "1", "yes", "on", "t", "y"].includes(v.toLowerCase());
}

export function issuePayload(ctx: Context, date: string, now: Date = new Date()) {
  const issue = ctx.db.getIssue(date);
  if (!issue) return null;
  const version = Number(issue.version);
  const stories: Array<Record<string, unknown>> = [];
  const hidden: number[] = [];
  const minReading = readingSettings(ctx.db, ctx.config).min_reading;
  for (const r of ctx.db.storiesFor(date, version)) {
    if (r.hidden) {
      hidden.push(Number(r.id));
      continue;
    }
    stories.push({
      id: Number(r.id),
      position: Number(r.position),
      topic: r.topic,
      title: r.title,
      teaser: r.teaser,
      minutes: minutesFor(Number(r.word_count), ctx.config.readingWpm),
      // Read to the end in fewer active seconds than this, it was read too fast (CONTRACT.md "Read too fast").
      min_seconds: minSecondsFor(Number(r.word_count), ctx.config.readingWpm, minReading),
      path: storyPath(date, version, Number(r.position)),
      word_to_know: parseWordToKnow(r.word_to_know),
      // The source article's photo for the iPad reader, {path, alt} relative to the mount, or null.
      image: storyImageField(r),
      // The Kindle's copy of that photo, {path}, or null (CONTRACT.md "Story photos").
      kindle_image: kindleImageField(r),
    });
  }
  // Edition number: distinct issue dates up to and including this one (one row per date), so it
  // stays the same when a date is regenerated.
  const number = Number(ctx.db.queryOne("SELECT COUNT(*) AS n FROM issues WHERE date <= ?", [date])?.n ?? 1);
  return {
    date,
    version,
    fallback: Boolean(issue.fallback),
    title: ctx.config.title,
    // The child's first name for the masthead's line, or null (CONTRACT.md "Reader name").
    reader_name: readerName(ctx.db),
    stories,
    hidden,
    number,
    created_at: issue.created_at,
    // The Kindle drops reading-log entries from before this date (a reset); null when never reset.
    reading_since: readingSince(ctx.db),
    // Which child this paper is for. Story ids restart in each profile's database, so the Kindle
    // starts afresh when the paper comes from different data (CONTRACT.md "Profiles").
    profile: ctx.profileId,
    profile_root: ctx.profileRoot,
    // The Sport page, when this paper has one (docs/sports-page.md 5.3); null otherwise.
    sports: sportsField(ctx, date, now),
  };
}

/** The issue's `sports` field: the page is there, with what must be read first (docs/sports-page.md 2.7). */
function sportsField(ctx: Context, date: string, now: Date) {
  const s = sportSettings(ctx.db, ctx.config);
  const field = s.enabled && ctx.sports ? ctx.sports.issueField(now) : null;
  return field ? { ...field, unlock: unlockRule(ctx, date, s) } : null;
}

function asInt(v: unknown): number | null {
  if (typeof v === "boolean") return null;
  if (typeof v === "number" && Number.isInteger(v)) return v;
  if (typeof v === "string" && /^-?\d+$/.test(v.trim())) return Number(v.trim());
  return null;
}

const isObj = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Whether a Kindle that last saw `profile` (and `profile_root`) has this context's data. Unknown
 * (no profile sent, an older plugin) counts as the same. The root data stays the same paper when its
 * owner's id changes, which happens once: from "default" to the first listed profile.
 */
export function samePaper(ctx: Context, profile: unknown, root: unknown): boolean {
  if (typeof profile !== "string") return true;
  if (root === true || ctx.profileRoot) return root === true && ctx.profileRoot;
  return profile === ctx.profileId;
}

/** Store events idempotently on (device_id, client_event_id); see CONTRACT.md. */
export function ingestEvents(ctx: Context, body: unknown): { accepted: string[] } {
  if (isObj(body) && !samePaper(ctx, body.profile, body.profile_root)) {
    throw new HttpError(409, `these events are for profile ${JSON.stringify(body.profile)}; this address serves profile ${JSON.stringify(ctx.profileId)}`);
  }
  const deviceId = isObj(body) ? body.device_id : undefined;
  const events = isObj(body) ? body.events : undefined;
  if (typeof deviceId !== "string" || !deviceId.trim() || deviceId.length > 128) throw new HttpError(422, "device_id is required");
  if (!Array.isArray(events)) throw new HttpError(422, "events must be a list");
  if (events.length > MAX_EVENTS) throw new HttpError(413, `at most ${MAX_EVENTS} events per request`);

  const wanted = [...new Set(events.filter(isObj).map((e) => asInt(e.story_id)).filter((x): x is number => x !== null))];
  const receivedAt = utcnowIso();
  return ctx.db.transaction(() => {
    const known = new Set<number>();
    if (wanted.length) {
      for (const r of ctx.db.query(`SELECT id FROM stories WHERE id IN (${wanted.map(() => "?").join(",")})`, wanted)) {
        known.add(Number(r.id));
      }
    }
    const insert = ctx.db.db.prepare(
      "INSERT OR IGNORE INTO events (device_id, client_event_id, story_id, type, ts, received_at, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const submitted: string[] = [];
    // Reading from before a reset is accepted, so the Kindle stops resending it, but not stored.
    const skipped: string[] = [];
    for (const e of events) {
      if (!isObj(e)) continue;
      const ceid = e.client_event_id;
      const type = e.type;
      if (typeof ceid !== "string" || !ceid || ceid.length > 128 || typeof type !== "string" || !EVENT_TYPES.has(type)) continue;
      const storyId = asInt(e.story_id);
      if (e.story_id !== null && e.story_id !== undefined && (storyId === null || !known.has(storyId))) continue;
      if (STORY_EVENT_TYPES.has(type) && storyId === null) continue;
      let payload = e.payload ?? {};
      if (!isObj(payload)) continue;
      if (type === SPORT_VIEWED) {
        // Never about a story; kept in our own shape, with the match's name as it is today.
        const sport = storyId === null ? sportViewedPayload(payload, (id) => ctx.sports?.matchLabel(id) ?? null) : null;
        if (!sport) continue;
        payload = sport;
      }
      if (beforeReset(ctx.db, asInt(e.ts))) {
        skipped.push(ceid);
        continue;
      }
      insert.run(deviceId, ceid, storyId, type, asInt(e.ts), receivedAt, JSON.stringify(payload));
      submitted.push(ceid);
    }
    const unique = [...new Set(submitted)];
    const stored = new Set<string>();
    for (let i = 0; i < unique.length; i += 400) {
      const chunk = unique.slice(i, i + 400);
      for (const r of ctx.db.query(
        `SELECT client_event_id FROM events WHERE device_id = ? AND client_event_id IN (${chunk.map(() => "?").join(",")})`,
        [deviceId, ...chunk],
      )) {
        stored.add(r.client_event_id);
      }
    }
    return { accepted: [...new Set([...unique.filter((c) => stored.has(c)), ...skipped])] };
  });
}
