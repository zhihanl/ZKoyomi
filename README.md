# ZKoyomi

Simple Calendar + Todo App.

## Development

Requires Docker with Compose. The development environment installs dependencies
in containers; no host Node.js or npm is needed.

```sh
docker compose -f compose.dev.yaml up
```

The app is available at http://localhost:5173 and the seeded Radicale CalDAV
server at http://localhost:5232/. The server exposes `events` (VEVENT) and
`tasks` (VTODO) calendars. Both host ports are bound to localhost. Stop the
services with `docker compose -f compose.dev.yaml down`; add `-v` to remove the
seeded Radicale data and named volumes.

Run checks in the app container:

```sh
docker compose -f compose.dev.yaml exec app npm run check
docker compose -f compose.dev.yaml exec app npm test
docker compose -f compose.dev.yaml exec app npm run lint
```

Run browser tests in the Playwright container:

```sh
docker compose -f compose.dev.yaml --profile test run --rm e2e
```

## Production build

```sh
docker compose up -d --build
```

The app is built with SvelteKit and served in production with `adapter-node` on
http://localhost:3000. The compose service persists application data in
`./data`.
