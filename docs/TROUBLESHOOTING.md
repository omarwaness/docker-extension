# Troubleshooting and gotchas

Problems you'll hit while developing or using the extension, and platform quirks the code works around. Read the
"Platform constraints" section before changing how the UI talks to Docker.

## Development

**The extension tab is blank or shows a connection error.** Docker Desktop is still loading the UI from the dev
server (`docker extension dev ui-source`) and the server isn't running. Either run `pnpm run dev` in `ui/` again,
or switch back to the built UI:

```shell
docker extension dev reset awesome-inc/my-own-extension:latest
```

Then close and reopen the Docker Desktop dashboard.

**My backend or `composefile` change has no effect.** Only the UI hot-reloads. The backend and the host binary
are inside the image, so rebuild with `make update-extension`.

**`docker extension install` fails.** It fails if the extension is already installed; use `update` instead.

**Seeing the backend's logs.** Turn on "Show system containers" (in the extension or in Docker Desktop's
settings), then open the backend container's logs. Every request is logged as JSON.

**Opening DevTools.** Run `docker extension dev debug awesome-inc/my-own-extension:latest`, then click the tab.
`dev reset` turns this off again.

## Using the extension

**Containers I ran from the extension disappeared after updating it.** Containers created with
`ddClient.docker.cli.exec('run' | 'create', …)` are labelled as part of the extension, and Docker Desktop removes
them on update or uninstall. Run container and variable edits create containers through the backend to avoid
this, so don't create containers through the CLI in the UI.

**Saving the compose file fails with "changed on disk".** The file was edited somewhere else after the dialog
read it. Close the dialog, reopen it to load the current version, and make the change again. The previous version
of every save is kept as `<file>.bak` next to the file.

**A volume path on Windows doesn't mount.** The backend translates `C:\…` to `/run/desktop/mnt/host/c/…`. Paths
outside the folders shared with Docker Desktop (Settings > Resources > File sharing) won't work, the same as with
`docker run`.

**The database tab can't connect.** It logs in with the credentials in the container's environment. If the
database was set up with other users or passwords than the image's standard variables (`POSTGRES_PASSWORD`,
`MYSQL_ROOT_PASSWORD`, `MONGO_INITDB_ROOT_*`, …), the login fails. The client binary (`psql`, `mysql`, `redis-cli`,
`mongosh`) must exist in the image; slim or distroless images may not have it.

**The list stopped updating.** The `docker events` stream reconnects by itself (backing off up to 30 s). If it
doesn't recover, press Refresh, and check that the engine is running.

## Platform constraints (why the code looks the way it does)

- **`cli.exec` splits arguments itself.** Docker Desktop joins and re-splits `ddClient.docker.cli.exec` arguments,
  so arguments with spaces, quotes or newlines break. Quote paths with `quote()` from `model/projects.ts`, and send
  scripts base64-encoded (`api/dbShell.ts`). The same goes for `composefile` arguments, which are base64url.
- **No stdin to host binaries.** `extension.host.cli.exec` only takes arguments, and command lines are limited
  (about 32K on Windows). That's why `composefile` writes content in chunks of 12 KB.
- **Failed commands behave differently across Docker Desktop versions.** Some reject, and some resolve with a
  non-zero `code`. `hostFiles.ts` and `dbShell.ts` handle both.
- **The UI runs in a frame.** Dialog backdrops can't cover Docker Desktop's sidebar, so they dim only lightly
  (`main.tsx`). Use `ddClient.desktopUI.toast` for notifications and `ddClient.desktopUI.navigate` to open Docker
  Desktop's own pages (terminal, container details, images).
- **No interactive terminal.** `extension.vm.service` is request/response only, so the extension opens Docker
  Desktop's terminal instead of embedding one.
- **The backend talks to the VM's engine directly.** Host paths aren't translated for it the way the `docker` CLI
  on the host translates them (see `enginePath` in `model/runSpec.ts`).

## Known limitations

- No editing of database rows (queries can still change data).
- The Networking and Volumes tabs are read-only. Change them in the compose file, or recreate the container.
- No Git import; the managed projects and "Adopt project" from the plan weren't built.
- Images, volumes and networks are managed in Docker Desktop itself, not in the extension.
