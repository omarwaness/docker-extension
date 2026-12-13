# Architecture

How the extension works today. [PLAN.md](./PLAN.md) is the original design; parts of it were never built
(managed projects, a project store in the backend, Git import, "Adopt project"). Where the two disagree, this file
is right.

## The three parts

```
Docker Desktop
├── UI (ui/, React)              runs in Docker Desktop's sandboxed frame
│     ├── ddClient.docker.cli.exec ──────────▶ docker CLI (ps, inspect, compose, logs, stats, exec, events…)
│     ├── ddClient.extension.vm.service ─────▶ backend (Go, in the extension's VM container)
│     │                                          └── Docker Engine API over /var/run/docker.sock.raw
│     └── ddClient.extension.host.cli.exec ──▶ composefile (host binary, on the user's machine)
└── metadata.json / docker-compose.yaml / Dockerfile   packaging
```

1. **The UI** (`ui/`) does almost everything. It runs `docker` CLI commands through the Extensions SDK and reads
   their JSON output. There is no state on a server: the container list is the source of truth, and the UI keeps
   only small preferences in `localStorage` (see below).
2. **The backend** (`backend/`) is a small Go/Echo server on the socket `backend.sock`. It has one route,
   `POST /containers`, which creates (and optionally starts) a container through the Engine API on the VM's raw
   Docker socket.
   - **Why it exists:** containers the UI creates with `ddClient.docker.cli` get labelled by Docker Desktop as
     belonging to the extension. That hides them from the Containers page and **deletes them when the extension is
     updated or uninstalled**. Creating them through the raw socket avoids that.
   - If the container can't start, the backend removes it again, so a failed request leaves nothing behind.
3. **`composefile`** (`backend/cmd/composefile`) is a host binary. Docker Desktop copies it to the user's machine
   (`metadata.json` → `host.binaries`), because neither the UI frame nor the VM can read or write the user's files.
   - It reads files, writes them in chunks to a temp file, and commits them atomically.
   - The commit is refused (exit code 2) if the file changed since it was read, and it keeps the previous version
     as `<file>.bak`.
   - Arguments are base64url, so nothing needs shell quoting.

## UI layout (`ui/src`)

| Folder | Contents |
| --- | --- |
| `api/` | Everything that talks to Docker: `docker.ts` (CLI wrappers, compose, events, logs, stats, run/recreate), `hostFiles.ts` (the `composefile` binary), `db.ts` / `dbShell.ts` / `redis.ts` / `mongo.ts` (database viewer). |
| `model/` | Pure logic with no Docker calls; this is what the unit tests cover. Includes grouping containers into projects, compose-file edits, pending changes, the run-container spec, the recreate body, CSV/batch parsing and autocomplete. |
| `hooks/` | State and side effects: container list and events (`useContainers`, `useProjects`), selection (`useSelection`), project and container actions, pending changes, canvas metrics. |
| `canvas/` | The React Flow canvas, its nodes, the header, the Deploy button, and the view that holds the canvas and the details drawer. |
| `panel/` | The details drawer (`ServicePanel`) and its tabs. |
| `projects/` | The Projects page, its header and cards, and the compose file and logs dialogs. |
| `run/` | The Run container / Add service dialog, and the highlighted file editor. |
| `App.tsx` | Page routing (Projects ↔ canvas), and the hooks the two pages share. |

## How the main features work

**Container list and live updates.** `useContainers` lists containers once, then runs `docker events --filter
type=container` and refreshes (debounced by 300 ms) on every event. If the events stream ends or fails, it
reconnects with backoff (1 s up to 30 s) and refreshes once it's back.

**Projects.** `model/projects.ts` groups containers by label, first match wins:

- Docker Desktop extension backends (hidden unless "Show system containers" is on).
- Testcontainers.
- Compose projects (`com.docker.compose.project`); they become Dev Containers if they also have `devcontainer.local_folder`.
- Dev Containers.
- Everything else goes in "Other containers".

Containers started by this extension with `docker run` carry the extension's compose label but no service label;
they go in "Other containers", not with the extension backends. Compose projects and Dev Containers are
remembered in `localStorage`, so they stay listed after `docker compose down`.

**Pending changes.** Compose stamps each container with `com.docker.compose.config-hash`. `composeState` runs
`docker compose config --hash '*'` on the project's files, and `model/pending.ts` compares the two:

