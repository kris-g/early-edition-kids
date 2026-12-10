/**
 * Locations of the server's own files. They sit beside src/ in the repo and the container; the
 * desktop app bundles the server into one file and points EARLY_EDITION_KIDS_SERVER_DIR at the
 * folder that holds prompts/, templates/ and package.json.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

export const SERVER_DIR = process.env.EARLY_EDITION_KIDS_SERVER_DIR || fileURLToPath(new URL("../", import.meta.url));
export const PROMPTS_DIR = path.join(SERVER_DIR, "prompts");
export const TEMPLATES_DIR = path.join(SERVER_DIR, "templates");
