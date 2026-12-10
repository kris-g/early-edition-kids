// Builds what the app carries into app-resources/: the bundled server, the parent dashboard and
// the iPad reader. electron-builder copies the folder into the app's resources.
//
//   npm run stage                         this computer's platform
//   npm run stage -- --extra darwin-x64   also sharp's native files for another platform, so one
//                                         staging serves both Mac builds (arm64 and x64)
//
// app-resources/
//   server/   dist/server.mjs, prompts/, templates/, config.example.yaml, package.json, node_modules/ (sharp only)
//   web/      the dashboard (web/dist)
//   reader/   the iPad reader (reader/dist)

import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const repo = path.join(desktop, "..");
const out = path.join(desktop, "app-resources");

const args = process.argv.slice(2);
const extra = [];
for (let i = 0; i < args.length; i++) if (args[i] === "--extra") extra.push(...args[++i].split(","));
const skipInstall = args.includes("--no-install");

const run = (cmd, cwd) => {
  console.log(`\n$ ${cmd}   (${path.relative(repo, cwd) || "."})`);
  execSync(cmd, { cwd, stdio: "inherit", env: process.env });
};
const npmCi = (dir) => !skipInstall && run("npm ci --no-audit --no-fund", dir);

// ---- build the three parts ----
for (const part of ["server", "web", "reader"]) npmCi(path.join(repo, part));
run("npm run bundle", path.join(repo, "server"));
run("npm run build", path.join(repo, "web"));
run("npm run build", path.join(repo, "reader"));

// ---- assemble ----
rmSync(out, { recursive: true, force: true });
const server = path.join(out, "server");
mkdirSync(path.join(server, "dist"), { recursive: true });
cpSync(path.join(repo, "server", "dist", "server.mjs"), path.join(server, "dist", "server.mjs"));
for (const dir of ["prompts", "templates"]) cpSync(path.join(repo, "server", dir), path.join(server, dir), { recursive: true });
cpSync(path.join(repo, "server", "config.example.yaml"), path.join(server, "config.example.yaml"));
cpSync(path.join(repo, "web", "dist"), path.join(out, "web"), { recursive: true });
cpSync(path.join(repo, "reader", "dist"), path.join(out, "reader"), { recursive: true });

// sharp is the one package the bundle leaves out: it loads a native library for each platform.
const serverPackage = JSON.parse(readFileSync(path.join(repo, "server", "package.json"), "utf8"));
const sharpPackage = JSON.parse(readFileSync(path.join(repo, "server", "node_modules", "sharp", "package.json"), "utf8"));
const dependencies = { sharp: sharpPackage.version };
for (const platform of extra) {
  for (const name of [`@img/sharp-${platform}`, `@img/sharp-libvips-${platform}`]) {
    const version = sharpPackage.optionalDependencies[name];
    if (version) dependencies[name] = version;
    else if (!name.includes("libvips")) throw new Error(`sharp has no package ${name}`);
  }
}
writeFileSync(
  path.join(server, "package.json"),
  JSON.stringify(
    { name: serverPackage.name, version: serverPackage.version, private: true, type: "module", license: serverPackage.license, dependencies },
    null,
    2,
  ) + "\n",
);
// --force: the extra platforms' packages do not match this computer, which npm would refuse.
run(`npm install --omit=dev --no-audit --no-fund --no-package-lock${extra.length ? " --force" : ""}`, server);

if (!existsSync(path.join(out, "web", "index.html"))) throw new Error("the dashboard build is missing");
if (!existsSync(path.join(out, "reader", "index.html"))) throw new Error("the iPad reader build is missing");
console.log(`\nstaged ${path.relative(repo, out)} (sharp ${sharpPackage.version}${extra.length ? `, also for ${extra.join(", ")}` : ""})`);
