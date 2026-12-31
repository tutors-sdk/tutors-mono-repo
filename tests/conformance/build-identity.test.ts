import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import type { Warning } from "svelte/compiler";
import { afterEach, describe, expect, it, vi } from "vitest";
import { variables } from "../../src/platform/app-config/src/env.js";
import { createSvelteKitOptions } from "../../src/platform/app-config/src/svelte.js";
import {
  APPS,
  buildIdentityFindings,
  identityLeaks,
  linkedAssets,
  versionFindings,
  type BuildIdentity,
  type Sample
} from "../../tools/scripts/checks/build-identity.ts";
import { REPO_ROOT, readText, toPosix, walk } from "../../tools/scripts/checks/lib/repo.ts";
import { isWebApp } from "../../tools/scripts/lib/layout.mjs";

/**
 * Build identity (commit, build date) is answered by GET /version and nowhere
 * else, on every app. The release harness masks that one route; a sha anywhere
 * else is permanent noise in every comparison. The built-output half of this
 * (real servers, real bundles) is `pnpm check:build-identity`, and the same crawl
 * runs against the image in `pnpm check:container`.
 */
const identity: BuildIdentity = {
  revision: "f00dcafe5eed1e55ab1e0ddba11c0ffeedeadd0c",
  built: "2031-02-03T04:05:06Z",
  version: "16.2.2"
};

const sample = (overrides: Partial<Sample> & Pick<Sample, "path">): Sample => ({ status: 200, headers: [], body: "", kind: "html", ...overrides });

describe("GET /version on every app", () => {
  it.each(APPS)("%s serves /version through the shared runtime seam", (app) => {
    const source = readText(join(REPO_ROOT, "src/apps", app, "src", "routes", "version", "+server.ts"));
    expect(source).toMatch(/export const GET\b/);
    expect(source).toContain(`versionEndpoint({ app: "tutors-${app}"`);
    expect(source).toContain('from "@tutors/runtime"');
  });

  it("the apps this check covers are the apps in the repo", () => {
    const apps = walk(join(REPO_ROOT, "src/apps"), (name) => name === "package.json")
      .map((file) => toPosix(join(file, ".."), join(REPO_ROOT, "src/apps")))
      .filter((app) => isWebApp(app.split("/")[0]));
    expect([...apps].sort()).toEqual([...APPS].sort());
  });

  it("every app reports the release version, because each bakes APP_VERSION from its own manifest", () => {
    // `createViteConfig` reads the calling app's package.json, so a release that bumps only the root
    // manifest ships apps that report the version before it - in /version, in the footer and in the
    // startup log. 16.2.3 went out that way. The overlay tags are checked elsewhere; this is the half
    // of the version that the running app speaks for itself.
    const version = (manifest: string) => JSON.parse(readText(join(REPO_ROOT, manifest))).version as string;
    const release = version("package.json");
    expect(Object.fromEntries(APPS.map((app) => [app, version(join("src/apps", app, "package.json"))]))).toEqual(
      Object.fromEntries(APPS.map((app) => [app, release]))
    );
  });
});

const SHARED_SVELTE_CONFIG = "src/platform/app-config/src/svelte.js";

describe("shared SvelteKit options", () => {
  it("declares environment variables as dynamic, with only PUBLIC_ values exposed", () => {
    for (const [name, config] of Object.entries(variables)) {
      expect("static" in config).toBe(false);
      expect("public" in config && config.public).toBe(name.startsWith("PUBLIC_"));
      expect(config.schema).toBeDefined();
    }
    expect(variables.PRIVATE_AUTH_SECRET).toBeDefined();
    for (const app of APPS) {
      expect(readText(join(REPO_ROOT, "src/apps", app, "src/env.js"))).toContain("@tutors/app-config/env");
    }
  });
  it("preserves the Node/auto choice, repo environment and warning handler", () => {
    const saved = process.env.SVELTEKIT_ADAPTER;
    try {
      delete process.env.SVELTEKIT_ADAPTER;
      expect(createSvelteKitOptions().adapter?.name).toBe("@sveltejs/adapter-auto");
      process.env.SVELTEKIT_ADAPTER = "node";
      const options = createSvelteKitOptions();
      expect(options.adapter?.name).toBe("@sveltejs/adapter-node");
      expect(options.env).toEqual({ dir: "../../.." });
      const warn = vi.fn();
      options.onwarn?.({ code: "state_referenced_locally" } as Warning, warn);
      expect(warn).not.toHaveBeenCalled();
      const warning = { code: "other" } as Warning;
      options.onwarn?.(warning, warn);
      expect(warn).toHaveBeenCalledWith(warning);
      expect(createSvelteKitOptions({ env: { dir: "/fixture" } }).env).toEqual({ dir: "/fixture" });
    } finally {
      if (saved === undefined) delete process.env.SVELTEKIT_ADAPTER;
      else process.env.SVELTEKIT_ADAPTER = saved;
    }
  });
});

