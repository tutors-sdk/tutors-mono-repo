// Tutors publishes its images to quay.io and pulls nothing from Docker Hub (docker.io). Docker Hub's anonymous pull
// limits and token outages ("authentication required", 429) failed CI's image builds at random, on main and on every
// pull request. Third-party images come from mirror.gcr.io (Google's mirror of Docker Hub, which serves the same
// digests) or from the publisher's own registry (quay.io/prometheus). These tests refuse a new Docker Hub reference,
// explicit (docker.io/...) or implicit (a short name such as node:26 or moby/buildkit, which Docker resolves to
// Docker Hub), in the Dockerfiles, compose files and workflows, and hold the CI tool images to their pins in
// .github/ci-images/Dockerfile, the file Dependabot watches.
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { load } from "js-yaml";
import { trackedFiles } from "../../tools/scripts/checks/completeness.ts";
import { K6_IMAGE } from "../../tools/scripts/checks/load-test.ts";
import { REPO_ROOT } from "../../tools/scripts/checks/lib/repo.ts";
import { shown } from "../../tools/scripts/lib/shown.ts";

const DOCKER_HUB_HOSTS = new Set(["docker.io", "index.docker.io", "registry-1.docker.io", "registry.hub.docker.com"]);

/** Test images CI builds and runs on the runner, never published or pulled (tutors-devcontainer:ci, tutors-smoke-fixture). */
const OWN_LOCAL_IMAGE = /^tutors-(?:devcontainer|smoke-fixture)(?::|$)/;

/** The name an image reference has when its variables are unset: `${VAR:-default}` becomes `default`. */
export function withDefaults(reference: string): string {
  return reference.replace(/\$\{\w+:-([^}]*)\}/g, "$1");
}

/** The apps' published repositories are quay.io/tutors-sdk/tutors-<app> (image-build.yml); a local build uses the same name. */
const APP = "(?:reader|catalogue|live|time|validator|<app>|\\$\\{\\{ matrix\\.app \\}\\}|\\$\\{MATRIX_APP\\})";
const SHORT_APP_NAME = new RegExp(`(?<![@\\w./-])tutors/${APP}|:-tutors/\\}|(?<![\\w./-])tutors-${APP}:(?!info\\b)`, "g");

/** Places that name an app image by a short name (tutors/reader, tutors-reader:scan), which Docker resolves to Docker Hub. */
export function shortAppNames(file: string, text: string): string[] {
  return [...text.matchAll(SHORT_APP_NAME)]
    .filter((m) => !/refused|unqualified|short name/.test(text.split("\n")[lineOf(text, m.index) - 1]!)) // prose about short names
    .map((m) => `${file}:${lineOf(text, m.index)}: ${m[0]} is a short name. Name the image quay.io/tutors-sdk/tutors-<app>, with a local tag such as :local or :ci.`);
}

const HOW_TO_FIX =
  "Pull it from mirror.gcr.io instead (mirror.gcr.io/library/<name> for a Docker Official Image, mirror.gcr.io/<org>/<name> otherwise; " +
  "the digest stays the same), or from the publisher's own registry. See operate/deploy/README.md#base-images.";

