/**
 * The welcome window's "About your child" page: the paper's name, the child's age, what they like and
 * their football team, written into config.yaml (a copy of config.example.yaml) before the first paper.
 *
 * Only the first run does this: it rewrites the topics and feeds, which a parent may have changed by
 * hand later. The child's first name is not written here: config.yaml holds nothing that identifies
 * them (docs/DESIGN.md 6). main.ts sends it to the server's database instead.
 */

import { isMap, isSeq, parseDocument, type Document, type YAMLMap } from "yaml";
import { INTERESTS, TEAMS, type ChildForm } from "./childOptions.js";

export { childErrors, INTERESTS, TEAMS, type ChildForm } from "./childOptions.js";

const WOMENS_PATTERNS = ["\\bwom[ae]n.?s\\b", "\\bWSL\\b", "Lionesses", "\\bgirls\\b"];
/** The example's team topic and the rivals it lists for it. */
const EXAMPLE_TEAM_TOPIC = "Liverpool FC";
const EXAMPLE_NATION_TOPIC = "England";
const LIVERPOOL_RIVALS = ["Arsenal", "Manchester United", "Manchester City", "Real Madrid", "Barcelona"];

const nameOf = (item: unknown) => (isMap(item) ? String((item as YAMLMap).get("name") ?? "") : "");
const hintOf = (item: unknown) => (isMap(item) ? (item as YAMLMap).get("topic_hint") : null);

/** config.yaml text with the page's answers in it. Throws if the text isn't the example's shape. */
export function applyChild(yamlText: string, form: ChildForm): string {
  const doc = parseDocument(yamlText);
  const topics = doc.get("topics");
  const feeds = doc.get("feeds");
  if (!isSeq(topics) || !isSeq(feeds)) throw new Error("config.yaml has no topics or feeds list");

  doc.set("title", form.title.trim() || "Early Edition");
  doc.set("child_age", form.age);

  const club = form.football && form.team ? TEAMS.find((t) => t.id === form.team) ?? null : null;
  const nation = form.football ? form.nation : null;
  const short = club ? (club.id === "liverpool" ? "Liverpool" : club.topic) : null;
  const rivals = club?.id === "liverpool" ? LIVERPOOL_RIVALS : [];
  const mens = form.mensOnly ? "men's " : "";

  // Topics: the team and the nation take over the example's Liverpool FC and England entries.
  for (const item of topics.items) {
    if (!isMap(item)) continue;
    const name = nameOf(item);
    if (name === EXAMPLE_TEAM_TOPIC && club) {
      item.set("name", club.topic);
      item.set("description", `${club.name}'s matches, goals and players.`);
      item.set(
        "notes",
        `The reader's team. Aim for one ${short} story a day when there is a suitable one: results, goals, players, the next match. ` +
          "Stay on the football: no transfer gossip, contract rows or refereeing arguments. A manager change is fine as plain news.",
      );
    } else if (name === EXAMPLE_NATION_TOPIC && nation) {
      item.set("name", nation);
      item.set("description", `The ${nation} ${mens}team: matches, the squad and records.`);
      item.set("notes", `${nation} ${mens}national team: matches, goals, records, the squad and the manager.${form.mensOnly ? " Men's football only." : ""}`);
    } else if (name === "Football" && form.football) {
      const others = short ? `Club football other than ${short}` : "Club football";
      const own = nation ? ` (${nation} has its own topic)` : "";
      const rivalry = rivals.length
        ? ` After ${short}, the clubs the reader cares about are the rivals ${rivals.slice(0, -1).join(", ")} and ${rivals.at(-1)}: prefer their stories over other clubs (including when they lose or change manager), but never above a suitable ${short} story.`
        : "";
      item.set("description", short ? `Club football beyond ${short}.` : "Club football: matches, goals and players.");
      item.set("notes", `${others}${own}.${rivalry}`);
    }
  }
  const keep = new Set<string>(form.interests.filter((i) => (INTERESTS as readonly string[]).includes(i)));
  if (form.football) {
    keep.add("Football");
    if (club) keep.add(club.topic);
    if (nation) keep.add(nation);
  }
  topics.items = topics.items.filter((item) => keep.has(nameOf(item)));

  // Feeds: the team's and the nation's BBC feeds, and none for a topic that's gone.
  for (const item of feeds.items) {
    if (!isMap(item)) continue;
    if (hintOf(item) === EXAMPLE_TEAM_TOPIC && club) {
      item.set("name", `BBC Sport ${club.topic.replace(/ FC$/, "")}`);
      item.set("url", `https://feeds.bbci.co.uk/sport/football/teams/${club.slug}/rss.xml`);
      item.set("topic_hint", club.topic);
    } else if (hintOf(item) === EXAMPLE_NATION_TOPIC && nation) {
      item.set("name", `BBC Sport ${nation}`);
      item.set("url", `https://feeds.bbci.co.uk/sport/football/teams/${nation.toLowerCase()}/rss.xml`);
      item.set("topic_hint", nation);
    }
    if (!form.mensOnly) dropWomensPatterns(item);
  }
  feeds.items = feeds.items.filter((item) => {
    const hint = hintOf(item);
    return hint === null || hint === undefined || hint === "" || keep.has(String(hint));
  });

  // Football settings.
  if (club) doc.set("favourite_team", club.name);
  else doc.delete("favourite_team");
  doc.set("rival_clubs", doc.createNode(rivals));
  doc.set("favourite_players", doc.createNode([]));
  doc.set("mens_football_only", form.football && form.mensOnly);
  setSports(doc, form.football && form.sportPage);

  return doc.toString({ lineWidth: 0 });
}

function dropWomensPatterns(feed: YAMLMap) {
  const patterns = feed.get("exclude_title_patterns");
  if (isSeq(patterns)) patterns.items = patterns.items.filter((p) => !WOMENS_PATTERNS.includes(String((p as { value?: unknown }).value ?? p)));
}

function setSports(doc: Document, enabled: boolean) {
  const sports = doc.get("sports");
  if (isMap(sports)) sports.set("enabled", enabled);
  else if (enabled) doc.set("sports", doc.createNode({ enabled: true }));
}