describe("the sources that read build identity", () => {
  const isSource = (name: string) => /\.(ts|svelte|js)$/.test(name);
  const sources = walk(join(REPO_ROOT, "src"), isSource)
    .map((file) => toPosix(file))
    .filter((file) => !file.includes("/static/") && !file.includes("/__tests__/") && !/\.(test|spec)\./.test(file));

  it("are the runtime package, the /version routes and the shared build config, and nothing else", () => {
    const readers = sources
      .filter((file) => !file.startsWith("src/platform/runtime/"))
      .filter((file) => /\b(GIT_SHA|BUILD_DATE)\b|\bversionInfo\b|\bversionEndpoint\b/.test(readText(join(REPO_ROOT, file))));
    expect(readers.sort()).toEqual([...APPS.map((app) => `src/apps/${app}/src/routes/version/+server.ts`), SHARED_SVELTE_CONFIG].sort());
  });

  it.each(APPS)("%s takes its SvelteKit config from the shared helper", (app) => {
    const config = readText(join(REPO_ROOT, "src/apps", app, "vite.config.ts"));
    expect(config).toMatch(/from ["']@tutors\/app-config\/vite["']/);
    expect(config).not.toMatch(/\bkit\s*:/);
  });

  it("names every app's SvelteKit build after a hash of the commit, never the commit", () => {
    const config = readText(join(REPO_ROOT, SHARED_SVELTE_CONFIG));
    // The build name is served in /_app/version.json and compiled into the client bundle.
    expect(config).not.toMatch(/name:\s*gitSha\b/);
    expect(config).toMatch(/createHash\('sha256'\)\.update\(gitSha\)/);
    expect(config).toMatch(/version:\s*\{\s*name:\s*buildName\s*\}/);
  });

  it("names a Netlify build after its commit too (COMMIT_REF when there is no GIT_SHA)", async () => {
    // tutors.dev is deployed by hand from Netlify; without this its build is named after the clock and says nothing
    // about what it runs (release harness rollback report, tutors-sdk/tutors-release-harness#38).
    const load = async (env: Record<string, string | undefined>) => {
      const saved = { GIT_SHA: process.env.GIT_SHA, COMMIT_REF: process.env.COMMIT_REF };
      Object.assign(process.env, env);
      for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
      try {
        return createSvelteKitOptions().version?.name;
      } finally {
        for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
      }
    };
    const hash = (sha: string) => createHash("sha256").update(sha).digest("hex").slice(0, 16);
    expect(await load({ GIT_SHA: undefined, COMMIT_REF: identity.revision })).toBe(hash(identity.revision));
    expect(await load({ GIT_SHA: "0".repeat(40), COMMIT_REF: identity.revision })).toBe(hash("0".repeat(40)));
    expect(await load({ GIT_SHA: "unknown", COMMIT_REF: undefined })).toBeUndefined();
  });
});

describe("identityLeaks", () => {
  it("finds the commit, its short form and the build date in a header", () => {
    for (const value of [identity.revision, identity.revision.slice(0, 12), identity.built]) {
      const findings = identityLeaks(sample({ path: "/", headers: [["x-build", `build ${value}`]] }), identity);
      expect(findings).toEqual([expect.stringContaining("a response header carries")]);
    }
  });

  it("finds the commit and the build date in a page, an error page, a script and a JSON file", () => {
    expect(identityLeaks(sample({ path: "/", body: `<meta name="generator" content="${identity.revision}">` }), identity)).toHaveLength(1);
    expect(identityLeaks(sample({ path: "/nope", status: 404, body: `Built ${identity.built}` }), identity)).toHaveLength(1);
    expect(identityLeaks(sample({ path: "/_app/immutable/entry/app.js", kind: "asset", body: `const v="${identity.revision}"` }), identity)).toHaveLength(1);
    expect(identityLeaks(sample({ path: "/_app/version.json", kind: "asset", body: JSON.stringify({ version: identity.revision }) }), identity)).toHaveLength(1);
  });

  it("lets /version, and only /version, carry the identity", () => {
    const body = JSON.stringify({ revision: identity.revision, built: identity.built, version: identity.version });
    expect(identityLeaks(sample({ path: "/version", kind: "other", body }), identity)).toEqual([]);
    expect(identityLeaks(sample({ path: "/healthz", kind: "other", body }), identity).length).toBeGreaterThan(0);
  });

  it("lets the release version appear in the marked footer element and in compiled scripts, and nowhere else", () => {
    const footer = `<p class="pl-4" data-tutors-build="version">Tutors v:${identity.version}</p>`;
    expect(identityLeaks(sample({ path: "/", body: `<body>${footer}</body>` }), identity)).toEqual([]);
    expect(identityLeaks(sample({ path: "/_app/immutable/chunks/x.js", kind: "asset", body: `"v:${identity.version}"` }), identity)).toEqual([]);
    expect(identityLeaks(sample({ path: "/", body: `<body>${footer}<span>v${identity.version}</span></body>` }), identity)).toEqual([
      expect.stringContaining("outside data-tutors-build")
    ]);
    expect(identityLeaks(sample({ path: "/", headers: [["x-app-version", identity.version]] }), identity)).toEqual([expect.stringContaining("release version")]);
  });

  it("does not mistake a longer number for the release version", () => {
    expect(identityLeaks(sample({ path: "/", body: "<p>116.2.20 and 16.2.2.1</p>" }), identity)).toEqual([]);
  });

  it("has nothing to search for when the image was built without an identity", () => {
    const unknown: BuildIdentity = { revision: "unknown", built: "unknown", version: identity.version };
    expect(identityLeaks(sample({ path: "/", body: "unknown unknown" }), unknown)).toEqual([]);
  });
});

describe("linkedAssets", () => {
  it("lists same-origin scripts, stylesheets, preloads, manifests and icons, and not other origins", () => {
    const html = [
      '<link rel="icon" href="/favicon.png">',
      '<link href="/_app/immutable/entry/start.abc.js" rel="modulepreload">',
      '<link rel="stylesheet" href="./_app/immutable/assets/0.css">',
      '<script src="/app.js"></script>',
      '<link rel="stylesheet" href="https://cdn.example/x.css">',
      '<link rel="canonical" href="/somewhere">'
    ].join("\n");
    expect(linkedAssets(html).sort()).toEqual(["/_app/immutable/assets/0.css", "/_app/immutable/entry/start.abc.js", "/app.js", "/favicon.png"]);
  });
});

describe("versionFindings", () => {
  it("wants a 200 JSON answer carrying the identity it was started with", () => {
    const body = JSON.stringify({ app: "tutors-reader", version: identity.version, revision: identity.revision, built: identity.built, clock: "system" });
    expect(versionFindings(sample({ path: "/version", kind: "other", body }), identity)).toEqual([]);
    expect(versionFindings(sample({ path: "/version", kind: "other", status: 404 }), identity)).toEqual(["version: GET /version returned 404"]);
    expect(versionFindings(sample({ path: "/version", kind: "other", body: "<html>" }), identity)).toEqual(["version: GET /version did not answer JSON"]);
    expect(versionFindings(sample({ path: "/version", kind: "other", body: body.replace(identity.revision, "other") }), identity)).toEqual([
      expect.stringContaining("revision is")
    ]);
    expect(versionFindings(undefined)).toEqual(["version: GET /version was not probed"]);
  });
});

/** A stand-in app: answers /version and one page, and can be told to leak into a header, the error page or version.json. */
describe("buildIdentityFindings against a running server", () => {
  let server: Server | undefined;
  afterEach(() => {
    server?.close();
    server = undefined;
  });

  async function serve(leak?: "header" | "error-page" | "version-json"): Promise<string> {
    const app = createServer((request, response) => {
      const url = request.url ?? "/";
      if (url === "/version") {
        response.setHeader("content-type", "application/json");
        return void response.end(JSON.stringify({ app: "x", version: identity.version, revision: identity.revision, built: identity.built, clock: "system" }));
      }
      if (url === "/_app/version.json") {
        response.setHeader("content-type", "application/json");
        return void response.end(JSON.stringify({ version: leak === "version-json" ? identity.revision : "0f1e2d3c4b5a6978" }));
      }
      if (leak === "header") response.setHeader("x-build", identity.revision);
      response.setHeader("content-type", "text/html");
      if (url === "/") return void response.end(`<html><body><p data-tutors-build="version">v ${identity.version}</p></body></html>`);
      response.statusCode = 404;
      response.end(leak === "error-page" ? `Not found (built ${identity.built})` : "Not found");
    });
    server = app;
    await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
  }

  it("is quiet when only /version answers the identity", async () => {
    expect(await buildIdentityFindings(await serve())).toEqual([]);
  });

  it.each(["header", "error-page", "version-json"] as const)("reports a leak in %s", async (leak) => {
    const findings = await buildIdentityFindings(await serve(leak));
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.every((finding) => finding.startsWith("identity: GET "))).toBe(true);
  });
});
