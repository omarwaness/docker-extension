# Plan: Visual infrastructure extension (Railway-style) in `my-extension/`

> **Historical document.** This is the original design. Managed projects, the backend project store, Git import
> and "Adopt project" were not built, and compose editing works directly on the user's files instead. For how the
> extension works today, see [ARCHITECTURE.md](./ARCHITECTURE.md).

## Context
The user wants their own Docker Desktop extension that works like a Railway-style project canvas:
drag-and-drop services, connections and volumes on a canvas; full container management (actions,
env/ports/volumes editing, logs, terminal, live metrics, database browsing); and deployment
(create services on the canvas, generate compose files, deploy/update, import compose files and Git repos).

Starting point: `d:\Code\docker-extension\my-extension` — the untouched `docker extension init` template
(React 18 + Vite + MUI 6 + `@docker/extension-api-client` 0.4.2, Go Echo v4 backend on `backend.sock`),
already switched to pnpm 10.13.1 and building successfully.

Decisions made with the user:
- Build in **phased milestones**, testable after each.
- **Terminal** = button that opens Docker Desktop's built-in terminal (`ddClient.desktopUI.navigate.viewContainerTerminal(id)`).
  An embedded interactive shell is not possible: `extension.vm.service` is request/response only.
- **Databases**: PostgreSQL, MySQL/MariaDB, Redis, MongoDB.
- **Canvas = projects**: existing compose projects are discovered automatically (via `com.docker.compose.project` label);
  users can create/import new projects; loose containers go in an "Other containers" group.

## Architecture

**Frontend (ui/)** — React Flow canvas + MUI side panel. Talks to Docker in two ways:
- Directly via `ddClient.docker.cli.exec` for simple/streaming things: `ps`, `inspect`, `start/stop/restart/rm`,
  `stats --no-stream --format "{{json .}}"` (polled), `logs -f` (stream option with `onOutput`/`close()`).
- Via the Go backend (`ddClient.extension.vm.service.get/post/put/delete`) for anything needing files,
  long jobs, Git or SQL escaping.

**Backend (backend/)** — Go + Echo v4 (already there). Gets Docker access by mounting the socket:
```yaml
# docker-compose.yaml
services:
  my-extension:
    image: ${DESKTOP_PLUGIN_IMAGE}
    volumes:
      - /var/run/docker.sock.raw:/var/run/docker.sock   # official pattern from Extensions SDK docs
      - projects-data:/data
volumes:
  projects-data:
```
Final Dockerfile stage adds `apk add docker-cli docker-cli-compose git` so the backend can run
`docker compose`, `docker exec` and `git clone`.

**Project store** (backend, in the `projects-data` volume): `/data/projects/<name>/`
- `project.json` — source of truth for managed projects: services (name, image or build context, env, ports,
  volume mounts, depends_on, canvas position), volumes, edges, plus an `extra` map per service holding
  compose keys the UI doesn't edit, so import → export never loses settings.
- `docker-compose.yaml` — generated on every save/deploy.
- `repo/` — Git checkout (Git-imported projects only).

**Project kinds**
- *Managed* (created/imported in the extension): fully editable, deployed by the backend.
- *Discovered* (existing compose projects): graph built from `docker inspect` (env, ports, mounts, networks,
  `com.docker.compose.depends_on` label for edges). Container actions/logs/metrics/DB work immediately;
  editing env/ports/volumes requires **"Adopt project"**, which converts it into a managed project from the inspect data.

**Editing semantics**: containers are immutable, so editing env/ports/volumes changes `project.json`;
the panel shows "Unsaved changes → Deploy" and deploy recreates only the changed services (`docker compose up -d`).

## Frontend structure (ui/src)
```
api/docker.ts        ddClient wrappers: listContainers, inspect, action(start|stop|restart|rm), statsOnce, streamLogs
api/backend.ts       typed wrappers over extension.vm.service (projects CRUD, deploy, jobs, git, db)
model/types.ts       Project, Service, Volume, Edge types
model/compose.ts     projectToCompose / composeToProject / containersToProject (uses `yaml` package)
canvas/Canvas.tsx    React Flow (@xyflow/react): drag, connect (edge = depends_on), drop new service/volume
canvas/ServiceNode.tsx  status dot, image, ports, mini CPU/RAM badge
canvas/VolumeNode.tsx   volume node; service→volume edge = mount (asks for container path)
canvas/layout.ts     auto-layout for discovered projects (@dagrejs/dagre)
projects/ProjectList.tsx  left sidebar: discovered + managed projects, New / Import compose / Import Git
panel/ServicePanel.tsx    right drawer with tabs:
  OverviewTab (start/stop/restart/delete, Open terminal, Inspect), VariablesTab, NetworkingTab (ports),
  VolumesTab, LogsTab (streamed, auto-scroll, search), MetricsTab (CPU/RAM/net sparklines), DatabaseTab
App.tsx              layout: sidebar | canvas | drawer
```

