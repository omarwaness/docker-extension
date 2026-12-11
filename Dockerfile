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
LABEL org.opencontainers.image.title="My own extension" \
    org.opencontainers.image.description="" \
    org.opencontainers.image.vendor="" \
    com.docker.desktop.extension.api.version="0.4.2" \
    com.docker.extension.screenshots="" \
    com.docker.desktop.extension.icon="" \
    com.docker.extension.detailed-description="" \
    com.docker.extension.publisher-url="" \
    com.docker.extension.additional-urls="" \
    com.docker.extension.categories="" \
    com.docker.extension.changelog=""

COPY --from=builder /backend/bin/service /
COPY --from=builder --chmod=0755 /backend/bin/host/ /
COPY docker-compose.yaml .
COPY metadata.json .
COPY docker.svg .
COPY --from=client-builder /ui/build ui
CMD /service -socket /run/guest-services/backend.sock
