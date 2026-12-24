import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import yaml from "js-yaml";
import { REPO_ROOT, readText, toPosix, walk } from "./lib/repo.ts";
import { SVELTE_ROOTS, inSveltePackage, isWebApp } from "../lib/layout.mjs";
import { byCodeUnit } from "../lib/order.mjs";
import { shown } from "../lib/shown.ts";

/**
 * Container and platform conformance (runway tier J): configuration the code
 * reads is documented where operators set it, and the Kubernetes manifests
 * would be admitted by OpenShift's restricted security context constraints.
 */

/* ---------------- configuration completeness ---------------- */

/** Variables the platform or toolchain provides; nobody configures them. */
export const PLATFORM_ENV: ReadonlySet<string> = new Set([
  "DEV", // Vite build flag
  "SSR", // Vite build flag
  "PROD", // Vite build flag
  "MODE", // Vite build flag
  "BASE_URL", // Vite build flag
  "HOSTNAME", // set by Kubernetes to the pod name
  "NODE_ENV", // set in the Dockerfile runtime stage
  "GIT_SHA", // set in the Dockerfile runtime stage from the build arg; answered by GET /version
  "BUILD_DATE", // set in the Dockerfile runtime stage from the build arg; answered by GET /version
  // Set only by the release harness to freeze the server clock. Deliberately NOT in
  // operate/deploy/k8s: a manifest must never carry it (repoFrozenClockFindings enforces that).
  "HARNESS_NOW"
]);

const ENV_READ_PATTERNS = [
  // env.X, env?.X, process.env.X, import.meta.env.X, serverEnv()).X
  /(?:\benv|Env\(\)\)*|\bprocess\.env|\bimport\.meta\.env)\??\.([A-Z][A-Z0-9_]+)\b/g,
  // env["X"]
  /\benv\[\s*["']([A-Z][A-Z0-9_]+)["']\s*\]/g
];

/** Environment variables a source file reads, including `$env/static/*` named imports. */
export function envVarsRead(text: string): string[] {
  const names = new Set<string>();
  for (const pattern of ENV_READ_PATTERNS) for (const match of text.matchAll(pattern)) names.add(match[1]);
  for (const match of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']\$env\/static\/(?:public|private)["']/g)) {
    for (const name of match[1].split(",").map((part) => part.trim().split(/(?<!\s)\s+as\s+/)[0])) {
      if (/^[A-Z][A-Z0-9_]+$/.test(name)) names.add(name);
    }
  }
  return [...names];
}

/** Keys in a dotenv file, whether or not they have a value. */
export function dotenvKeys(text: string): Set<string> {
  return new Set([...text.matchAll(/^[^\S\n\r\u2028\u2029]*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]));
}

/** Keys a set of Kubernetes YAML files would put into a container's environment. */
export function k8sEnvKeys(files: { file: string; text: string }[]): Set<string> {
  const keys = new Set<string>();
  for (const { text } of files) {
    for (const doc of yaml.loadAll(text) as Record<string, unknown>[]) {
      if (!doc || typeof doc !== "object") continue;
      if (doc.kind === "ConfigMap" || doc.kind === "Secret") {
        for (const field of ["data", "stringData"]) {
          Object.keys((doc[field] as object | undefined) ?? {}).forEach((key) => keys.add(key));
        }
      }
    }
    // JSON patches in kustomizations: `path: /data/KEY`
    for (const match of text.matchAll(/path:\s*\/(?:string)?[dD]ata\/([A-Z][A-Z0-9_]+)/g)) keys.add(match[1]);
  }
  return keys;
}

