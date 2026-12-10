# Running it with Docker

The [desktop app](../README.md#getting-started) is the simplest way to run Early Edition Kids. Use Docker instead if you have a computer that is always on, such as a home server, a NAS or a Raspberry Pi 4 or 5, and you'd rather the paper didn't depend on your desktop being awake. The image runs on amd64 and arm64.

## Run the server

```bash
docker run -d --name early-edition-kids --restart unless-stopped \
  -p 8080:8080 -p 8081:8081 \
  -v early-edition-kids:/data \
  -e LLM_API_KEY=sk-ant-... \
  -e GENERATE_AT=05:30 \
  -e DASHBOARD_PASSWORD=choose-a-long-password \
  ghcr.io/kris-g/early-edition-kids:latest
```

- **`GENERATE_AT`** makes the paper every morning at that time, London time. If the server starts later in the day and there's no paper yet, it makes one straight away.
- **Port 8080** is for the Kindle and the tablet reader, so it's open to your network.
- **Port 8081** is the parent dashboard, at <http://localhost:8081/dashboard/>, or the same port on the computer's address from your phone. **`DASHBOARD_PASSWORD`** makes it ask for that password, and keeps you signed in for 30 days (add `-e DASHBOARD_USER=...` to ask for a user name too). It is plain HTTP, so keep it on your home network, or put an HTTPS proxy in front to use it from outside.
- **Without `DASHBOARD_PASSWORD`** the dashboard has no login at all. Then use `-p 127.0.0.1:8081:8081` so it only opens on the computer itself, or put it behind a proxy that asks for a login, such as Authelia or Tailscale.
- **Data** (issues, reading history, settings) lives in the `early-edition-kids` Docker volume.
- **OpenRouter:** use `-e OPENROUTER_API_KEY=...` instead of, or as well as, `LLM_API_KEY`.
- **To try it with no key at all,** use `-e LLM_BASE_URL=stub` instead of `LLM_API_KEY`. The stories are placeholder text under the real headlines.

`docker logs early-edition-kids` should then show a line like `schedule: issue for 2026-11-16: created`. Then [set up the Kindle](../README.md#2-set-up-the-kindle) with this computer's address, such as `http://192.168.1.50:8080`.

## Make it your child's paper

The built-in settings are an example, for an 8-year-old football fan in the UK. Copy [`server/config.example.yaml`](../server/config.example.yaml), change the age, topics, favourite team and players, and feeds. Then run the command again with `-v "$PWD/config.yaml:/config/config.yaml:ro"` added. [Settings](settings.md) explains each setting in the file.

## More than one child

Add a `profiles:` list to the config (there is a commented-out example at the end of `config.example.yaml`). Each child gets their own paper, reading history and dashboard; anything not set in a profile comes from the rest of the file. List the child who already uses it first: they keep the existing paper and Kindle address. Each other child's Kindle uses the same address with `/p/<id>` added, such as `http://192.168.1.50:8080/p/younger`, and the dashboard gets a switcher at the top. [Settings](settings.md#more-than-one-child) has the details, including what each child's paper costs. This works the same in the desktop app.

## The tablet reader's address

The dashboard's **Devices** page shows the tablet reader's address and a QR code. If that address doesn't open on the tablet, set `-e KINDLE_BASE_URL=http://192.168.1.50:8080` (the address the Kindle uses) and restart the server. [Reading on an iPad](ipad.md) walks through it.

## Kubernetes

If you already run a cluster, [`deploy/README.md`](../deploy/README.md) has example manifests: a Deployment, a CronJob for the morning run, an HTTPS ingress for the dashboard behind Authelia, and nightly backups. It's how the author runs it, on k3s.
