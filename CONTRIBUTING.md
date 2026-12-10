# Working on Early Edition Kids

The spec is [`docs/DESIGN.md`](docs/DESIGN.md), and [`docs/CONTRACT.md`](docs/CONTRACT.md) pins the interfaces the parts share. Each part has its own README for running it from source and for its tests.

## Layout

| Path | What it is |
|---|---|
| [`server/`](server/README.md) | Node.js + TypeScript (Express) server: feeds, selection, rewriting, checking, SQLite, the Kindle API and the dashboard API. `server/Dockerfile` builds the image from the repo root and includes the built `web/` and `reader/` apps. |
| [`web/`](web/README.md) | The parent dashboard: a React PWA served by the server at `/dashboard/`. Runs against a mock API for development. |
| [`reader/`](reader/README.md) | The child's tablet reader (iPad or Android, still called the iPad reader in the code): a home-screen web app served on the Kindle port at `/read/`. |
| [`plugin/`](plugin/README.md) | `earlyeditionkids.koplugin`, the KOReader plugin for the Kindle, with its tests and the KOReader emulator. |
| [`desktop/`](desktop/README.md) | The desktop app: Electron, running the bundled server, for macOS, Windows and Linux. |
| [`deploy/`](deploy/README.md) | Example Kubernetes manifests (`deploy/k8s/`) and a local multi-arch build script. |
| `site/` | The [promo site](https://kris-g.github.io/early-edition-kids/): plain HTML, published to GitHub Pages by `.github/workflows/site.yml`. |
| [`docs/`](docs/README.md) | Tours with screenshots, architecture diagrams, settings and the model comparison. |
| `reports/` | Raw results of the model comparison runs. |

## Releases

A version tag (`v1.2.3`) runs three workflows:

- `plugin.yml` makes the GitHub Release, with the plugin zip.
- `desktop.yml` adds the desktop installers to it.
- `image.yml` publishes the multi-arch image to `ghcr.io/kris-g/early-edition-kids`.

`.gitlab-ci.yml` builds the same image for the author's private GitLab mirror.
