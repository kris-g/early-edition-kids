# Early Edition Kids

A daily newspaper for your child's Kindle. Each morning it picks about six stories from kids' and UK news, rewrites them for an 8-year-old with AI, checks them for safety, and puts them on the Kindle. A dashboard shows you what was read, and tomorrow's paper follows what they liked.

See it in action on [the project's website](https://kris-g.github.io/early-edition-kids/), with a short film of the paper on an iPad.

| Front page | Today's paper | End of a story | Back issues |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/kindle/front-page.png" width="200" alt="Kindle front page"> | <img src="docs/images/kindle/todays-paper.png" width="200" alt="Today's paper"> | <img src="docs/images/kindle/story-finished.png" width="200" alt="End of a story"> | <img src="docs/images/kindle/back-issues.png" width="200" alt="Back issues"> |

> [!IMPORTANT]
> **This is an AI-assisted project.** Most of the code and docs were written by Claude, directed and tested by a person on a real Kindle. The stories are written by an AI model and checked by a second one ([how well that works](docs/model-comparison.md)). It runs every morning for one family: treat it as a starting point, and read the code before you rely on it.

## Getting started

You need:

- **A Kindle with [KOReader](https://koreader.rocks/),** which means a jailbroken Kindle, on your home Wi-Fi.
- **A Mac, Windows or Linux computer** on the same Wi-Fi, that is on in the morning.
- **An AI key, once you want real stories:** an [Anthropic API key](https://platform.claude.com/settings/keys) or an [OpenRouter key](https://openrouter.ai/settings/keys). The app's settings window has a Get a key button for each. A paper costs about $0.35 with Claude Opus, so about $10 a month, and cheaper models can be chosen on the dashboard. You can try it without one.

### 1. Install the app

Download the app for your computer from the [latest release](https://github.com/kris-g/early-edition-kids/releases/latest):

| Computer | File |
|---|---|
| Mac with Apple silicon (M1 or later) | `Early-Edition-Kids-<version>-mac-arm64.dmg` |
| Mac with an Intel processor | `Early-Edition-Kids-<version>-mac-x64.dmg` |
| Windows | `Early-Edition-Kids-<version>-win-x64.exe` |
| Linux | the `.AppImage` for your processor (x86_64 or arm64) |

The app isn't code-signed yet, so the first time you open it your computer warns you:

- **Mac:** drag it to Applications and open it. When macOS says it can't be opened, go to **System Settings → Privacy & Security** and click **Open Anyway**.
- **Windows:** when SmartScreen says "Windows protected your PC", click **More info**, then **Run anyway**.
- **Linux:** make the file executable (`chmod +x`), then run it.

The welcome window asks which AI service to use, Anthropic or OpenRouter, for a key from it, and for the time to make the paper each morning. Then it asks your child's first name (optional, never sent to the AI), age, what they like reading about and which football team they support, if any. Its **Get a key** button opens the page where you make one. Leave the key empty to try it with practice stories. Click **Start Early Edition Kids**: today's paper is made straight away. The next step shows the Kindle's address, or a QR code for a tablet, and says **Connected** once your child's reader has fetched the paper. **Allow** it if your computer asks whether the app may accept incoming network connections: that is how the Kindle reaches it. You can skip this step and come back to it from the dashboard's **Devices** page.

The app lives in the menu bar (Mac) or the system tray (Windows, Linux). Its menu opens the dashboard and the settings, and shows the Kindle's address.

| The welcome window | The app's menu | The dashboard |
|:---:|:---:|:---:|
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/desktop/welcome-dark.png"><img src="docs/images/desktop/welcome-light.png" width="210" alt="The welcome window: pick Anthropic or OpenRouter, paste a key or leave it empty for practice stories"></picture> | <img src="docs/images/desktop/menu.png" width="230" alt="The menu bar menu: open the dashboard, the Kindle's address, make today's paper now, settings"> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/desktop/dashboard-dark.png"><img src="docs/images/desktop/dashboard-light.png" width="360" alt="The dashboard's Today page with the reading streak, stories per day and the AI cost"></picture> |

### 2. Set up the Kindle

The welcome window's second step walks you through this, and the dashboard's **Devices** page has the same steps.

1. Download `earlyeditionkids.koplugin-<version>.zip` from the same release and unzip it.
2. Connect the Kindle by USB, copy the `earlyeditionkids.koplugin` folder to `koreader/plugins/`, and restart KOReader.
3. Open **Tools → Early Edition settings → Server address** and type the **Kindle address** from the app's menu, such as `http://192.168.1.50:8080`. **Save and check** fetches today's paper.

Leave the Kindle in KOReader overnight: plugins only run while KOReader is open. The Kindle can't wake itself, so it fetches the paper a few seconds after it's picked up in the morning. [`plugin/README.md`](plugin/README.md) has the recommended KOReader settings.

### 3. Make it your child's paper

- **The dashboard** shows what was read, and lets you hide or add stories, pick topics and choose the AI model. [The dashboard tour](docs/dashboard.md) shows each page.
- **Age, interests and news sources** are in a settings file, which starts as an example for an 8-year-old football fan in the UK. Choose **Edit the paper's settings file…** from the app's menu. [Settings](docs/settings.md) explains each setting, including papers for [more than one child](docs/settings.md#more-than-one-child).
- **A tablet**, an iPad or an Android one, can read the same paper, with photos and colour: the dashboard's **Devices** page has a QR code. See [Reading on a tablet](docs/ipad.md).

Everything runs on London time and the feeds are British, so it suits a UK reader best.

## Other ways to run it

- **[Docker](docs/docker.md),** on a home server, NAS or Raspberry Pi, so the paper doesn't depend on your desktop being on.
- **[Kubernetes](deploy/README.md),** if you already run a cluster.
- **[From source](CONTRIBUTING.md),** to work on the code.

## How it fits together

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture/system-dark.svg">
  <img src="docs/images/architecture/system-light.svg" alt="How Early Edition Kids fits together: feeds and AI models into the server on a home machine, out to a Kindle or a tablet and the parent's phone">
</picture>

More in [the docs](docs/README.md): [the Kindle screens](docs/kindle.md), [the parent dashboard](docs/dashboard.md), [architecture](docs/architecture.md) and [the model comparison](docs/model-comparison.md).

## Licence

The code is under the [MIT licence](LICENSE).

- **Masthead font:** the plugin bundles Playfair Display, which is under the SIL Open Font License ([`OFL.txt`](plugin/earlyeditionkids.koplugin/fonts/OFL.txt)).
- **News content:** the test fixtures in `server/tests/fixtures/` are saved copies of public RSS feeds, and `reports/` quotes short excerpts from news articles. That content belongs to its publishers and isn't covered by the MIT licence.
