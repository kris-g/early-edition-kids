/** The welcome window's second step, "Set up a Kindle or iPad": what it shows, kept apart from Electron so it can be tested. */

/** The iPad reader's address, from the Kindle's (the same port: CONTRACT.md "iPad reader"). */
export const readerAddressOf = (kindleAddress: string) => `${kindleAddress.replace(/\/+$/, "")}/read/`;

/** `seen_at` from the server's GET /admin/seen, or null for anything else. */
export function parseSeen(body: unknown): string | null {
  const v = (body as { seen_at?: unknown } | null)?.seen_at;
  return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null;
}

/** "Connected: a Kindle or tablet fetched the paper at 06:42." once one has, in London time like the rest of the app. */
export function connectedText(seenAt: string | null): string | null {
  if (!seenAt) return null;
  const time = new Date(seenAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  return `Connected: a Kindle or tablet fetched the paper at ${time}.`;
}
