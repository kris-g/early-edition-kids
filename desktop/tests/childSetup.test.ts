import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { applyChild, childErrors, TEAMS, type ChildForm } from "../src/childSetup.js";
// The server's own loader, so a config the page writes is one the server accepts.
import { parseConfig } from "../../server/src/config.js";

const EXAMPLE = readFileSync(path.join(import.meta.dirname, "../../server/config.example.yaml"), "utf8");
const ALL = ["Science", "Space", "Animals and nature", "Games and tech", "Weather", "Weird but true"];
const form = (over: Partial<ChildForm> = {}): ChildForm => ({
  name: "", title: "Early Edition", age: 8, interests: ALL, football: true, team: "liverpool", nation: "England", mensOnly: true, sportPage: true, ...over,
});
const load = (f: ChildForm) => {
  const text = applyChild(EXAMPLE, f);
  return { text, raw: parse(text), config: parseConfig(parse(text)) };
};
const hints = (raw: { feeds: Array<{ topic_hint: string | null }> }) => raw.feeds.map((f) => f.topic_hint);

describe("the welcome window's About your child page", () => {
  it("leaves the example as it is for a Liverpool and England fan, comments and all", () => {
    const { text, config } = load(form());
    expect(config.topics.map((t) => t.name)).toEqual(["Liverpool FC", "England", "Football", ...ALL]);
    expect(config.favouriteTeam).toBe("Liverpool");
    expect(config.rivalClubs).toContain("Arsenal");
    expect(config.sports.enabled).toBe(true);
    expect(text).toContain("# Never put the child's name in this file");
  });

  it("swaps in another club, its BBC feed and no rivals", () => {
    const { raw, config } = load(form({ team: "spurs", nation: "Scotland", age: 10, title: "Morning News" }));
    expect(config.title).toBe("Morning News");
    expect(config.childAge).toBe(10);
    expect(config.topics.map((t) => t.name).slice(0, 3)).toEqual(["Spurs", "Scotland", "Football"]);
    expect(config.favouriteTeam).toBe("Tottenham Hotspur");
    expect(config.rivalClubs).toEqual([]);
    expect(config.favouritePlayers).toEqual([]);
    const feed = raw.feeds.find((f: { topic_hint: string }) => f.topic_hint === "Spurs");
    expect(feed.url).toBe("https://feeds.bbci.co.uk/sport/football/teams/tottenham-hotspur/rss.xml");
    expect(raw.feeds.some((f: { url: string }) => f.url.endsWith("/teams/scotland/rss.xml"))).toBe(true);
    expect(JSON.stringify(raw)).not.toMatch(/Liverpool/);
  });

  it("drops football altogether, with its feeds and the Sport page", () => {
    const { raw, config } = load(form({ football: false, interests: ["Space", "Weird but true"] }));
    expect(config.topics.map((t) => t.name)).toEqual(["Space", "Weird but true"]);
    expect(config.favouriteTeam).toBe("");
    expect(config.sports.enabled).toBe(false);
    expect(config.mensFootballOnly).toBe(false);
    expect(hints(raw).every((h) => h === null)).toBe(true);
  });

  it("follows football with no club and no country", () => {
    const { raw, config } = load(form({ team: null, nation: null, interests: [] }));
    expect(config.topics.map((t) => t.name)).toEqual(["Football"]);
    expect(hints(raw).filter(Boolean)).toEqual(["Football"]);
  });

  it("keeps women's football in unless asked to leave it out", () => {
    const { raw, config } = load(form({ mensOnly: false }));
    expect(config.mensFootballOnly).toBe(false);
    expect(JSON.stringify(raw.feeds)).not.toMatch(/Lionesses|WSL/);
    expect(JSON.stringify(raw.topics)).not.toMatch(/men's/);
  });

  it("knows every club's full name and feed", () => {
    expect(new Set(TEAMS.map((t) => t.slug)).size).toBe(TEAMS.length);
    expect(TEAMS.find((t) => t.id === "brighton")?.slug).toBe("brighton-and-hove-albion");
  });

  it("never writes the child's name into config.yaml", () => {
    expect(load(form({ name: "Zebedee" })).text).not.toContain("Zebedee");
  });

  it("says what's wrong in a sentence", () => {
    expect(childErrors(form())).toEqual([]);
    expect(childErrors(form({ age: 3 }))).toEqual(["Choose an age from 5 to 12."]);
    expect(childErrors(form({ football: false, interests: [] }))).toEqual(["Tick at least one thing your child likes."]);
    expect(childErrors(form({ title: "x".repeat(41) }))).toHaveLength(1);
    expect(childErrors(form({ name: " Mary-Jo O'Neil " }))).toEqual([]);
    expect(childErrors(form({ name: "<b>" }))).toEqual(["A first name can have letters, spaces, hyphens and apostrophes."]);
    expect(childErrors(form({ name: "x".repeat(21) }))).toEqual(["A first name can be up to 20 letters."]);
  });
});
