# Releasing

How to cut a release and publish the extension image, `omarwaness/open-canvas` on Docker Hub. If the Docker Hub
repository has another name, change `IMAGE` in the Makefile and the commands in these docs.

## Versioning

Semantic versioning, with Git tags `vX.Y.Z` and image tags `X.Y.Z`:

- **Major:** a change that breaks existing setups. For example, stored `localStorage` data that is dropped instead
  of migrated, or a higher minimum Docker Desktop version.
- **Minor:** new features.
- **Patch:** fixes only.

The version is recorded in three places; keep them in step:

- `ui/package.json` → `"version"`.
- The Git tag.
- The image tag passed to `make push-extension TAG=X.Y.Z`.

## Checklist

1. **Branch is green.**

   ```shell
   cd ui && pnpm install --frozen-lockfile && pnpm test && pnpm run build
   cd ../backend && go vet ./... && go test ./...
   ```

2. **Image labels are filled in** (`Dockerfile`, final stage). The Marketplace needs them:
   - `org.opencontainers.image.title`, `description` and `vendor`.
   - `com.docker.desktop.extension.icon`: a URL to the icon.
   - `com.docker.extension.screenshots`: a JSON list of `{"alt": …, "url": …}`, at public URLs. Required;
     Docker recommends 2400×1600 px.
   - `com.docker.extension.detailed-description`: HTML.
   - `com.docker.extension.publisher-url` and `com.docker.extension.additional-urls` (JSON, e.g. docs and issues).
   - `com.docker.extension.categories`: at most two, from Docker's list (currently
     `container-orchestration,database`).
   - `com.docker.extension.changelog`: HTML, the notes for this version only.

   **Never write `$` in label text.** Docker substitutes `$NAME` and `${...}` in Dockerfile labels, so a literal
   `${VAR}` in the changelog breaks the build (`unsupported modifier … in substitution`) or silently disappears.
   Reword it instead, e.g. "references to other variables".
3. **Update [CHANGELOG.md](../CHANGELOG.md):** move "Unreleased" under the new version and date, and paste the same
   notes into the `changelog` label.
4. **Bump the version** in `ui/package.json`.
5. **Build, install and run the [smoke test](./SMOKE_TEST.md)** on the image you are about to publish. Do this
   before opening the release PR: the tests and the UI build don't read the Dockerfile, so building the image is
   the only check on the labels.

   ```shell
   make update-extension
   docker extension validate omarwaness/open-canvas:latest
   ```

   `validate` checks `metadata.json` and the required labels, and that the icon and link URLs load. So push
   `logo.svg` and `CHANGELOG.md` to `main` first, and keep the repository public. Locally it also flags the
   `latest` tag and a single-platform image; the push in step 7 fixes both.
6. **Commit, merge, then tag.** `main` only takes changes through a pull request, so commit on a branch, open a
   PR and merge it. Then tag the merged commit on `main`:

   ```shell
   git checkout -b release-X.Y.Z
   git commit -am "Release vX.Y.Z"
   git push -u origin release-X.Y.Z    # open a PR and merge it
   git checkout main && git pull
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin vX.Y.Z
   ```

   Version tags can't be moved or deleted (a ruleset protects `v*`), so tag only after the image builds.

7. **Publish the multi-arch image** (linux/amd64 and linux/arm64). The Makefile refuses to overwrite an existing
   tag:

   ```shell
   docker login
   make push-extension TAG=X.Y.Z
   ```

   The variable is uppercase `TAG`; a lowercase `tag=` is ignored and the image is pushed as `latest`.

   Then move `latest` to the new version, so `docker extension install omarwaness/open-canvas` without a tag gets
   it. This points the tag at the image just pushed, without rebuilding:

   ```shell
   docker buildx imagetools create -t omarwaness/open-canvas:latest omarwaness/open-canvas:X.Y.Z
   ```

8. **Create a GitHub release** from the tag, with the changelog notes. Users can then install with:

   ```shell
   docker extension install omarwaness/open-canvas:X.Y.Z
   ```

9. **Marketplace:** once the extension is listed, there is nothing to submit for a new version. See
   [Marketplace submission](#marketplace-submission) for the first listing.

## Releasing an update

After the first release you don't submit again. For each new version:

1. Bump the version in `ui/package.json`, and move "Unreleased" in [CHANGELOG.md](../CHANGELOG.md) under the new
   version, with the same notes in the `changelog` label (no `$` in it).
2. Build the image and check it before opening the release PR:

   ```shell
   make update-extension
   docker extension validate omarwaness/open-canvas:latest
   ```

   Only the `latest` tag and single-platform errors are expected here.
3. Merge the release PR, then tag `vX.Y.Z` on `main`, as in the checklist.
4. Publish the image and move `latest`:

   ```shell
   make push-extension TAG=X.Y.Z
   docker buildx imagetools create -t omarwaness/open-canvas:latest omarwaness/open-canvas:X.Y.Z
   ```

Docker Hub users and the Marketplace pick up the highest semver tag; nothing else is needed.

## Marketplace submission

**To do.** 1.0.0 is published on Docker Hub but not yet listed in the Marketplace. New submissions are paused while
Docker reviews Marketplace security, and the submissions repository only lets collaborators open issues. Check
<https://docs.docker.com/extensions/extensions-sdk/extensions/publish/> for when they reopen, or ask
<extensions@docker.com>.

When submissions are open again:

1. Go to <https://github.com/docker/extensions-submissions/issues/new/choose> and pick **"Submit to extension
   marketplace"**.
2. Fill in the form:
   - **Title:** `[Submission]: Open Canvas`
   - **Docker Hub repository name:** `omarwaness/open-canvas`, with no tag. The highest semver tag is validated.
   - **Terms of services:** read the
     [developer agreement](https://www.docker.com/legal/extensions_marketplace_developer_agreement/), then tick
     the box.
3. Submit the issue. A bot validates the image; on success the issue gets the `validation/succeeded` label and
   Docker approves the listing. Failures are posted as comments: fix them, push a new version tag and validation
   runs again. Docker contacts you at your Docker Hub account's email.
4. Once listed, Docker Desktop may take up to 12 hours to show it (it caches the Marketplace list); restarting
   Docker Desktop refreshes it.

Until then, users install it with `docker extension install omarwaness/open-canvas`.

## After releasing

- Install the published tag on a clean machine, or after `docker extension rm`, and open the extension once.
- If something is badly broken, publish a patch release. Don't move or overwrite an existing version tag, because
  users who already pulled it won't get the fix.
