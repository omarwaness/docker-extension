# Releasing

How to cut a release and publish the extension image. The image name below, `awesome-inc/my-own-extension`, is
still the template's; replace it everywhere (Makefile, README, docs) once the real Docker Hub repository exists.

## Versioning

Semantic versioning, with Git tags `vX.Y.Z` and image tags `X.Y.Z`:

- **Major:** a change that breaks existing setups. For example, stored `localStorage` data that is dropped instead
  of migrated, or a higher minimum Docker Desktop version.
- **Minor:** new features.
- **Patch:** fixes only.

The version is recorded in three places; keep them in step:

- `ui/package.json` → `"version"`.
- The Git tag.
- The image tag passed to `make push-extension tag=X.Y.Z`.

## Checklist

1. **Branch is green.**

   ```shell
   cd ui && pnpm install --frozen-lockfile && pnpm test && pnpm run build
   cd ../backend && go vet ./... && go test ./...
   ```

2. **Image labels are filled in** (`Dockerfile`, final stage). The Marketplace needs them:
   - `org.opencontainers.image.title`, `description` and `vendor`.
   - `com.docker.desktop.extension.icon`: a URL to the icon.
   - `com.docker.extension.screenshots`: a JSON list of `{"alt": …, "url": …}`.
   - `com.docker.extension.detailed-description`: HTML.
   - `com.docker.extension.publisher-url` and `com.docker.extension.additional-urls` (JSON, e.g. docs and issues).
   - `com.docker.extension.categories`.
   - `com.docker.extension.changelog`: HTML, the notes for this version only.
3. **Update [CHANGELOG.md](../CHANGELOG.md):** move "Unreleased" under the new version and date, and paste the same
   notes into the `changelog` label.
4. **Bump the version** in `ui/package.json`.
5. **Build, install and run the [smoke test](./SMOKE_TEST.md)** on the image you are about to publish:

   ```shell
   make update-extension
   docker extension validate awesome-inc/my-own-extension:latest
   ```

   `validate` checks `metadata.json` and the required labels.
6. **Commit, tag and push:**

   ```shell
   git commit -am "Release vX.Y.Z"
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push && git push --tags
   ```

7. **Publish the multi-arch image** (linux/amd64 and linux/arm64). The Makefile refuses to overwrite an existing
   tag:

   ```shell
   docker login
   make push-extension tag=X.Y.Z
   ```

   If users install without a tag, also move `latest`. The Makefile won't do it, because `latest` already exists
   after the first release, so push it directly:

   ```shell
   docker buildx build --push --builder=buildx-multi-arch --platform=linux/amd64,linux/arm64 \
     --tag=awesome-inc/my-own-extension:latest .
   ```

8. **Create a GitHub release** from the tag, with the changelog notes. Users can then install with:

   ```shell
   docker extension install awesome-inc/my-own-extension:X.Y.Z
   ```

9. **Marketplace (optional):** submit the image at <https://www.docker.com/products/extensions/submissions/>. Docker
   reviews the labels, screenshots and behaviour; later versions are picked up from new image tags.

## After releasing

- Install the published tag on a clean machine, or after `docker extension rm`, and open the extension once.
- If something is badly broken, publish a patch release. Don't move or overwrite an existing version tag, because
  users who already pulled it won't get the fix.
