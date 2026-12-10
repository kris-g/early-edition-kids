/**
 * The child's first name, if the parent gave one (CONTRACT.md "Reader name"): it finishes the
 * masthead's line, "The news, written for Sam", on the Kindle and the iPad, and is the share cards'
 * starting name. Kept in the child's own database, never in config.yaml, and never sent to the AI:
 * the prompts take age, topic names, weights and favourite players only (DESIGN.md 6).
 */

import type { Database } from "./db.js";

const KEY = "reader_name";
/** The share cards' name box takes 20 too. */
export const MAX_NAME = 20;

export class ReaderNameError extends Error {}

export function readerName(db: Database): string | null {
  const v = db.queryOne("SELECT value FROM settings WHERE key = ?", [KEY])?.value;
  return typeof v === "string" && v ? v : null;
}

/** Set it, or clear it with an empty name. Throws ReaderNameError with a sentence for the parent. */
export function setReaderName(db: Database, body: unknown): string | null {
  const raw = (body as { name?: unknown } | null)?.name;
  if (raw !== null && raw !== undefined && typeof raw !== "string") throw new ReaderNameError("Send the name as text.");
  const name = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!name) {
    db.run("DELETE FROM settings WHERE key = ?", [KEY]);
    return null;
  }
  if (name.length > MAX_NAME) throw new ReaderNameError(`A name can be up to ${MAX_NAME} letters.`);
  if (!/^\p{L}[\p{L}\p{M} '’.-]*$/u.test(name)) throw new ReaderNameError("A name can have letters, spaces, hyphens and apostrophes.");
  db.run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [KEY, name]);
  return name;
}