## Backend structure (backend/)
```
main.go        routes (keep existing listen/socket setup and logging middleware)
store.go       project.json read/write, list, delete; writes docker-compose.yaml
jobs.go        long-running jobs (deploy, clone) → job id; GET /jobs/:id returns status + output so far
deploy.go      docker compose -p <name> -f <file> up -d --remove-orphans / down
git.go         git clone --depth 1 [--branch]; detect compose file, else Dockerfile → single build service
db/            postgres.go mysql.go redis.go mongo.go — run client inside DB container via `docker exec`
               (psql --csv, mysql --batch, redis-cli, mongosh --json) using creds from container env
               (POSTGRES_*, MYSQL_*/MARIADB_*, MONGO_INITDB_ROOT_*); sql.go builds escaped SQL for row edits
```
API: `GET/POST /projects`, `GET/PUT/DELETE /projects/:name`, `POST /projects/:name/deploy|down`,
`POST /projects/import-git`, `GET /jobs/:id`, `GET /db/:container/tables`, `GET /db/:container/tables/:t/rows`,
`POST|PUT|DELETE /db/:container/tables/:t/rows` (Redis: keys; Mongo: collections/documents).

## Milestones

**M1 — Canvas + container management (no backend changes)**
- Add deps: `@xyflow/react`, `@dagrejs/dagre`, `yaml`. React Flow 13 needs React ≥18 (we have 18.3);
  upgrade TypeScript 4.9 → 5.x if its types need it.
- ProjectList from `docker ps -a --format json` grouped by compose label; Canvas with ServiceNode + VolumeNode,
  edges from depends_on label, auto-layout; node positions saved in localStorage per project.
- OverviewTab actions + Open terminal / Inspect via `desktopUI.navigate.*`; LogsTab (stream); MetricsTab (poll stats every 3s).
- Read-only Variables/Ports/Volumes tabs from inspect.

**M2 — Managed projects, compose generate/import, deploy**
- Backend: socket mount, data volume, docker CLI/compose in image, store.go, jobs.go, deploy.go.
- Create project; drag "New service" (image picker) / "New volume" onto canvas; connect = depends_on; editable
  Variables/Ports/Volumes tabs; "View compose" dialog showing generated YAML; Deploy button with job log.
- Import compose: file picker (`ddClient.desktopUI.dialog.showOpenDialog` or `<input type=file>`) → composeToProject.
- Adopt discovered project.

**M3 — Git import**
- `POST /projects/import-git {url, branch}` (public HTTPS repos in v1) → clone job → project from compose file or Dockerfile.
- "Redeploy from Git" = pull + `up -d --build`.

**M4 — Database viewer**
- Detect DB type from image name (postgres, mysql, mariadb, redis, mongo). DatabaseTab: table/collection/key list,
  paginated rows grid (MUI table), add/edit/delete row dialogs. Postgres + MySQL first, then Redis, then Mongo.
- Implemented in the frontend only (no `backend/db/`): `ui/src/api/db.ts` runs the DB's own client inside its
  container with `docker exec` (`psql --csv`, `mysql|mariadb --batch`). The client script travels base64-encoded
  through `sh -c` because Docker Desktop shell-splits `cli.exec` args. Done: Postgres + MySQL/MariaDB table list,
  paginated rows, free SQL box (`ui/src/panel/DatabaseTab.tsx`); Redis keys (`api/redis.ts`: Lua + cjson reads,
  redis-cli command box) and MongoDB collections (`api/mongo.ts`: `mongosh --json=relaxed`, JS query box).
  Next: row edit dialogs.

**M5 — Polish**: rename extension (title, image, icon), error toasts (`ddClient.desktopUI.toast`), empty states, tests.

## Known limitations (tell user)
- No embedded interactive terminal (opens Docker Desktop's instead).
- Git-imported projects: bind mounts with relative host paths won't work (files live in the backend's volume,
  the Docker daemon can't see them); named volumes and builds work. Private repos deferred.
- Discovered projects need "Adopt" before editing.

## Verification (per milestone)
- `pnpm run build` in ui/ (tsc + vite) and `go build ./... && go test ./...` in backend/.
- Unit tests: Vitest for `model/compose.ts` round-trip (import sample compose → export → same services);
  Go tests for `db/sql.go` escaping and `git.go` compose detection.
- `docker build -t awesome-inc/my-own-extension:latest .` then `docker extension install` / `update`.
- Manual check in Docker Desktop: run a sample stack (e.g. web + postgres + redis compose) →
  M1: appears as project, actions/logs/metrics/terminal work; M2: create a new project on canvas, deploy,
  edit an env var, redeploy, view compose; M3: import a public repo with a compose file; M4: browse and edit
  Postgres rows, Redis keys, Mongo documents.
- Hot reload during UI work: `pnpm run dev` + `docker extension dev ui-source awesome-inc/my-own-extension:latest http://localhost:3000`.