export function configCompletenessFindings(
  sources: { file: string; text: string }[],
  documented: { envExample: Set<string>; k8s: Set<string> }
): string[] {
  const readers = new Map<string, Set<string>>();
  for (const { file, text } of sources) {
    for (const name of envVarsRead(text)) {
      if (PLATFORM_ENV.has(name)) continue;
      if (!readers.has(name)) readers.set(name, new Set());
      readers.get(name)!.add(file);
    }
  }
  const findings: string[] = [];
  for (const [name, files] of [...readers].sort(([a], [b]) => a.localeCompare(b))) {
    const where = [...files].sort(byCodeUnit)[0];
    if (!documented.envExample.has(name)) findings.push(`undocumented-env: .env.example: ${name} (read in ${where})`);
    if (!documented.k8s.has(name)) findings.push(`undocumented-env: operate/deploy/k8s: ${name} (read in ${where})`);
  }
  return findings;
}

export function repoConfigCompletenessFindings(root: string = REPO_ROOT): string[] {
  const sourceRoots = [
    ...readdirSync(join(root, "src/apps"))
      .filter(isWebApp)
      .map((app) => join(root, "src/apps", app, "src")),
    ...SVELTE_ROOTS.map((dir) => join(root, dir))
  ];
  const sources = sourceRoots
    .flatMap((dir) => walk(dir, (name) => /\.(ts|js|svelte)$/.test(name) && !/\.(test|spec)\.ts$/.test(name)))
    .filter((path) => !/[\\/](__tests__|tests)[\\/]/.test(path))
    .filter((path) => toPosix(path, root).startsWith("src/apps/") || inSveltePackage(toPosix(path, root)))
    // Build-time config (the shared Vite/SvelteKit helpers): read while the
    // image is built, never by a running pod, so outside the runtime env contract.
    .filter((path) => !/[\\/]src[\\/]platform[\\/]app-config[\\/]/.test(path))
    .map((path) => ({ file: toPosix(path, root), text: readText(path) }));
  const k8sFiles = walk(join(root, "operate/deploy/k8s"), (name) => /\.ya?ml(\.example)?$/.test(name)).map((path) => ({
    file: toPosix(path, root),
    text: readText(path)
  }));
  return configCompletenessFindings(sources, {
    envExample: dotenvKeys(readText(join(root, ".env.example"))),
    k8s: k8sEnvKeys(k8sFiles)
  });
}

/**
 * `HARNESS_NOW` freezes the server clock for the release harness. The image
 * always runs with NODE_ENV=production, so the variable's absence is the only
 * guard: no deployment manifest or compose file in this repo may mention it.
 */
export function frozenClockFindings(files: { file: string; text: string }[]): string[] {
  return files.filter(({ text }) => /\bHARNESS_NOW\b/.test(text)).map(({ file }) => `frozen-clock-in-deployment: ${file}: HARNESS_NOW`);
}

export function repoFrozenClockFindings(root: string = REPO_ROOT): string[] {
  const files = [
    ...walk(join(root, "operate/deploy"), (name) => /\.(ya?ml|json|env)(\.example)?$/.test(name)),
    ...["compose.yaml", "operate/observability/compose.yaml"].map((name) => join(root, name)).filter((path) => existsSync(path))
  ];
  return frozenClockFindings(files.map((path) => ({ file: toPosix(path, root), text: readText(path) })));
}

/* ---------------- request body limit ---------------- */

/**
 * The image runs every app under adapter-node, which answers 413 to a request body larger than
 * BODY_SIZE_LIMIT before any route reads it. Its default is 512K, so a route that accepts more (the
 * reader's whiteboard save takes 4 MiB) never saw the larger bodies in a container. The Dockerfile's
 * runtime stage sets the limit, the one place every container, compose service and Kubernetes pod gets
 * it from, to the largest limit an app's route passes to `readJson`: each app's limit covers its routes
 * and stays no larger than the largest of them. Each route's own limit is still the guard that counts.
 */
const ADAPTER_NODE_DEFAULT_BODY_SIZE_LIMIT = "512K";

/** BODY_SIZE_LIMIT in bytes, parsed as adapter-node 6 parses it: a number with an optional K, M or G suffix. NaN if invalid. */
export function parseBodySize(value: string): number {
  const multiplier = ({ K: 1024, M: 1024 * 1024, G: 1024 * 1024 * 1024 } as Record<string, number>)[value.at(-1)?.toUpperCase() ?? ""];
  return multiplier ? Number(value.slice(0, -1)) * multiplier : Number(value);
}