/** Whether an image reference is pulled from Docker Hub: an explicit docker.io host, or no registry host at all. */
export function isDockerHub(reference: string): boolean {
  const ref = reference.trim().replace(/^docker-image:\/\//, "");
  const slash = ref.indexOf("/");
  if (slash < 0) return true; // node:26, caddy, ubuntu: docker.io/library/<name>
  const first = ref.slice(0, slash);
  const isHost = first.includes(".") || first.includes(":") || first === "localhost";
  return !isHost || DOCKER_HUB_HOSTS.has(first.toLowerCase());
}

function finding(file: string, line: number, reference: string): string {
  const host = reference.replace(/^docker-image:\/\//, "").split("/")[0]!.toLowerCase();
  const implicit = DOCKER_HUB_HOSTS.has(host) ? "" : " (a reference with no registry host means docker.io)";
  return `${file}:${line}: ${reference} is pulled from Docker Hub${implicit}. ${HOW_TO_FIX}`;
}

function read(file: string): string {
  return readFileSync(join(REPO_ROOT, file), "utf8");
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

const files = trackedFiles();
const dockerfiles = files.filter((f) => /^(?:Dockerfile|Containerfile)(?:\..+)?$|\.(?:Dockerfile|Containerfile)$/.test(basename(f)));
const composeFiles = files.filter((f) => /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/.test(basename(f)));
const workflows = files.filter((f) => /^\.github\/(?:workflows\/[^/]+|actions\/.+\/action)\.ya?ml$/.test(f));

/** Docker Hub references in a Dockerfile: FROM (build-arg defaults resolved, stages skipped), COPY --from and # syntax=. */
export function dockerfileFindings(file: string, text: string): string[] {
  const joined = text.replace(/\\\r?\n/g, " ");
  const args = new Map([...joined.matchAll(/^\s*ARG\s+(\w+)=(\S+)/gim)].map((m) => [m[1]!, m[2]!.replace(/^["']|["']$/g, "")]));
  const stages = new Set<string>(["scratch"]);
  const out: string[] = [];
  const syntax = /^#\s*syntax\s*=\s*(\S+)/im.exec(text);
  if (syntax && isDockerHub(syntax[1]!)) out.push(finding(file, lineOf(text, syntax.index), syntax[1]!));
  for (const m of text.matchAll(/^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?/gim)) {
    const image = m[1]!.replace(/\$\{?(\w+)\}?/g, (_all, name: string) => args.get(name) ?? "");
    if (!stages.has(image.toLowerCase()) && isDockerHub(image)) out.push(finding(file, lineOf(text, m.index), m[1]!));
    if (m[2]) stages.add(m[2].toLowerCase());
  }
  for (const m of text.matchAll(/--from=(\S+)/g)) {
    const from = m[1]!;
    if (!stages.has(from.toLowerCase()) && !/^\d+$/.test(from) && isDockerHub(from)) out.push(finding(file, lineOf(text, m.index), from));
  }
  return out;
}

/** Docker Hub references in a compose file's `image:` keys. */
export function composeFindings(file: string, text: string): string[] {
  return [...text.matchAll(/^\s*image:\s*["']?([^\s"'#]+)/gm)]
    .filter((m) => !OWN_LOCAL_IMAGE.test(m[1]!) && isDockerHub(withDefaults(m[1]!)))
    .map((m) => finding(file, lineOf(text, m.index), m[1]!));
}

/** Flags of docker run/create that take a separate value, so the image is the first argument after them. */
const VALUE_FLAGS = new Set(
  "-v --volume -w --workdir -e --env --env-file --name --network --net --entrypoint -p --publish -u --user --mount --platform -l --label --add-host --tmpfs --user --cap-add --cap-drop --security-opt --memory -m --cpus --pull".split(
    " "
  )
);

/** The image each `docker run`, `docker create` or `docker pull` in a shell script names. */
export function dockerRunImages(script: string): string[] {
  const images: string[] = [];
  for (const line of script.replace(/\\\r?\n/g, " ").split(/\r?\n|&&|\|\||;|\$\(/)) {
    const words = line.trim().split(/\s+/).map((w) => w.replace(/^["']|["']$/g, ""));
    for (let i = 0; i < words.length - 1; i++) {
      if (words[i] !== "docker" || !["run", "create", "pull"].includes(words[i + 1]!)) continue;
      let j = i + 2;
      while (j < words.length && words[j]!.startsWith("-")) j += !words[j]!.includes("=") && VALUE_FLAGS.has(words[j]!) ? 2 : 1;
      if (words[j]) images.push(words[j]!);
    }
  }
  return images;
}

type Step = { uses?: string; run?: string; with?: Record<string, unknown> };
type Job = { steps?: Step[]; container?: string | { image?: string }; services?: Record<string, { image?: string }> };
type Workflow = { jobs?: Record<string, Job>; runs?: { steps?: Step[] } };

/** Every step of a workflow or composite action. */
function stepsOf(doc: Workflow): Step[] {
  return [...Object.values(doc.jobs ?? {}).flatMap((j) => j.steps ?? []), ...(doc.runs?.steps ?? [])];
}

/** The `image=` in a setup-buildx-action step's driver-opts, if any. */
export function buildkitImage(step: Step): string | undefined {
  return /(?:^|[\s,])image=(\S+)/m.exec(shown(step.with?.["driver-opts"] ?? ""))?.[1];
}

/** Docker Hub references in a workflow: any docker.io host, job containers and services, docker run/pull, and the
 *  images setup-buildx-action (moby/buildkit) and setup-qemu-action (tonistiigi/binfmt) pull from Docker Hub by default. */
export function workflowFindings(file: string, text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/^(?!\s*#).*?\b((?:index\.|registry-1\.)?docker\.io\/\S+|registry\.hub\.docker\.com\S*)/gm)) out.push(finding(file, lineOf(text, m.index), m[1]!));
  const doc = load(text) as Workflow;
  for (const [name, job] of Object.entries(doc.jobs ?? {})) {
    const container = typeof job.container === "string" ? job.container : job.container?.image;
    if (container && !container.includes("${{") && isDockerHub(container)) out.push(`${file}: job ${name}: container ${container} is pulled from Docker Hub. ${HOW_TO_FIX}`);
    for (const [service, spec] of Object.entries(job.services ?? {})) {
      if (spec.image && !spec.image.includes("${{") && isDockerHub(spec.image)) out.push(`${file}: job ${name}: service ${service} ${spec.image} is pulled from Docker Hub. ${HOW_TO_FIX}`);
    }
  }
  for (const step of stepsOf(doc)) {
    if (step.uses?.startsWith("docker/setup-buildx-action@") && step.with?.driver !== "docker") {
      const image = buildkitImage(step);
      if (!image || isDockerHub(image))
        out.push(`${file}: docker/setup-buildx-action pulls moby/buildkit from Docker Hub unless driver-opts sets image=<ref>. Set it to the buildkit reference in .github/ci-images/Dockerfile.`);
    }
    if (step.uses?.startsWith("docker/setup-qemu-action@")) {
      const image = step.with?.image as string | undefined;
      if (!image || isDockerHub(image))
        out.push(`${file}: docker/setup-qemu-action pulls tonistiigi/binfmt from Docker Hub unless image: is set. Set it to the binfmt reference in .github/ci-images/Dockerfile.`);
    }
    for (const image of dockerRunImages(step.run ?? "")) {
      if (!image.includes("$") && !OWN_LOCAL_IMAGE.test(image) && isDockerHub(image)) out.push(`${file}: docker run/pull ${image} is pulled from Docker Hub. ${HOW_TO_FIX}`);
    }
  }
  return out;
}

describe("isDockerHub", () => {
  it.each(["node:26", "caddy", "moby/buildkit:buildx-stable-1", "docker.io/library/node:26@sha256:00", "index.docker.io/grafana/grafana", "docker-image://docker.io/docker/dockerfile:1", "docker/dockerfile:1"])(
    "%s is Docker Hub",
    (ref) => expect(isDockerHub(ref)).toBe(true)
  );
  it.each(["mirror.gcr.io/library/node:26", "quay.io/prometheus/prometheus:v3", "ghcr.io/yannh/kubeconform", "mcr.microsoft.com/devcontainers/typescript-node:5", "localhost/tutors/reader", "localhost:5000/x", "public.ecr.aws/docker/library/node"])(
    "%s is not Docker Hub",
    (ref) => expect(isDockerHub(ref)).toBe(false)
  );
});

describe("the detectors find what Docker would pull from Docker Hub", () => {
  it("in a Dockerfile: short and docker.io FROM lines, the syntax directive and COPY --from, but not stages", () => {
    const text = "# syntax=docker/dockerfile:1\nARG BASE=node:26\nFROM ${BASE} AS one\nFROM one AS two\nFROM mirror.gcr.io/library/node:26 AS three\nCOPY --from=one /a /a\nCOPY --from=0 /a /a\nCOPY --from=alpine:3 /b /b\nFROM docker.io/library/caddy:2\n";
    const out = dockerfileFindings("Dockerfile", text);
    expect(out).toHaveLength(4);
    expect(out[0]).toMatch(/^Dockerfile:1: docker\/dockerfile:1 is pulled from Docker Hub \(a reference with no registry host means docker.io\)/);
    expect(out.join("\n")).toContain("Dockerfile:3: ${BASE}");
    expect(out.join("\n")).toContain("alpine:3");
    expect(out.join("\n")).toContain("Dockerfile:9: docker.io/library/caddy:2 is pulled from Docker Hub. Pull it from mirror.gcr.io");
  });

  it("in a compose file, sparing the images Tutors builds itself", () => {
    const text =
      "services:\n  a:\n    image: caddy:2\n  b:\n    image: quay.io/tutors-sdk/tutors-reader:local\n  c:\n    image: ${TUTORS_IMAGE_PREFIX:-quay.io/tutors-sdk/tutors-}live:${TUTORS_TAG:-local}\n  d:\n    image: \"mirror.gcr.io/library/caddy:2\"\n  e:\n    image: tutors/reader:local\n  f:\n    image: ${TUTORS_IMAGE_PREFIX:-tutors/}live:local\n";
    const out = composeFindings("compose.yaml", text);
    expect(out).toHaveLength(3);
    expect(out[0]).toMatch(/^compose\.yaml:3: caddy:2 is pulled from Docker Hub/);
    expect(out[1]).toMatch(/^compose\.yaml:11: tutors\/reader:local is pulled from Docker Hub/);
    expect(out[2]).toMatch(/^compose\.yaml:13: \$\{TUTORS_IMAGE_PREFIX:-tutors\/\}live:local is pulled from Docker Hub/);
  });

  it("short names for the apps' own images, wherever they are written", () => {
    const text = [
      "docker build --build-arg APP_NAME=reader -t tutors/reader:local .",
      "image: ${TUTORS_IMAGE_PREFIX:-tutors/}live:local",
      "tags: tutors-${{ matrix.app }}:scan",
      "pnpm check:container --image \"tutors/${MATRIX_APP}:ci\"",
      "docker build --build-arg APP_NAME=reader -t quay.io/tutors-sdk/tutors-reader:local .",
      "image: ${TUTORS_IMAGE_PREFIX:-quay.io/tutors-sdk/tutors-}live:local",
      'import { x } from "@tutors/reader-lib"; log("[tutors-reader:info]"); pnpm --filter tutors-reader build',
      "a short name such as `tutors/reader` is refused by CRI-O"
    ].join("\n");
    const out = shortAppNames("x.md", text);
    expect(out.map((f) => f.split(": ")[0])).toEqual(["x.md:1", "x.md:2", "x.md:3", "x.md:4"]);
  });

  it("in a workflow: buildx and QEMU defaults, services, containers and docker run", () => {
    const text = [
      "jobs:",
      "  a:",
      "    runs-on: ubuntu-latest",
      "    container: node:26",
      "    services:",
      "      db:",
      "        image: postgres:17",
      "    steps:",
      "      - uses: docker/setup-buildx-action@0000000000000000000000000000000000000000",
      "      - uses: docker/setup-qemu-action@0000000000000000000000000000000000000000",
      "      - run: |",
      "          docker run --rm -v \"$PWD:/w\" -w /w alpine:3 true",
      "          docker run --rm tutors-devcontainer:ci node -v",
      "          docker pull ghcr.io/x/y:1",
      "  b:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: docker/setup-buildx-action@0000000000000000000000000000000000000000",
      "        with:",
      "          driver-opts: image=mirror.gcr.io/moby/buildkit:v1@sha256:00",
      ""
    ].join("\n");
    const out = workflowFindings("w.yml", text);
    expect(out).toHaveLength(5);
    expect(out.join("\n")).toMatch(/container node:26/);
    expect(out.join("\n")).toMatch(/service db postgres:17/);
    expect(out.join("\n")).toMatch(/setup-buildx-action pulls moby\/buildkit/);
    expect(out.join("\n")).toMatch(/setup-qemu-action pulls tonistiigi\/binfmt/);
    expect(out.join("\n")).toMatch(/docker run\/pull alpine:3/);
  });
});

describe("Tutors pulls nothing from Docker Hub", () => {
  it("finds the files it guards", () => {
    expect(dockerfiles).toEqual(expect.arrayContaining(["Dockerfile", ".devcontainer/Dockerfile", ".github/ci-images/Dockerfile"]));
    expect(composeFiles).toEqual(expect.arrayContaining(["compose.yaml", "tests/e2e-stack/compose.yaml"]));
    expect(workflows).toEqual(expect.arrayContaining([".github/workflows/ci.yml", ".github/workflows/image-build.yml"]));
  });

  it("in the Dockerfiles", () => {
    expect(dockerfiles.flatMap((f) => dockerfileFindings(f, read(f)))).toEqual([]);
  });

  it("in the compose files", () => {
    expect(composeFiles.flatMap((f) => composeFindings(f, read(f)))).toEqual([]);
  });

  it("in the workflows and actions", () => {
    expect(workflows.flatMap((f) => workflowFindings(f, read(f)))).toEqual([]);
  });

  it("names the apps' own images quay.io/tutors-sdk/tutors-<app> in every file, so no local name resolves to Docker Hub", () => {
    const text = files.filter(
      (f) =>
        /\.(?:md|ya?ml|json|ts|mts|mjs|js|sh)$|(?:^|\/)Dockerfile$/.test(f) &&
        !/(?:^|\/)(?:static|node_modules)\/|^CHANGELOG\.md$|^docs\/knowledge-graph\/|^tests\/conformance\/(?:no-docker-hub|platform-conformance)\.test\.ts$/.test(f)
    );
    expect(text.length).toBeGreaterThan(100);
    expect(text.flatMap((f) => shortAppNames(f, read(f)))).toEqual([]);
  });
});

describe("the CI tool images match their pins in .github/ci-images/Dockerfile", () => {
  const pins = new Map([...read(".github/ci-images/Dockerfile").matchAll(/^FROM\s+(\S+)\s+AS\s+(\S+)/gm)].map((m) => [m[2]!, m[1]!]));
  const steps = workflows.flatMap((f) => stepsOf(load(read(f)) as Workflow).map((step) => ({ file: f, step })));

  it("pins buildkit, binfmt and k6 by digest", () => {
    for (const name of ["buildkit", "binfmt", "k6"]) expect(pins.get(name), name).toMatch(/^mirror\.gcr\.io\/[\w.-]+\/[\w.-]+:[\w.-]+@sha256:[0-9a-f]{64}$/);
  });

  it("every setup-buildx-action runs that BuildKit", () => {
    const buildx = steps.filter((s) => s.step.uses?.startsWith("docker/setup-buildx-action@"));
    expect(buildx.length).toBeGreaterThan(0);
    for (const { file, step } of buildx) expect(buildkitImage(step), `${file}: copy the buildkit reference from .github/ci-images/Dockerfile`).toBe(pins.get("buildkit"));
  });

  it("every setup-qemu-action installs that binfmt", () => {
    for (const { file, step } of steps.filter((s) => s.step.uses?.startsWith("docker/setup-qemu-action@")))
      expect(step.with?.image, `${file}: copy the binfmt reference from .github/ci-images/Dockerfile`).toBe(pins.get("binfmt"));
  });

  it("the load test runs that k6", () => {
    expect(K6_IMAGE, "tools/scripts/checks/load-test.ts: copy the k6 reference from .github/ci-images/Dockerfile").toBe(pins.get("k6"));
  });
});
