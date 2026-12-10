/** What the welcome window's "About your child" page offers, and its checks. No YAML here: the window's script uses it too. */

/** The non-football topics in the example, as the page offers them. */
export const INTERESTS = ["Science", "Space", "Animals and nature", "Games and tech", "Weather", "Weird but true"] as const;

export interface Team {
  id: string;
  /** The club's full name, as server/src/sports/clubs.ts knows it, for `favourite_team` and the Sport page. */
  name: string;
  /** What a child calls it, and the topic's name. */
  topic: string;
  /** The BBC Sport team feed's name: feeds.bbci.co.uk/sport/football/teams/<slug>/rss.xml. */
  slug: string;
}

const team = (id: string, name: string, topic: string, slug = name.toLowerCase().replace(/&/g, "and").replace(/\s+/g, "-")): Team => ({ id, name, topic, slug });

/** Clubs with a BBC Sport team feed (each checked on 10 December 2026), by name. */
export const TEAMS: Team[] = [
  team("arsenal", "Arsenal", "Arsenal"),
  team("aston-villa", "Aston Villa", "Aston Villa"),
  team("bournemouth", "Bournemouth", "Bournemouth", "afc-bournemouth"),
  team("brentford", "Brentford", "Brentford"),
  team("brighton", "Brighton & Hove Albion", "Brighton"),
  team("burnley", "Burnley", "Burnley"),
  team("celtic", "Celtic", "Celtic"),
  team("chelsea", "Chelsea", "Chelsea"),
  team("coventry", "Coventry City", "Coventry"),
  team("crystal-palace", "Crystal Palace", "Crystal Palace"),
  team("everton", "Everton", "Everton"),
  team("fulham", "Fulham", "Fulham"),
  team("hull", "Hull City", "Hull City"),
  team("ipswich", "Ipswich Town", "Ipswich"),
  team("leeds", "Leeds United", "Leeds"),
  team("leicester", "Leicester City", "Leicester"),
  team("liverpool", "Liverpool", "Liverpool FC"),
  team("man-city", "Manchester City", "Man City"),
  team("man-utd", "Manchester United", "Man United"),
  team("middlesbrough", "Middlesbrough", "Middlesbrough"),
  team("newcastle", "Newcastle United", "Newcastle"),
  team("norwich", "Norwich City", "Norwich"),
  team("nottm-forest", "Nottingham Forest", "Nottingham Forest"),
  team("rangers", "Rangers", "Rangers"),
  team("sheffield-utd", "Sheffield United", "Sheffield United"),
  team("southampton", "Southampton", "Southampton"),
  team("sunderland", "Sunderland", "Sunderland"),
  team("spurs", "Tottenham Hotspur", "Spurs"),
  team("west-ham", "West Ham United", "West Ham"),
  team("wolves", "Wolverhampton Wanderers", "Wolves"),
  team("wrexham", "Wrexham", "Wrexham"),
];

export const NATIONS = ["England", "Scotland", "Wales"] as const;
export type Nation = (typeof NATIONS)[number];

export interface ChildForm {
  /**
   * The child's first name, or "": the masthead's line on the Kindle and iPad and the share cards'
   * starting name. It goes to the server's database (PUT /admin/reader-name), never into config.yaml
   * and never to the AI.
   */
  name: string;
  /** The paper's name, on the iPad's masthead. */
  title: string;
  age: number;
  /** Some of INTERESTS. */
  interests: string[];
  football: boolean;
  /** A TEAMS id, or null for no club. */
  team: string | null;
  nation: Nation | null;
  /** Leave out women's and girls' football. */
  mensOnly: boolean;
  /** The Sport page: the league table, results and fixtures. */
  sportPage: boolean;
}

export const MIN_AGE = 5;
export const MAX_AGE = 12;
const MAX_TITLE = 40;
/** As the server's readername.ts. */
const MAX_NAME = 20;

/** What's wrong with the page, as sentences for the parent; empty when it will do. */
export function childErrors(form: ChildForm): string[] {
  const errors: string[] = [];
  const name = form.name.replace(/\s+/g, " ").trim();
  if (name.length > MAX_NAME) errors.push(`A first name can be up to ${MAX_NAME} letters.`);
  else if (name && !/^\p{L}[\p{L}\p{M} '’.-]*$/u.test(name)) errors.push("A first name can have letters, spaces, hyphens and apostrophes.");
  if (form.title.trim().length > MAX_TITLE) errors.push(`The paper's name can be up to ${MAX_TITLE} characters.`);
  if (!Number.isInteger(form.age) || form.age < MIN_AGE || form.age > MAX_AGE) errors.push(`Choose an age from ${MIN_AGE} to ${MAX_AGE}.`);
  if (!form.football && form.interests.filter((i) => (INTERESTS as readonly string[]).includes(i)).length === 0) {
    errors.push("Tick at least one thing your child likes.");
  }
  if (form.football && form.team !== null && !TEAMS.some((t) => t.id === form.team)) errors.push("Choose a team from the list.");
  return errors;
}
