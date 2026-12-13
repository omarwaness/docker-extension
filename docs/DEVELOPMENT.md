# Development

How to build Open Canvas from source, work on it and run the tests. To install the published extension, see the
[README](../README.md#install).

## Project layout

| Path | What it is |
| --- | --- |
| [`ui/`](../ui) | The extension UI: React 18, MUI 6 with Docker's theme, React Flow, Vite. Talks to Docker through the Extensions SDK (`ddClient`). |
| [`backend/`](../backend) | Go (Echo) service in the extension's VM container. It creates containers through the Engine API, so Docker Desktop doesn't label them as belonging to the extension. |
| [`backend/cmd/composefile`](../backend/cmd/composefile) | Small host binary the UI runs to read and safely rewrite compose files on your machine. |
| [`docs/`](.) | [Architecture](./ARCHITECTURE.md), [releasing](./RELEASING.md), [troubleshooting](./TROUBLESHOOTING.md), [manual smoke test](./SMOKE_TEST.md) and the original [design plan](./PLAN.md). |
| [`CHANGELOG.md`](../CHANGELOG.md) | What changed in each release. |
| `metadata.json`, `docker-compose.yaml`, `Dockerfile` | Extension packaging. |

## Requirements

Docker Desktop, Node 22+, pnpm 10 (via `corepack enable`) and Go.

## Build and install from source

```shell
make install-extension
```

or, without `make`:

```shell
docker build -t omarwaness/open-canvas:latest .
docker extension install omarwaness/open-canvas:latest
```

`docker extension install` fails if the extension is already installed. After changing the code, rebuild and
update in place:

```shell
make update-extension
```

or, without `make`:

```shell
docker build -t omarwaness/open-canvas:latest .
docker extension update omarwaness/open-canvas:latest
```

To remove it, run `docker extension rm omarwaness/open-canvas:latest`.

## UI with hot reload

```shell
cd ui
pnpm install
pnpm run dev
```

In another terminal, point Docker Desktop at the dev server, and optionally open Chrome DevTools when the tab opens:

```shell
docker extension dev ui-source omarwaness/open-canvas:latest http://localhost:3000
docker extension dev debug omarwaness/open-canvas:latest
```

When you're done, stopping the dev server isn't enough: Docker Desktop keeps loading `localhost:3000` and shows a
blank page. Switch back to the built UI with:

```shell
docker extension dev reset omarwaness/open-canvas:latest
make update-extension
```

Then close and reopen the Docker Desktop dashboard.

## Backend

Backend changes need an image rebuild: `make update-extension`. Extension containers are hidden in Docker Desktop
by default; to see them, turn on Settings > Extensions > Show Docker Extensions system containers, or use the
extension's own "Show system containers" switch.

## Tests

```shell
cd ui && pnpm test          # Vitest unit tests for ui/src/model (pnpm test:watch to keep it running)
cd backend && go test ./... # backend and composefile tests
```

Before a release, also go through the [manual smoke test](./SMOKE_TEST.md) in Docker Desktop.