/** The variables the Dockerfile's runtime stage (`FROM … AS runtime` up to the next FROM) sets with ENV. */
export function runtimeStageEnv(dockerfile: string): Record<string, string> {
  const text = dockerfile.replace(/\\\r?\n\s*/g, " ");
  const start = text.search(/^FROM\s+\S+\s+AS\s+runtime\b/im);
  if (start < 0) return {};
  const rest = text.slice(start);
  const next = rest.slice(1).search(/^FROM\s/im);
  const stage = next < 0 ? rest : rest.slice(0, next + 1);
  const env: Record<string, string> = {};
  for (const line of stage.matchAll(/^ENV\s+((?:\S.*)?)$/gim)) {
    for (const pair of line[1]!.matchAll(/(?<![A-Za-z0-9_])[0-9]*([A-Za-z_][A-Za-z0-9_]*)=("[^"]*"|\S*)/g)) env[pair[1]!] = pair[2]!.replace(/^"(.*)"$/, "$1");
  }
  return env;
}

/** One body limit a route passes to `readJson`: in bytes, or undefined when the expression cannot be measured. */
interface RouteBodyLimit {
  app: string;
  file: string;
  expression: string;
  bytes?: number;
}

/** A byte count written as integers joined by `*`, or a `const` of that form in the same file. */
function bytesOf(expression: string, text: string): number | undefined {
  const product = (expr: string) =>
    /^\d[\d_]*(?:\s*\*\s*\d[\d_]*)*$/.test(expr) ? expr.split("*").reduce((n, part) => n * Number(part.trim().replaceAll("_", "")), 1) : undefined;
  const direct = product(expression);
  if (direct !== undefined || !/^[A-Za-z_$][\w$]*$/.test(expression)) return direct;
  const declared = new RegExp(`\\bconst\\s+${expression}\\s*(?::\\s*number\\s*)?=\\s*([^;\\n]+)`).exec(text);
  return declared ? product(declared[1]!.trim()) : undefined;
}

/** An argument as `\s*([^,()]+?)\s*\)` captured it: trimmed, or its last character when it is all whitespace. */
const argument = (raw: string) => raw.trim() || raw.slice(-1);

/**
 * The body limits an app's server code passes to `readJson(request, maxBytes)`; a call without a limit takes the
 * default its definition declares (`maxBytes = 64 * 1024`).
 */
export function routeBodyLimits(app: string, files: { file: string; text: string }[]): RouteBodyLimit[] {
  const definition = files
    .map(({ file, text }) => ({ file, text, match: /\bfunction\s+readJson\s*\([^,()]*,\s*maxBytes\s*=([^,()]+)\)/.exec(text) }))
    .find((d) => d.match);
  const limits: RouteBodyLimit[] = [];
  for (const { file, text } of files) {
    for (const call of text.matchAll(/\breadJson\s*\([^,()]+(?:,([^()]+))?\)/g)) {
      const before = text.slice(0, call.index);
      if (before.trimEnd() !== before && before.trimEnd().endsWith("function")) continue; // the definition, not a call
      if (call[1] !== undefined) {
        const limit = argument(call[1]);
        limits.push({ app, file, expression: limit, bytes: bytesOf(limit, text) });
      } else if (definition) {
        const limit = argument(definition.match![1]!);
        limits.push({ app, file, expression: limit, bytes: bytesOf(limit, definition.text) });
      } else {
        limits.push({ app, file, expression: "the default of a readJson this app does not define" });
      }
    }
  }
  return limits;
}

export function bodySizeFindings(imageLimit: string | undefined, routes: RouteBodyLimit[], overrides: string[]): string[] {
  const findings = routes
    .filter((r) => r.bytes === undefined)
    .map((r) => `body-size: ${r.file}: cannot measure the readJson limit ${r.expression}: write it as a byte count (4 * 1024 * 1024) or a const in the same file`);
  findings.push(...overrides.map((file) => `body-size: ${file} sets BODY_SIZE_LIMIT, which overrides the image's: set it only in the Dockerfile's runtime stage`));
  const value = imageLimit ?? ADAPTER_NODE_DEFAULT_BODY_SIZE_LIMIT;
  const label = imageLimit === undefined ? `unset (adapter-node's default ${value})` : value;
  const limit = parseBodySize(value);
  if (!Number.isFinite(limit) || limit <= 0) return [...findings, `body-size: Dockerfile: BODY_SIZE_LIMIT ${JSON.stringify(value)} is not a size adapter-node accepts`];
  const measured = routes.filter((r): r is RouteBodyLimit & { bytes: number } => r.bytes !== undefined);
  const largest = new Map<string, RouteBodyLimit & { bytes: number }>();
  for (const r of measured) if (r.bytes > (largest.get(r.app)?.bytes ?? -1)) largest.set(r.app, r);
  for (const [app, r] of [...largest].sort(([a], [b]) => a.localeCompare(b))) {
    if (r.bytes > limit) {
      findings.push(`body-size: ${app}: ${r.file} accepts ${r.bytes} bytes, but the image's BODY_SIZE_LIMIT is ${label} (${limit} bytes), so adapter-node answers 413 to larger bodies first: raise it in the Dockerfile's runtime stage`);
    }
  }
  const top = [...largest.values()].sort((a, b) => b.bytes - a.bytes)[0];
  if (imageLimit !== undefined && top && limit > top.bytes) {
    findings.push(`body-size: Dockerfile: BODY_SIZE_LIMIT ${value} (${limit} bytes) is above the largest route limit, ${top.bytes} bytes in ${top.file}: lower it to match`);
  }
  return findings;
}

export function repoBodySizeFindings(root: string = REPO_ROOT): string[] {
  const routes = readdirSync(join(root, "src/apps"))
    .filter(isWebApp)
    .flatMap((app) => {
      const files = walk(join(root, "src/apps", app, "src"), (name) => /\.(ts|js)$/.test(name) && !/\.(test|spec)\.ts$/.test(name)).map((path) => ({
        file: toPosix(path, root),
        text: readText(path)
      }));
      return routeBodyLimits(app, files);
    });
  // Deployment files only (never a real .env): a BODY_SIZE_LIMIT in any of them would replace the image's.
  const deployment = [
    ...walk(join(root, "operate/deploy"), (name) => /\.ya?ml$|\.example$/.test(name)),
    ...[".env.example", "compose.yaml", "operate/observability/compose.yaml", "tests/e2e-stack/compose.yaml"].map((name) => join(root, name))
  ].filter((path) => existsSync(path));
  const overrides = deployment.filter((path) => /\bBODY_SIZE_LIMIT\b/.test(readText(path))).map((path) => toPosix(path, root));
  return bodySizeFindings(runtimeStageEnv(readText(join(root, "Dockerfile"))).BODY_SIZE_LIMIT, routes, overrides);
}

/* ---------------- manifest policy ---------------- */

type Obj = Record<string, unknown>;

const WORKLOAD_KINDS = new Set(["Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob"]);

function podSpecOf(doc: Obj): Obj | undefined {
  const spec = doc.spec as Obj | undefined;
  if (doc.kind === "CronJob") return ((((spec?.jobTemplate as Obj)?.spec as Obj)?.template as Obj)?.spec as Obj) ?? undefined;
  return ((spec?.template as Obj)?.spec as Obj) ?? undefined;
}

export interface PolicyOptions {
  /** When set, every image must carry exactly this tag (the release the manifests describe). */
  expectedTag?: string;
  /** When set, every image must be pinned by digest, not by tag alone (how the deploy overlays render). */
  requireDigest?: boolean;
}

/** Split `registry:5000/org/app:1.2.3@sha256:...` into repository, tag and digest. */
export function parseImage(image: string): { repository: string; tag?: string; digest?: string } {
  const [withoutDigest, digest] = image.split("@");
  const slash = withoutDigest.lastIndexOf("/");
  const colon = withoutDigest.lastIndexOf(":");
  if (colon > slash) return { repository: withoutDigest.slice(0, colon), tag: withoutDigest.slice(colon + 1), digest };
  return { repository: withoutDigest, digest };
}

/**
 * Why a repository path cannot be pulled reliably, if it cannot. CRI-O (and so
 * OpenShift) refuses or guesses at short names, so the registry host must be
 * spelled out; and Quay repositories are exactly `quay.io/<org>/<repo>`, with
 * no nested path segments.
 */
export function imageRepositoryFinding(repository: string): string | undefined {
  const segments = repository.split("/");
  const host = segments[0];
  const qualified = segments.length > 1 && (host.includes(".") || host.includes(":") || host === "localhost");
  if (!qualified) return "unqualified-image";
  if (host === "quay.io" && segments.length !== 3) return "quay-nested-repository";
  return undefined;
}

/**
 * Policies a workload must satisfy to run under OpenShift's `restricted-v2`
 * SCC and to be operable: registry-qualified, pinned images, requests and limits, probes, and a
 * locked-down security context. Findings are `rule: Kind/name[/container]: detail`.
 */
export function manifestPolicyFindings(docs: Obj[], options: PolicyOptions = {}): string[] {
  const findings: string[] = [];
  for (const doc of docs) {
    if (!doc || !WORKLOAD_KINDS.has(doc.kind as string)) continue;
    const name = `${shown(doc.kind)}/${shown((doc.metadata as Obj | undefined)?.name ?? "?")}`;
    const pod = podSpecOf(doc);
    if (!pod) {
      findings.push(`no-pod-spec: ${name}`);
      continue;
    }
    const podSecurity = (pod.securityContext as Obj | undefined) ?? {};
    for (const flag of ["hostNetwork", "hostPID", "hostIPC"]) {
      if (pod[flag] === true) findings.push(`host-namespace: ${name}: ${flag}`);
    }
    for (const volume of (pod.volumes as Obj[] | undefined) ?? []) {
      if (volume.hostPath) findings.push(`host-path-volume: ${name}: ${shown(volume.name)}`);
    }
    if (pod.automountServiceAccountToken !== false) findings.push(`service-account-token-mounted: ${name}`);

    const containers = [...((pod.initContainers as Obj[] | undefined) ?? []), ...((pod.containers as Obj[] | undefined) ?? [])];
    const initNames = new Set(((pod.initContainers as Obj[] | undefined) ?? []).map((c) => c.name));
    for (const container of containers) {
      const where = `${name}/${shown(container.name)}`;
      const image = parseImage(shown(container.image ?? ""));
      const repositoryFinding = imageRepositoryFinding(image.repository);
      if (repositoryFinding) findings.push(`${repositoryFinding}: ${where}: ${shown(container.image)}`);
      if (!image.digest && (!image.tag || image.tag === "latest")) {
        findings.push(`unpinned-image: ${where}: ${shown(container.image)}`);
      } else if (options.expectedTag && !image.digest && image.tag !== options.expectedTag) {
        findings.push(`image-tag-not-release: ${where}: ${shown(container.image)} (expected tag ${options.expectedTag})`);
      }
      if (options.requireDigest && !image.digest) findings.push(`image-not-digest-pinned: ${where}: ${shown(container.image)}`);

      const resources = (container.resources as Obj | undefined) ?? {};
      const requests = (resources.requests as Obj | undefined) ?? {};
      const limits = (resources.limits as Obj | undefined) ?? {};
      if (!requests.cpu || !requests.memory) findings.push(`missing-requests: ${where}`);
      if (!limits.memory) findings.push(`missing-memory-limit: ${where}`);

      if (!initNames.has(container.name)) {
        if (!container.livenessProbe) findings.push(`missing-liveness-probe: ${where}`);
        if (!container.readinessProbe) findings.push(`missing-readiness-probe: ${where}`);
      }

      const security = (container.securityContext as Obj | undefined) ?? {};
      const effective = (key: string) => (key in security ? security[key] : podSecurity[key]);
      if (security.privileged === true) findings.push(`privileged: ${where}`);
      if (security.allowPrivilegeEscalation !== false) findings.push(`privilege-escalation-allowed: ${where}`);
      if (security.readOnlyRootFilesystem !== true) findings.push(`writable-root-filesystem: ${where}`);
      const drop = (((security.capabilities as Obj | undefined)?.drop as string[] | undefined) ?? []).map((c) => c.toUpperCase());
      if (!drop.includes("ALL")) findings.push(`capabilities-not-dropped: ${where}`);
      if (effective("runAsNonRoot") !== true) findings.push(`may-run-as-root: ${where}`);
      // restricted-v2 assigns a UID from the namespace range; a fixed UID outside it is rejected.
      if (effective("runAsUser") !== undefined) findings.push(`fixed-run-as-user: ${where}: ${shown(effective("runAsUser"))}`);
      const seccomp = (effective("seccompProfile") as Obj | undefined)?.type;
      if (seccomp !== "RuntimeDefault" && seccomp !== "Localhost") findings.push(`missing-seccomp-profile: ${where}`);
    }
  }
  return findings.sort(byCodeUnit);
}

/* ---------------- entry point policy ---------------- */

const asList = (value: unknown): Obj[] => (Array.isArray(value) ? (value as Obj[]) : []);

/**
 * Policies for the external entry point (OpenShift Route or Ingress) of one
 * rendered kustomization. The trusted proxy supplies the request origin, so its
 * host must match `TUTORS_ORIGIN` deployment metadata; the
 * backend must be a Service port that is actually rendered (a component applied
 * inside an overlay misses the name prefix); a Route must terminate TLS and
 * redirect plain HTTP. Findings are `rule: Kind/name: detail`.
 */
export function entryPointPolicyFindings(docs: Obj[]): string[] {
  const findings: string[] = [];
  const objects = docs.filter((doc) => doc && typeof doc === "object");
  const origins = objects
    .filter((doc) => doc.kind === "ConfigMap")
    .map((doc) => (doc.data as Obj | undefined)?.TUTORS_ORIGIN)
    .filter((origin): origin is string => typeof origin === "string" && origin !== "");
  const originHosts = new Set(origins.map((origin) => (URL.canParse(origin) ? new URL(origin).hostname : origin)));
  const servicePorts = new Map<string, Set<string>>();
  for (const doc of objects.filter((doc) => doc.kind === "Service")) {
    const ports = asList((doc.spec as Obj | undefined)?.ports).flatMap((port) => [port.name, port.port, port.targetPort]);
    servicePorts.set(String((doc.metadata as Obj | undefined)?.name), new Set(ports.filter((p) => p !== undefined).map(String)));
  }

  const checkHost = (name: string, host: unknown) => {
    if (typeof host !== "string" || host === "") findings.push(`entry-point-without-host: ${name}`);
    else if (!originHosts.has(host)) findings.push(`host-not-origin: ${name}: ${host} (TUTORS_ORIGIN is ${origins.join(", ") || "not set"})`);
  };
  const checkBackend = (name: string, service: unknown, port: unknown) => {
    const ports = servicePorts.get(String(service));
    if (!ports) findings.push(`backend-service-not-rendered: ${name}: ${shown(service)}`);
    else if (port === undefined || !ports.has(shown(port))) findings.push(`backend-port-not-on-service: ${name}: ${shown(service)}:${shown(port)}`);
  };

  for (const doc of objects) {
    const name = `${shown(doc.kind)}/${shown((doc.metadata as Obj | undefined)?.name ?? "?")}`;
    const spec = (doc.spec as Obj | undefined) ?? {};
    if (doc.kind === "Route" && String(doc.apiVersion).startsWith("route.openshift.io/")) {
      checkHost(name, spec.host);
      const to = (spec.to as Obj | undefined) ?? {};
      if (to.kind !== "Service") findings.push(`backend-service-not-rendered: ${name}: ${shown(to.kind)}/${shown(to.name)}`);
      else checkBackend(name, to.name, (spec.port as Obj | undefined)?.targetPort);
      const tls = spec.tls as Obj | undefined;
      if (!tls?.termination) findings.push(`route-without-tls: ${name}`);
      // Passthrough routes carry no plain-HTTP listener to redirect.
      else if (tls.termination !== "passthrough" && tls.insecureEdgeTerminationPolicy !== "Redirect") {
        findings.push(`route-insecure-not-redirected: ${name}: ${shown(tls.insecureEdgeTerminationPolicy ?? "unset")}`);
      }
    }
    if (doc.kind === "Ingress" && String(doc.apiVersion).startsWith("networking.k8s.io/")) {
      if (!spec.ingressClassName) findings.push(`ingress-without-class: ${name}`);
      const rules = asList(spec.rules);
      if (rules.length === 0) findings.push(`entry-point-without-host: ${name}`);
      if (spec.defaultBackend) findings.push(`ingress-default-backend: ${name}: answers for every host, not only TUTORS_ORIGIN`);
      for (const rule of rules) {
        checkHost(name, rule.host);
        for (const path of asList((rule.http as Obj | undefined)?.paths)) {
          const service = ((path.backend as Obj | undefined)?.service as Obj | undefined) ?? {};
          const port = (service.port as Obj | undefined) ?? {};
          checkBackend(name, service.name, port.name ?? port.number);
        }
      }
      const ruleHosts = new Set(rules.map((rule) => rule.host));
      for (const tls of asList(spec.tls)) {
        const hosts = (tls.hosts as string[] | undefined) ?? [];
        if (!tls.secretName) findings.push(`ingress-tls-without-secret: ${name}`);
        for (const host of ruleHosts) if (!hosts.includes(host as string)) findings.push(`ingress-tls-host-mismatch: ${name}: ${shown(host)} not in tls hosts`);
      }
    }
  }
  return findings.sort(byCodeUnit);
}

/* ---------------- rendering ---------------- */

/** Render one kustomization with whichever of `kustomize` or `kubectl kustomize` is installed. */
export function renderKustomization(dir: string): string {
  const attempts: [string, string[]][] = [
    ["kustomize", ["build", dir]],
    ["kubectl", ["kustomize", dir]]
  ];
  const errors: string[] = [];
  for (const [command, args] of attempts) {
    try {
      return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      errors.push(`${command}: ${(error as Error).message.split("\n")[0]}`);
    }
  }
  throw new Error(`Could not render ${dir}. Install kustomize or kubectl.\n${errors.join("\n")}`);
}

export function overlayDirs(root: string = REPO_ROOT): string[] {
  const overlays = join(root, "operate/deploy/k8s/overlays");
  return readdirSync(overlays)
    .map((name) => join(overlays, name))
    .filter((dir) => existsSync(join(dir, "kustomization.yaml")))
    .sort();
}

/**
 * Substrate variants: an overlay plus its entry point component, laid out as
 * `operate/deploy/k8s/variants/<substrate>/<app>`.
 */
export function variantDirs(root: string = REPO_ROOT): string[] {
  const variants = join(root, "operate/deploy/k8s/variants");
  if (!existsSync(variants)) return [];
  return readdirSync(variants, { withFileTypes: true })
    .filter((substrate) => substrate.isDirectory())
    .flatMap((substrate) => readdirSync(join(variants, substrate.name)).map((app) => join(variants, substrate.name, app)))
    .filter((dir) => existsSync(join(dir, "kustomization.yaml")))
    .sort();
}
