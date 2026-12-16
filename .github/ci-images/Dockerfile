# Never built. The third-party images CI runs as tools, pinned in one place so
# Dependabot's docker ecosystem watches them (it cannot read workflow inputs or
# TypeScript). tests/conformance/no-docker-hub.test.ts requires each reference
# below to be used exactly as written, so a Dependabot bump here fails that test
# until the same reference is copied to:
#   buildkit  every docker/setup-buildx-action `driver-opts: image=` in .github/workflows
#   binfmt    the docker/setup-qemu-action `image:` in .github/workflows/image-build.yml
#   k6        K6_IMAGE in tools/scripts/checks/load-test.ts
# All three come from mirror.gcr.io (Google's mirror of Docker Hub), never from
# Docker Hub: both actions default to Docker Hub images, and its anonymous pull
# limits and token outages failed CI. The digests are the ones Docker Hub publishes.
FROM mirror.gcr.io/moby/buildkit:v0.35.2@sha256:806a47f64ca083ba5729962932a9a5221cce2caf09948e20e671161835091f0c AS buildkit
FROM mirror.gcr.io/tonistiigi/binfmt:qemu-v10.2.3@sha256:400a4873b838d1b89194d982c45e5fb3cda4593fbfd7e08a02e76b03b21166f0 AS binfmt
FROM mirror.gcr.io/grafana/k6:1.3.0@sha256:3ddc8b1a33a2c3d8edc6e99b6a762ae36cba08788463458f5e6a7703e14eb77d AS k6
# Never built, so no stage runs; the USER line only records that none should run as root.
USER 65534:65534
