/** logs/server.log: what the server prints, kept for Show logs. One older file is kept as server.log.1. */

import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";

const MAX_BYTES = 2 * 1024 * 1024;

export class LogFile {
  constructor(readonly file: string) {
    mkdirSync(path.dirname(file), { recursive: true });
  }

  append(text: string): void {
    try {
      if (existsSync(this.file) && statSync(this.file).size > MAX_BYTES) renameSync(this.file, `${this.file}.1`);
      appendFileSync(this.file, text);
    } catch {
      // A log that cannot be written must never stop the paper.
    }
  }

  line(text: string): void {
    this.append(`${new Date().toISOString()} [app] ${text}\n`);
  }
}

/**
 * The plain sentence for the menu when the server stopped, from the end of what it printed: the
 * "cannot listen" line, or an uncaught error's first line (a stack trace follows it).
 */
export function friendlyError(output: string, ports: { kindlePort: number; dashboardPort: number }): string {
  const lines = output.split("\n").map((l) => l.trim()).filter(Boolean);
  const inUse = lines.map((l) => /EADDRINUSE.*?:(\d+)/.exec(l)).findLast(Boolean);
  if (inUse) {
    const port = Number(inUse[1]);
    const which = port === ports.dashboardPort ? "dashboard" : "Kindle";
    return `Port ${port} (the ${which} port) is in use by another program. Choose another in Settings.`;
  }
  if (lines.some((l) => /EACCES/.test(l))) return "The server was not allowed to open its port. Choose another in Settings.";
  const error = lines.findLast((l) => /^(\w*Error|cannot listen):/.test(l));
  if (error) {
    const message = error.replace(/^\w*Error:\s*/, "");
    return error.startsWith("ConfigError") ? `The paper settings file has a problem: ${message}` : message;
  }
  return "The server stopped. Show logs has the details.";
}
