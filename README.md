# ZKoyomi

Simple Calendar + Todo App.

## Development

Requires Docker with Compose and [Just](https://just.systems/). Dependencies
and checks run in containers; no host Node.js or npm is needed.

```sh
just dev
```

Open http://localhost:5173. A seeded Radicale CalDAV server runs at
http://localhost:5232/. Stop services with `just dev-down` (keeps data).
Run checks with `just validate`.

## Self-hosting

Requires Docker with Compose and an **authenticated HTTPS reverse proxy**.
There is no built-in login; protect the entire app, including API routes.

Copy the [self-hosting examples](./examples/self-hosting/) into a deployment
directory:

```sh
mkdir -p ~/zkoyomi
cp examples/self-hosting/compose.yaml ~/zkoyomi/compose.yaml
cp examples/self-hosting/.env.example ~/zkoyomi/.env
cd ~/zkoyomi
```

Set `ORIGIN` in `.env` to your public HTTPS URL, then start:

```sh
docker compose pull
docker compose up -d
```

Point your authenticated reverse proxy at `http://127.0.0.1:3000`. Open your
public URL and add connections in **Settings -> Sources**. Back up the data
volume; it contains connection credentials. See the
[self-hosting guide](./docs/self-hosting.md) for configuration and upgrades.

## Documentation

- [Development, testing, and repository layout](./docs/development.md)
- [Self-hosting and production builds](./docs/self-hosting.md)
- [Calendar source configuration](./docs/calendar-sources.md)
- [Google Calendar OAuth](./docs/google-calendar.md)
- [Entry editor and settings](./docs/user-guide.md)
- [Calendar API](./docs/api.md)
- [Changelog, archiving, and releases](./docs/releases.md)
- [Changelog](./CHANGELOG.md)
