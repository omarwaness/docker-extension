# Open Canvas

<img src="logo.svg" alt="Open Canvas logo" width="96">


Open Canvas is a Docker Desktop extension that shows your Compose projects and containers as a canvas and lets you manage them
without leaving Docker Desktop: start and stop projects, edit compose files, add services, read logs and metrics,
change environment variables and browse databases.

## Features

- **Projects:** Compose projects, Dev Containers, Testcontainers and standalone containers are found
  automatically and grouped into projects. Projects that aren't running stay listed so you can start them again.
  You can search projects by name, container or image.
- **Canvas:** each project's services are drawn as a graph, joined by their `depends_on` links. Each node shows
  the image, published ports, and volumes with their sizes. Node positions are remembered.
- **Project actions:** up, start, stop, restart, down, "pull & recreate" and delete (optionally with volumes).
- **Compose file editor:** view and edit a project's compose files, with changed lines highlighted. Saving is
  refused if the file changed on disk in the meantime, and the previous version is kept as `.bak`. A resolved view
  shows the project as Compose reads it.
- **Pending changes:** services whose compose definition differs from what is running are marked on the canvas,
  and "Deploy changes" applies them with `docker compose up -d`.
- **Run container / Add service:** run an image from your machine or Docker Hub, with ports, env vars, volumes,
  restart policy and command. Or add it as a new service to a compose project; the rest of the file is left as it
  was.
- **Details drawer** for each container:
  - Overview: actions, plus buttons that open Docker Desktop's terminal and container view.
  - Logs: live, with search.
  - Metrics: CPU, memory, network and block I/O.
  - Variables: edit them and the container is recreated with the new values.
  - Networking and Volumes.
  - Database: a viewer for PostgreSQL, MySQL/MariaDB, Redis and MongoDB, with queries and autocomplete.

## Install

```shell
make install-extension
```

or, without `make`:

```shell
docker build -t omarwaness/open-canvas:latest .
docker extension install omarwaness/open-canvas:latest
```

update

```shell
docker build -t awesome-inc/my-own-extension:latest .
docker extension update awesome-inc/my-own-extension:latest
```

After changing the code, rebuild and update in place with `make update-extension`. `docker extension install`
fails if the extension is already installed. To remove it, run
`docker extension rm omarwaness/open-canvas:latest`.

## Project layout

| Path | What it is |
| --- | --- |
| [`ui/`](./ui) | The extension UI: React 18, MUI 6 with Docker's theme, React Flow, Vite. Talks to Docker through the Extensions SDK (`ddClient`). |
| [`backend/`](./backend) | Go (Echo) service in the extension's VM container. It creates containers through the Engine API, so Docker Desktop doesn't label them as belonging to the extension. |
| [`backend/cmd/composefile`](./backend/cmd/composefile) | Small host binary the UI runs to read and safely rewrite compose files on your machine. |
| [`docs/`](./docs) | [Architecture](./docs/ARCHITECTURE.md), [releasing](./docs/RELEASING.md), [troubleshooting](./docs/TROUBLESHOOTING.md), [manual smoke test](./docs/SMOKE_TEST.md) and the original [design plan](./docs/PLAN.md). |
| [`CHANGELOG.md`](./CHANGELOG.md) | What changed in each release. |
| `metadata.json`, `docker-compose.yaml`, `Dockerfile` | Extension packaging. |

## Development

Requirements: Docker Desktop, Node 22+, pnpm 10 (via `corepack enable`) and Go.

### UI with hot reload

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

### Backend

Backend changes need an image rebuild: `make update-extension`. Extension containers are hidden in Docker Desktop
by default; to see them, turn on Settings > Extensions > Show Docker Extensions system containers, or use the
extension's own "Show system containers" switch.

## Tests

```shell
cd ui && pnpm test          # Vitest unit tests for ui/src/model (pnpm test:watch to keep it running)
cd backend && go test ./... # backend and composefile tests
```

Before a release, also go through the [manual smoke test](./docs/SMOKE_TEST.md) in Docker Desktop.
