# Builds any of the four SvelteKit apps in this monorepo into a self-contained
# Node.js image. Select the app with --build-arg APP_NAME=<reader|catalogue|live|time|validator>.
#
#   docker build --build-arg APP_NAME=reader -t quay.io/tutors-sdk/tutors-reader:local .
#   docker compose up --no-build reader proxy # local HTTP origin headers
#
# Published images live at quay.io/tutors-sdk/tutors-<app> (Quay repositories
# are exactly <org>/<repo>, so the app is part of the repository name):
#
#   docker build --build-arg APP_NAME=reader --build-arg VERSION=16.2.2 \
#     --build-arg GIT_SHA=$(git rev-parse HEAD) --build-arg BUILD_DATE=$(date -u +%FT%TZ) \
#     -t quay.io/tutors-sdk/tutors-reader:16.2.2 .
#
# All configuration (Supabase, auth, log level, ...) is read from the
# environment at runtime via SvelteKit's $env/dynamic modules, so one image
# serves every environment and no secret is ever baked into a layer.

# NODE_IMAGE overrides the base for a mirror (any image ref); by default it is
# the pinned stage below.
ARG NODE_IMAGE=node-pinned

# ---------------------------------------------------------------------------
# node-pinned: the Node base image, pinned by digest (Rule 0667). A floating tag
# changes Node and Debian under the same commit whenever Docker Hub moves it:
# on 2026-10-22 node 22.23.3 -> 22.23.4 reached all four images with no PR.
# Dependabot's docker ecosystem bumps the digest in its own pull request.
# Pulled from mirror.gcr.io, Google's mirror of Docker Hub, never from Docker
# Hub itself: Docker Hub's anonymous pull limits and token outages failed CI.
# The mirror serves the Docker Official Image byte for byte, so the digest is
# the one Docker Hub publishes. Fully qualified so the file builds the same
# under Docker, Podman/Buildah and Quay's builders. No `# syntax=` line: the
# frontend built into BuildKit is used, so no docker/dockerfile image is pulled.
# tests/conformance/no-docker-hub.test.ts refuses a Docker Hub reference.
# ---------------------------------------------------------------------------
FROM mirror.gcr.io/library/node:26.14.0-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS node-pinned

# ---------------------------------------------------------------------------
# base: Node plus the exact pnpm version pinned in package.json (via npm)
# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    npm_config_store_dir=/pnpm/store \
    CI=true
ENV PATH=${PNPM_HOME}:${PATH}
WORKDIR /app
COPY package.json ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"

# ---------------------------------------------------------------------------
# deps: download every package in the lockfile into the pnpm store.
# This layer is only invalidated when the lockfile changes, and the BuildKit
# cache mount keeps already-downloaded tarballs across builds even then.
# ---------------------------------------------------------------------------
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
# pnpm-workspace.yaml's patchedDependencies (dev tooling only) must resolve for the lockfile to install.
COPY tools/patches ./tools/patches
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm fetch

# ---------------------------------------------------------------------------
# build: link the workspace offline, build the app and its workspace
# dependencies, then produce a pruned production tree with `pnpm deploy`.
# ---------------------------------------------------------------------------
FROM deps AS build
ARG APP_NAME=reader
ENV SVELTEKIT_ADAPTER=node
# Names the SvelteKit build (kit.version.name) so two builds of one commit are
# byte-identical; without it SvelteKit falls back to the build timestamp.
ARG GIT_SHA=unknown
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile
RUN pnpm --filter "tutors-${APP_NAME}..." build
# --legacy: this workspace uses symlinked (not injected) workspace packages.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter "tutors-${APP_NAME}" deploy --prod --legacy --ignore-scripts /out
# adapter-node serves static files with an ETag of size + mtime and a
# Last-Modified header. Given SOURCE_DATE_EPOCH (the commit time), every mtime is
# pinned to it, so two builds of one commit answer identical headers. Without
# it, mtimes stay at build time: never pin to a constant, or a changed file of
# the same size would keep its ETag across releases.
ARG SOURCE_DATE_EPOCH
RUN if [ -n "${SOURCE_DATE_EPOCH}" ]; then find /out/build -exec touch -h -d "@${SOURCE_DATE_EPOCH}" {} +; fi

# ---------------------------------------------------------------------------
# runtime: minimal image with only the server bundle and production deps.
# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ARG APP_NAME=reader
ARG GIT_SHA=unknown
ARG BUILD_DATE=unknown
ARG VERSION=unknown

# Quay shows description, source and version on the repository's tag page;
# the release harness reads revision and version to trace a report to a commit.
LABEL org.opencontainers.image.title="tutors-${APP_NAME}" \
      org.opencontainers.image.description="Tutors ${APP_NAME}: SvelteKit app served by Node.js" \
      org.opencontainers.image.vendor="Tutors SDK" \
      org.opencontainers.image.url="https://tutors.dev" \
      org.opencontainers.image.source="https://github.com/tutors-sdk/tutors-mono-repo" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${GIT_SHA}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      org.opencontainers.image.licenses="MIT"

# BODY_SIZE_LIMIT: adapter-node answers 413 to a request body over it before any
# route reads it, and its default (512K) is below the reader's 4 MiB whiteboard
# save. Set here, the one place every container, compose service and pod gets
# it from, to the largest limit an app's route passes to readJson; each route's
# own limit stays the real guard. The conformance test keeps the two equal.
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    NODE_OPTIONS=--enable-source-maps \
    BODY_SIZE_LIMIT=4M

# Pick up Debian security fixes published after the base image was cut, then
# drop npm, npx, corepack and yarn: the runtime only ever runs
# `node build/index.js`, and the package managers' bundled dependencies are
# what image scanners flag first.
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
           /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn*

WORKDIR /app

# Owned by a non-root UID with GID 0 so OpenShift's arbitrary-UID model
# (random UID, always GID 0) can read everything. Nothing here is writable
# at runtime; the app never writes to its own filesystem.
COPY --from=build --chown=1001:0 /out/package.json ./package.json
COPY --from=build --chown=1001:0 /out/node_modules ./node_modules
COPY --from=build --chown=1001:0 /out/build ./build

# Build identity, answered by GET /version and nowhere else.
ENV GIT_SHA=${GIT_SHA} \
    BUILD_DATE=${BUILD_DATE}

USER 1001
EXPOSE 3000

# Docker, Podman and the release harness read the image's own health from the
# liveness route Kubernetes probes (/healthz/live: cheap, no Supabase call),
# with the same timings as compose.yaml. The runtime has no curl or wget, so
# node's fetch asks; PORT is read so an overridden port is still probed
# (Rule 0573).
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz/live').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "build/index.js"]
