/**
 * Runs the bundled server (dist/server.mjs) in an Electron utility process: Electron's own Node,
 * so nothing else needs installing. Reports when it is up (its /healthz answers), restarts it if
 * it stops on its own, and says in a plain sentence why it could not start.
 */

import { EventEmitter } from "node:events";
import path from "node:path";
import { utilityProcess, type UtilityProcess } from "electron";
import { friendlyError, type LogFile } from "./logFile.js";

export type ServerState =
  | { state: "starting" }
  | { state: "running" }
  | { state: "stopped" }
  | { state: "failed"; message: string };

interface Ports {
  kindlePort: number;
  dashboardPort: number;
}

const RESTART_DELAY_MS = 5_000;
const MAX_RESTARTS = 3;
const RESTART_WINDOW_MS = 10 * 60_000;

export class ServerProcess extends EventEmitter<{ state: [ServerState] }> {
  private child: UtilityProcess | null = null;
  private stopping = false;
  private tail = "";
  private restarts: number[] = [];
  private env: Record<string, string> = {};
  private ports: Ports = { kindlePort: 8080, dashboardPort: 8081 };
  status: ServerState = { state: "stopped" };

  constructor(
    private readonly serverDir: string,
    private readonly log: LogFile,
  ) {
    super();
  }

  private set(status: ServerState) {
    this.status = status;
    this.emit("state", status);
  }

  start(env: Record<string, string>, ports: Ports): void {
    this.env = env;
    this.ports = ports;
    this.stopping = false;
    this.tail = "";
    this.set({ state: "starting" });
    this.log.line(`starting the server (Kindle port ${ports.kindlePort}, dashboard port ${ports.dashboardPort})`);

    const child = utilityProcess.fork(path.join(this.serverDir, "dist", "server.mjs"), [], {
      env: { ...process.env, ...env },
      stdio: "pipe",
      serviceName: "Early Edition Kids server",
      cwd: this.serverDir,
    });
    this.child = child;
    const capture = (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      this.log.append(text);
      this.tail = (this.tail + text).slice(-4000);
    };
    child.stdout?.on("data", capture);
    child.stderr?.on("data", capture);
    child.on("exit", (code) => {
      if (this.child !== child) return;
      this.child = null;
      this.log.line(`the server stopped (exit code ${code})`);
      if (this.stopping) return this.set({ state: "stopped" });
      const wasRunning = this.status.state === "running";
      const message = friendlyError(this.tail, this.ports);
      this.set({ state: "failed", message });
      // A server that ran and then stopped is started again, a few times; one that never came up
      // would only fail the same way, so it waits for Settings or Restart.
      if (wasRunning && this.mayRestart()) setTimeout(() => this.status.state === "failed" && this.start(this.env, this.ports), RESTART_DELAY_MS);
    });
    void this.waitUntilUp(child);
  }

  private mayRestart(): boolean {
    const now = Date.now();
    this.restarts = this.restarts.filter((t) => now - t < RESTART_WINDOW_MS);
    if (this.restarts.length >= MAX_RESTARTS) return false;
    this.restarts.push(now);
    return true;
  }

  private async waitUntilUp(child: UtilityProcess) {
    const url = `http://127.0.0.1:${this.ports.kindlePort}/healthz`;
    for (let i = 0; i < 120 && this.child === child; i++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(1000) });
        if (r.ok) {
          if (this.child === child) this.set({ state: "running" });
          return;
        }
      } catch {
        // not up yet
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  /** Stops the server and waits for it to close its database (it gives a paper in progress 10 seconds). */
  stop(): Promise<void> {
    const child = this.child;
    if (!child) {
      this.set({ state: "stopped" });
      return Promise.resolve();
    }
    this.stopping = true;
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        child.kill();
        resolve();
      }, 12_000);
      child.once("exit", done);
      // SIGTERM on macOS and Linux, so the server's own shutdown runs; Windows ends it at once.
      child.kill();
    });
  }

  async restart(env: Record<string, string>, ports: Ports): Promise<void> {
    await this.stop();
    this.restarts = [];
    this.start(env, ports);
  }
}
