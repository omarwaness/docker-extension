# Open Canvas

<img src="logo.svg" alt="Open Canvas logo" width="96">

Open Canvas is a Docker Desktop extension that shows your Compose projects and containers as a canvas and lets you
manage them without leaving Docker Desktop: start and stop projects, edit compose files, add services, read logs and
metrics, change environment variables and browse databases.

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

![Open Canvas showing a Compose project as a canvas in Docker Desktop](docs/screenshots/canvas-dark.png)

## Install

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) with extensions enabled (Settings >
Extensions). Then run:

```shell
docker extension install omarwaness/open-canvas
```

Confirm the prompt, and **Open Canvas** appears under Extensions in Docker Desktop's sidebar.

To update to the latest version:

```shell
docker extension update omarwaness/open-canvas
```

To uninstall:

```shell
docker extension rm omarwaness/open-canvas
```

Open Canvas isn't in the Docker Desktop Extensions Marketplace yet; it will be listed there once Docker reopens
submissions.

## Documentation

- [Development](docs/DEVELOPMENT.md): build from source, project layout, hot reload and tests.
- [Architecture](docs/ARCHITECTURE.md), [troubleshooting](docs/TROUBLESHOOTING.md) and
  [releasing](docs/RELEASING.md).
- [Changelog](CHANGELOG.md).

## License

[MIT](LICENSE) © omarwaness