- A service in the files with no container is **added**, and gets a faded placeholder node.
- A container whose hash differs from the files is **changed**.
- A container whose service is gone from the files is **removed**.

"Deploy changes" runs `docker compose up -d`, adding `--remove-orphans` if anything was removed.

**Editing compose files.** Edits are made as text, so comments and formatting survive:

- `model/composeEdit.ts` inserts or cuts whole lines. It then checks that the result parses to the same data as
  editing the parsed document would. If not (for example in flow-style YAML), it falls back to re-serialising the
  document in the file's own indentation style.
- Saving goes through `composefile`. `docker compose config` must accept the project afterwards, otherwise the
  files are put back.

**Run container.** The UI pulls the image (`docker pull`, streaming progress), builds an Engine API create body
(`model/runSpec.ts`) and posts it to the backend. On Windows, host paths such as `C:\data` are translated to
`/run/desktop/mnt/host/c/data`, because the backend talks to the engine in the VM and nothing translates them on
the way.

**Editing variables** (`recreateContainer`):

1. The container is stopped and renamed out of the way.
2. A copy is created under its name, with the same config, mounts and networks and the new environment.
3. The copy is started, and only then is the old container removed.

If any step fails, the copy is removed and the old container is restored.

**Editing a Compose service's variables** (`panel/ComposeEnvEditor.tsx`, `model/composeEnv.ts`). Recreating the
container would be undone by the next `docker compose up`, so the edit goes to the compose file instead:

1. Every file the project runs with is read through `composefile`. The one edited is the last that sets
   `environment:` for the service, so no later `-f` file overrides it; else the one that defines the service.
2. `editServiceEnv` edits that service's `environment:` as text, in the file's style (map or list). It checks the
   result against the same edit made with the `yaml` Document API, and reformats only if the text edit doesn't
   match. `${...}` values are kept as written.
3. `saveComposeFile` writes it (refused if the file changed on disk since it was read) and runs `compose config
   --quiet`; if Compose rejects the file, the original is put back.
4. The container is not touched. The new config hash marks the service as changed, and Deploy recreates it. During
   the deploy the drawer follows the new container (`useSelection`'s `follow`).

Variables from the image, an `env_file` or another compose file are listed but not editable here.

**Database viewer.** It runs the database's own client inside its container: `psql --csv`, `mysql`/`mariadb
--batch`, `redis-cli` with Lua, and `mongosh --json=relaxed`. The engine is detected from the image name, and
credentials come from the container's environment (`POSTGRES_*`, `MYSQL_*`/`MARIADB_*`,
`MONGO_INITDB_ROOT_*`, Redis password).

Scripts can't be passed through `docker exec` directly, because Docker Desktop splits `cli.exec` arguments
itself. Each script is sent base64-encoded and run as `echo <b64> | base64 -d | sh` (see `api/dbShell.ts`).

**Polling.**

- The drawer's Metrics tab polls `docker stats` every 3 s. The next poll is scheduled only after the previous
  one finishes, so polls never pile up.
- The canvas polls volume sizes every 30 s.
- The canvas CPU/RAM badges are commented out, not deleted. To bring them back, see the comment at the top of
  `canvas/ContainerNode.tsx` and the stats poll in `hooks/useCanvasMetrics.ts`.

## Stored data

All of it is in the extension frame's `localStorage`; nothing is written to disk except compose files the user
edits. Bump the `-vN` suffix of a key when its format changes incompatibly.

| Key | Contents |
| --- | --- |
| `canvas-positions-v2` | Node positions per project. |
| `known-projects-v1` | Compose projects and Dev Containers seen before, so they stay listed when stopped. |
| `show-system-v1` | The "Show system containers" switch. |

## Packaging

- `Dockerfile` builds three stages: the Go backend plus `composefile` for Windows, macOS and Linux; the UI with
  pnpm and Vite; and a final Alpine image with the extension labels.
- `metadata.json` declares the UI tab, the VM service (`docker-compose.yaml`, which mounts
  `/var/run/docker.sock.raw`), and the host binaries.
- The Extensions SDK API version is set by the label `com.docker.desktop.extension.api.version`, and matches
  `@docker/extension-api-client` 0.4.2 in `ui/package.json`.
