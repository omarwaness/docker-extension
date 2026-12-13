# Manual smoke test

Run this in Docker Desktop before every release, after `pnpm test` (in `ui/`) and `go test ./...` (in `backend/`) pass.
Tick each box; anything that fails blocks the release or goes in the release notes as a known issue.

## Setup

- [ ] Build and install the extension: `make install-extension` (first time) or `make update-extension`.
- [ ] Create a sample project, e.g. `D:\smoke\compose.yaml`:

  ```yaml
  services:
    web:
      image: nginx
      ports:
        - "8080:80"
      depends_on:
        - db
        - cache
    db:
      image: postgres:16
      environment:
        POSTGRES_PASSWORD: secret
      volumes:
        - pgdata:/var/lib/postgresql/data
    cache:
      image: redis:7
    mongo:
      image: mongo:7

  volumes:
    pgdata:
  ```

  Then run `docker compose up -d` in that folder.
- [ ] Start a container outside Compose: `docker run -d --name loose nginx`.

## Projects page

- [ ] `smoke` appears without pressing Refresh.
- [ ] "Other containers" is the first card, and `loose` is in it.
- [ ] The search box filters by project name, kind, container name and image. Several words must all match, Escape clears the box, and a search with no results shows "No projects match …".
- [ ] "Show system containers" shows the extension backends and keeps its setting after the extension reloads.
- [ ] Card menu: open the compose file, forget, and delete (with and without volumes).
- [ ] After `docker compose down` in a terminal, the project stays listed as not running and can be started again from the extension.
- [ ] "Add project" adds a compose file that has never been run.
- [ ] With no projects at all, the "No projects yet" screen appears with its buttons.

## Canvas

- [ ] Nodes are joined by arrows that follow `depends_on`, and show the image, published ports, and volumes with their sizes.
- [ ] Node positions are kept after leaving and reopening the project.
- [ ] The Start, Stop, Restart and Down buttons work, and Down asks for confirmation.
- [ ] From the "more" menu, "Pull & recreate" and Delete work.
- [ ] Progress text shows while an action runs, and a failed action shows a notification.
- [ ] The Logs dialog shows output from all services, and its Close button is outlined.

## Compose file editing

- [ ] The compose file dialog's buttons are Edit, Copy, Close, and it doesn't show the file path.
- [ ] The Resolved view is read-only.
- [ ] While editing, changed lines are highlighted. Cancel throws the edit away. Save writes the file and leaves a `.bak` next to it.
- [ ] Open the file in another editor and change it while the dialog is open, then Save. The extension refuses and says the file changed.
- [ ] Change an image tag. The node is marked as changed, and "Deploy changes (1)" recreates only that service.
- [ ] Add a service by editing the file. A faded node appears, and Deploy creates it.
- [ ] Bad YAML shows the "Compose file has errors" chip.

## Run container / Add service

- [ ] Use Run container on the Projects page with a local image, then again with a Docker Hub search. Set a port, an env var, a volume (a Windows path on Windows) and a command. The extension opens "Other containers" with the new container selected.
- [ ] Bad input shows errors next to the fields: port 70000, an env key with a space, a relative volume target.
- [ ] Use Add service on the canvas. `depends_on` and the YAML review step work, the rest of the compose file keeps its formatting, and the new container gets selected once it's created.

## Details drawer

- [ ] Clicking a node slides the drawer in with a small shadow, and closing it slides it out.
- [ ] Overview: start, stop, restart and delete work, including deleting the service from the compose file. The "open terminal" and "open in Docker Desktop" buttons go to the right container.
- [ ] Logs: following, search and auto-scroll work.
- [ ] Metrics: the graphs update.
- [ ] Variables on `loose`: editing a value recreates the container, and the drawer stays on the new container. The show-values toggle and copy work.
- [ ] Variables on `db` (a Compose service): Edit shows `environment:` of db in `compose.yaml`, with `POSTGRES_PASSWORD`. The image's variables (`PATH`, `PG_*`) are listed below as not editable here.
- [ ] Change `POSTGRES_PASSWORD`, add `TZ=UTC`, and Save. The confirmation highlights only those lines. After saving:
  - `compose.yaml` changed only on those lines, and `compose.yaml.bak` exists.
  - The `db` node is marked as changed, and the Variables tab says the changes aren't deployed yet.
  - Deploy (in the tab, or "Deploy changes" on the canvas) recreates only `db`. The drawer stays open on the new container, and Variables shows the new values.
- [ ] Remove `TZ` and save: the file is back to how it was.
- [ ] Variables on `cache` (no `environment:`): add `FOO=bar` and save. `environment:` is added under `cache` in the file's indentation.
- [ ] In a text editor, change `db` to list style (`- POSTGRES_PASSWORD=secret`) and add `- PGUSER=${USER:-me}`. Editing another variable keeps the list style and leaves `${USER:-me}` as written. A value with a single `$` shows the `$$` hint.
- [ ] Start editing, change `compose.yaml` in a text editor, then save in the extension: it says the file changed on disk. "Reload and re-apply" keeps your edits, and saving again works.
- [ ] Enter a value Compose rejects (e.g. `${`) and save: an error is shown and `compose.yaml` is left as it was.
- [ ] Rename `compose.yaml` while the project runs, then Edit in Variables: the tab explains it can't open the file, instead of showing an error dialog. Rename it back.
- [ ] The Networking and Volumes tabs show the right data.

## Database tab

- [ ] Postgres: the table list shows, rows page correctly, an SQL query with autocomplete works, and a query with an error shows that error.
- [ ] MySQL or MariaDB, if you can: the same checks as Postgres.
- [ ] Redis: `SET` and `GET` a key, and the key list updates.
- [ ] Mongo: insert a document, then `db.<collection>.find({})` returns it.

## Recovery and look

- [ ] Restart the Docker engine with the extension open. Once it's back, the list starts updating again without reopening the extension.
- [ ] Light and dark theme: dialogs dim the page only lightly, and all text is readable.
- [ ] In a narrow window, the header and buttons still fit.
- [ ] Repeat the main steps on macOS or Linux if one is available. Host paths and the compose-file helper are the parts that differ by OS.

## Cleanup

- [ ] `docker compose down -v` in the sample folder, and `docker rm -f loose`.
