FROM golang:1.27.3-alpine AS builder
ENV CGO_ENABLED=0
RUN apk add --no-cache --upgrade ca-certificates 'ca-certificates-bundle>=20261020-r0'
WORKDIR /backend
COPY backend/go.* .
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    go mod download
COPY backend/. .
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    go build -trimpath -ldflags="-s -w" -o bin/service
# composefile runs on the host (see metadata.json "host"). Docker Desktop has one path per OS, so the darwin
# and linux builds follow the image's architecture; Windows on Arm runs the amd64 build.
ARG TARGETARCH
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o bin/host/windows/composefile.exe ./cmd/composefile && \
    GOOS=darwin GOARCH=${TARGETARCH:-amd64} go build -trimpath -ldflags="-s -w" -o bin/host/darwin/composefile ./cmd/composefile && \
    GOOS=linux GOARCH=${TARGETARCH:-amd64} go build -trimpath -ldflags="-s -w" -o bin/host/linux/composefile ./cmd/composefile

FROM --platform=$BUILDPLATFORM node:24-alpine AS client-builder
RUN apk add --no-cache --upgrade ca-certificates 'ca-certificates-bundle>=20261020-r0'
# Interim: Node ignores the system store by default and still trusts the compromised eMudhra chains
# (nodejs/node#66871). Remove once a fixed Node release is used.
ENV NODE_OPTIONS="--use-openssl-ca" SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt SSL_CERT_DIR=/etc/ssl/certs
# corepack reads "packageManager" in package.json and installs that exact pnpm version
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /ui
# cache packages in layer
COPY ui/package.json /ui/package.json
COPY ui/pnpm-lock.yaml /ui/pnpm-lock.yaml
RUN --mount=type=cache,id=pnpm,target=/var/cache/pnpm \
    pnpm install --store-dir /var/cache/pnpm --frozen-lockfile
# install
COPY ui /ui
RUN pnpm run build

FROM alpine
RUN apk add --no-cache --upgrade ca-certificates 'ca-certificates-bundle>=20261020-r0'
LABEL org.opencontainers.image.title="Open Canvas" \
    org.opencontainers.image.description="See and manage your Compose projects and containers on a visual canvas." \
    org.opencontainers.image.vendor="omarwaness" \
    com.docker.desktop.extension.api.version="0.4.2" \
    com.docker.extension.screenshots="[{\"alt\":\"Projects page\",\"url\":\"https://raw.githubusercontent.com/omarwaness/docker-extension/main/docs/screenshots/marketplace/projects.png\"},{\"alt\":\"Project canvas\",\"url\":\"https://raw.githubusercontent.com/omarwaness/docker-extension/main/docs/screenshots/marketplace/canvas.png\"},{\"alt\":\"Service drawer\",\"url\":\"https://raw.githubusercontent.com/omarwaness/docker-extension/main/docs/screenshots/marketplace/drawer.png\"},{\"alt\":\"Container metrics\",\"url\":\"https://raw.githubusercontent.com/omarwaness/docker-extension/main/docs/screenshots/marketplace/metrics.png\"},{\"alt\":\"Database viewer\",\"url\":\"https://raw.githubusercontent.com/omarwaness/docker-extension/main/docs/screenshots/marketplace/database.png\"}]" \
    com.docker.desktop.extension.icon="https://raw.githubusercontent.com/omarwaness/docker-extension/main/logo.svg" \
    com.docker.extension.detailed-description="<p><b>Open Canvas</b> shows your Compose projects and containers as a visual canvas and lets you manage them without leaving Docker Desktop.</p><ul><li>Compose projects, Dev Containers, Testcontainers and standalone containers, grouped automatically</li><li>A canvas per project, with services joined by their dependencies</li><li>Start, stop, restart, down and recreate whole projects</li><li>Edit compose files safely, see pending changes, and deploy them</li><li>Run containers and add services to a project</li><li>Logs, metrics and editable environment variables per container</li><li>A database viewer for PostgreSQL, MySQL/MariaDB, Redis and MongoDB</li></ul><p>I&#39;m open to job opportunities. If you&#39;d like to work together, contact me at <a href=\"mailto:omar.waness@horizon-tech.tn\">omar.waness@horizon-tech.tn</a>.</p>" \
    com.docker.extension.publisher-url="https://github.com/omarwaness/docker-extension" \
    com.docker.extension.additional-urls="[{\"title\":\"Documentation\",\"url\":\"https://github.com/omarwaness/docker-extension#readme\"},{\"title\":\"Support\",\"url\":\"https://github.com/omarwaness/docker-extension/issues\"},{\"title\":\"Changelog\",\"url\":\"https://github.com/omarwaness/docker-extension/blob/main/CHANGELOG.md\"}]" \
    com.docker.extension.categories="container-orchestration,database" \
    com.docker.extension.changelog="<p>First release.</p><ul><li><b>Projects page:</b> Compose projects, Dev Containers, Testcontainers and standalone containers grouped automatically, with search, a system-containers switch and adding a compose file that hasn&#39;t run yet.</li><li><b>Canvas</b> for each project: services joined by depends_on, with image, ports and volume sizes. Node positions are remembered.</li><li><b>Project actions:</b> up, start, stop, restart, down, pull &amp; recreate, and delete (optionally with volumes).</li><li><b>Compose file dialog:</b> view, edit with changed lines highlighted, save safely, and a resolved view.</li><li><b>Pending changes</b> marked on the canvas, applied with Deploy changes.</li><li><b>Run container</b> from a local or Docker Hub image, and <b>Add service</b> to a compose project.</li><li><b>Details drawer:</b> overview, logs with search, metrics, editable environment variables, networking and volumes.</li><li><b>Database viewer</b> for PostgreSQL, MySQL/MariaDB, Redis and MongoDB, with queries and autocomplete.</li></ul>"

COPY --from=builder /backend/bin/service /
COPY --from=builder --chmod=0755 /backend/bin/host/ /
COPY docker-compose.yaml .
COPY metadata.json .
COPY logo.svg .
COPY --from=client-builder /ui/build ui
CMD /service -socket /run/guest-services/backend.sock
