# Early Edition Kids desktop app

The whole of Early Edition Kids in one app for macOS, Windows and Linux: no Docker, Node or anything else to install. It lives in the menu bar (macOS) or the system tray (Windows, Linux), runs the server on this computer, and opens the parent dashboard in its own window.

For people setting it up, the [README's getting started](../README.md#getting-started) is the guide. This page is for working on the app.

## How it works

- **The server** is the same code as the Docker image, bundled into one file by `npm run bundle` in `server/` ([server README](../server/README.md#bundle-for-the-desktop-app)). The app runs it in an Electron utility process, so it uses Electron's own Node (24): `node:sqlite` is built in, and `sharp` ships beside the bundle with its native library for each platform.
- **Settings** replace the Docker environment variables. The welcome window (`renderer/settings.html`) asks for the AI keys, the time to make the paper and whether the dashboard opens from a phone. `src/serverEnv.ts` turns them into the same variables the image takes.
- **First run** opens with a short splash (the sunrise mark draws itself), then the settings, then **About your child**: age, the paper's name, what they like and their football team and country. `src/childSetup.ts` writes these into `config.yaml` (still a copy of the example then), swapping in the team's and country's BBC Sport feeds and dropping topics and feeds the child didn't pick. The optional first name is not written there, since `config.yaml` holds nothing that identifies the child: once the server is up, `main.ts` sends it to the child's database (`PUT /admin/reader-name`). Last comes a step to set up a Kindle or iPad: the address, a QR code, and a live "Connected" once a reader fetches the paper (`src/readerStep.ts`, and the server's `GET /admin/seen`). Skipping it, or closing the window, opens the dashboard.
- **Ports:** the Kindle port (8080) listens on the network, for the Kindle and tablets. The dashboard port (8081) listens on `127.0.0.1` unless phone access is on, which needs a password (the server's `DASHBOARD_HOST`).
- **Keys** and the dashboard password are encrypted with the system keychain (Electron's `safeStorage`) before they are written to `settings.json`. On a Linux desktop with no keyring they are only encoded, and `settings.json` is readable only by you.
- **The paper's own settings** (age, topics, feeds) stay in `config.yaml`, which starts as the example. **Edit the paper's settings file…** opens it, and saving it restarts the server.
- **Updates:** once a day the app asks GitHub for the latest release. When there is a newer one, the menu offers to download it. It can't update itself until it is code-signed.

Where things are:

| | macOS | Windows | Linux |
|---|---|---|---|
| Settings, `config.yaml`, papers (`data/`), logs | `~/Library/Application Support/Early Edition Kids/` | `%APPDATA%\Early Edition Kids\` | `~/.config/Early Edition Kids/` |

**Show data folder** in the menu opens it. To back up, quit the app and copy the folder.

## Run it from source

```sh
cd desktop
npm ci
npm run stage    # builds the server bundle, the dashboard and the tablet reader into app-resources/
npm start        # compiles src/ and opens the app
```

`npm run stage` runs `npm ci` in `server/`, `web/` and `reader/` first. Add `-- --no-install` to skip that when they are already installed.

To try it without touching your real settings and papers, point it at another folder:

```sh
EARLY_EDITION_KIDS_USER_DATA=/tmp/eek-try npm start
```

`npm test` runs the tests for the settings, the server's environment, the network address and the update check. `npm run typecheck` checks the types. `npm run icons` remakes `assets/` from the same "E" as the dashboard's icon.

## Build the installers

```sh
npm run dist                                     # this computer's platform
npm run stage -- --extra darwin-x64 && npm run build && npx electron-builder --mac --arm64 --x64
```

The installers land in `release/`. `.github/workflows/desktop.yml` builds all of them for a version tag (`v1.2.3`) and attaches them to that release:

- macOS: `.dmg` for Apple silicon and Intel
- Windows: `.exe`, an installer for one user that needs no admin rights
- Linux: `.AppImage` for x64 and arm64

`--extra` stages sharp's native files for another platform as well, so one staging serves both architectures.

## Unsigned builds

The installers are not code-signed yet, so each system warns about them the first time:

- **macOS:** "Early Edition Kids can't be opened" or "Apple could not verify…". Open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to Early Edition Kids. The app is signed ad hoc (`identity: "-"` in `electron-builder.yml`), which Apple silicon needs to run it at all. It isn't signed with a Developer ID.
- **Windows:** SmartScreen says "Windows protected your PC". Click **More info**, then **Run anyway**.
- **Linux:** make the AppImage executable (`chmod +x`), then run it.

Signing later needs an Apple Developer ID (with notarization) and a Windows code-signing certificate, set up as electron-builder's `CSC_LINK` and `CSC_KEY_PASSWORD` secrets, with `identity` taken out of `electron-builder.yml`. After that, `electron-updater` could install updates itself.

## Files

| Path | What it is |
|---|---|
| `src/main.ts` | The app: tray menu, windows, starting and restarting the server |
| `src/serverProcess.ts` | Runs the bundled server in a utility process and reports its state |
| `src/settings.ts` | `settings.json`: defaults, reading it back, checking the settings window's form |
| `src/serverEnv.ts` | The settings as the server's environment variables |
| `src/network.ts` | This computer's address on the home network, for the Kindle |
| `src/updates.ts` | The check for a newer release |
| `src/logFile.ts` | `logs/server.log`, and the plain sentence shown when the server stops |
| `renderer/` | The welcome and settings window |
| `assets/` | Icons and the "Starting the paper…" page |
| `scripts/stage.mjs` | Builds and assembles `app-resources/` |
| `electron-builder.yml` | Packaging |
