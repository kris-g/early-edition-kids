# The parent dashboard

A React PWA served by the server at `/dashboard/`, behind Authelia. It shows what was read, lets a parent hide or add stories, and chooses which AI model writes the paper.

Each screenshot below has numbered callouts with a key on its right. They show sample data at laptop width in the light theme. Click an image to see it full size.

On a laptop the sidebar has Today, then three groups: **Reading** (Reading, Calendar, Share), **The paper** (Add a story, Topics, Sport, AI) and **Set-up** (Devices, Server). On a phone, Today, Reading and Calendar are tabs along the bottom, and the rest are under **More**, in the same groups.

## Today

Everything at a glance: the reading streak, stories per day, this month's calendar, AI cost and today's paper. On a phone, Today is a shorter page with the streak, today's paper and its stories.

![Today page with numbered callouts](images/dashboard/overview.png)

## Reading

How much gets read and which topics, over 14 days, 30 days or 12 weeks. **Not too fast** sets how quickly this child can read a story and have it count (Any, ¼, ½ or ¾ of its expected time), and says how many stories were read too fast in the range. Such a story is marked Read too fast on the Day screen, in story lists and on the story page.

![Reading page with numbered callouts](images/dashboard/reading.png)

## Calendar

A month of reading, day by day. Tap a day to see its stories, and, on a day the Sport page was opened, the time on it and on each page or match. **Back issues**, linked under the month, lists the same papers newest first.

![Calendar page with numbered callouts](images/dashboard/calendar.png)

## Add a story

Search the last 30 days of news from the paper's sources, or paste a link, and add the story to today's paper or tomorrow's. It is rewritten and safety-checked first.

![Add a story page with numbered callouts](images/dashboard/find.png)

## Topics

Turn a topic on or off, or pin it so the paper has a story from it whenever there is a suitable one. Details shows a topic's weight and how much of it gets read.

![Topics page with numbered callouts](images/dashboard/topics.png)

## A story

Each story opens beside the paper it came in. Numbers checked against the source article are marked in green and the word to know in orange; press a mark to see its note.

![Story page with numbered callouts](images/dashboard/story.png)

## AI

Which model writes and which checks, what each costs, and how the month's spend compares with the limit.

![AI page with numbered callouts](images/dashboard/ai.png)

## Pages without a screenshot here

- **Devices:** the addresses and steps for putting the paper on a Kindle or a tablet (an iPad or an Android tablet), and the child's first name: it finishes the line under the masthead, "The news, written for Sam", and is the share cards' starting name. It is never sent to the AI.
- **Server:** the server's version, what it runs on, how long it has been running and, when a child has the Sport page, its last fetch from the football feeds; then the daily runs that made the recent papers.
- **Sport:** whether this child has the Sport page, how much of today's paper to read before it opens, today's progress, and the last 7 days' time on Sport. [sports-page.md](sports-page.md) has the rules.
- **Share:** six picture cards (streak, today, the week, milestone, words learned, ask me about) to send to family. They count only stories read properly: one read too fast is left out, without saying so. They are drawn in the browser; [CONTRACT.md](CONTRACT.md#share-cards-added-14-november-2026) has the rules.

## Remaking the screenshots

Run the dashboard against its mock data (`.claude/launch.json` has `early-edition-kids-web-mock`, on port 5173). [`tools/capture-dashboard.mjs`](tools/capture-dashboard.mjs) captures the seven pages in headless Chrome at 1440 px wide, 2x scale and the light theme. It pins Science, turns Weather off and opens Football's Details on Topics, and opens a number check on story 1711. [`tools/annotate.mjs`](tools/annotate.mjs) then draws the callouts and keys:

```sh
node docs/tools/capture-dashboard.mjs http://localhost:5173/dashboard/ /path/to/captures
node docs/tools/annotate.mjs /path/to/captures
```

It writes the annotated images into `docs/images/dashboard/`. The callout positions are in `annotate.mjs`, in CSS pixels, so they need updating when a page's layout changes. Restart the mock first if you have changed topics in it.
