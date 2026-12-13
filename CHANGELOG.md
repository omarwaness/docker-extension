# Changelog

All notable changes to this extension. The format follows [Keep a Changelog](https://keepachangelog.com/), and
versions follow [semantic versioning](https://semver.org/). See [docs/RELEASING.md](docs/RELEASING.md) for how
releases are made.

## [Unreleased]

## [1.1.0] - 2026-12-13

### Added

- **Edit a Compose service's variables** ([#13](https://github.com/omarwaness/docker-extension/issues/13)). In the
  details drawer's Variables tab, Edit on a Compose service now changes the service's `environment:` in its compose
  file, keeping the file's formatting and map or list style, and leaving `${...}` values as written. The service is
  then marked as changed on the canvas, and Deploy applies it; the drawer stays open on the new container. Saving is
  refused if the file changed on disk, and the previous version is kept as `.bak`.

## [1.0.0] - 2026-12-13

First release.

### Added

- **Projects page.** Compose projects, Dev Containers, Testcontainers and standalone containers are grouped
  automatically, and stopped Compose projects stay listed.
  - Search by project, container or image.
  - A "Show system containers" switch.
  - Add a compose file that hasn't been run yet.
- **Canvas** for each project: services joined by `depends_on`, showing image, ports and volume sizes. Node
  positions are remembered.
- **Project actions:** up, start, stop, restart, down, pull & recreate, and delete (optionally with volumes).
- **Compose file dialog:** view, edit with changed lines highlighted, and save safely (refused if the file changed
  on disk, previous version kept as `.bak`). Also a resolved view.
- **Pending changes:** changed, added and removed services are marked on the canvas, and "Deploy changes" applies
  them.
- **Run container** from a local or Docker Hub image, and **Add service** to a compose project, keeping the file's
  formatting.
- **Details drawer:** overview and actions, logs with search, metrics, editable environment variables,
  networking, volumes.
- **Database viewer** for PostgreSQL, MySQL/MariaDB, Redis and MongoDB: browse tables, keys and collections, and run
  queries with autocomplete.
- The container list reconnects to Docker events by itself after an engine restart.
