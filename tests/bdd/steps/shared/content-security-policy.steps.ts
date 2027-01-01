import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";
import { REPO_ROOT, readText, walk } from "../../../../tools/scripts/checks/lib/repo.ts";
import { cspDirectives } from "../../../../src/platform/app-config/src/csp.js";
import { createSvelteKitOptions } from "../../../../src/platform/app-config/src/svelte.js";

type Handle = (input: { event: unknown; resolve: (event: unknown) => Promise<Response> }) => Promise<Response>;

// The apps' own hooks run; SvelteKit's `sequence`, the environment and the loggers are the seams.
const seams = vi.hoisted(() => {
  // The apps' server hooks read the APP_VERSION global Vite defines at build time.
  (globalThis as { APP_VERSION?: string }).APP_VERSION = "test";
  const pass: Handle = ({ event, resolve }) => resolve(event);
  const sequence = (...handles: Handle[]): Handle => ({ event, resolve }) => handles.reduceRight<(event: unknown) => Promise<Response>>((next, handle) => (e) => handle({ event: e, resolve: next }), resolve)(event);
  return { pass, sequence };
});
vi.mock("/env", () => ({ building: true }));
vi.mock("/env/public", () => ({ PUBLIC_ANON_MODE: "TRUE" }));
vi.mock("/env/private", () => ({}));
vi.mock("@tutors/logger", () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  createRequestLogger: () => seams.pass,
  installProcessLogging: vi.fn(),
  logRequestError: vi.fn(),
  logServiceStart: vi.fn(),
  setAppName: vi.fn()
}));
vi.mock("@tutors/metrics", () => ({ metricsHandle: seams.pass }));
vi.mock("../../../../src/platform/i18n/src/index.ts", () => ({ initLocaleFromCookie: vi.fn() }));
vi.mock("../../../../src/apps/reader/node_modules/@sveltejs/kit/src/exports/hooks/index.js", () => ({ sequence: seams.sequence }));

const feature = await loadFeature("tests/bdd/features/shared/content-security-policy.feature");

const answerOf = async (app: string, answer: Response): Promise<string | null> => {
  const { handle } = (await import(`../../../../src/apps/${app}/src/hooks.server.ts`)) as { handle: Handle };
  const url = new URL("https://app.invalid/healthz/live");
  const event = { url, request: new Request(url), route: { id: "/healthz/live" }, locals: {}, cookies: { get: () => undefined, getAll: () => [], set: () => {} } };
  return (await handle({ event, resolve: async () => answer })).headers.get("Content-Security-Policy");
};

/** The sources a policy gives scripts: script-src, or default-src without one. */
const scriptSources = (policy: string) => {
  const directives = new Map(policy.split(";").map((part) => part.trim().split(" ")).map(([name, ...sources]) => [name, sources]));
  return directives.get("script-src") ?? directives.get("default-src") ?? ["*"];
};
const UNSAFE = ["'unsafe-inline'", "'unsafe-eval'", "*", "https:", "http:", "data:"];

describeFeature(feature, ({ Rule }) => {
  Rule("When an app answers a request, tutors shall send a Content-Security-Policy that runs no inline script it did not write.", ({ RuleScenarioOutline, RuleScenario }) => {
    RuleScenarioOutline("An answer that is not a page", ({ When, Then }, { app }) => {
      let policy: string | null;
      When("<app> answers a request that renders no page", async () => {
        policy = await answerOf(app, new Response("{}"));
      });
      Then("the answer shall carry a Content-Security-Policy that allows no inline script", () => {
        expect(policy).toContain("frame-ancestors 'self'");
        expect(scriptSources(policy!).filter((source) => UNSAFE.includes(source))).toEqual([]);
      });
    });

    RuleScenario("A page keeps the policy SvelteKit wrote for it", ({ When, Then }) => {
      const written = "script-src 'self' 'sha256-abc='";
      let policy: string | null;
      When("live answers with a page whose policy holds a hash", async () => {
        policy = await answerOf("live", new Response("<html>", { headers: { "Content-Security-Policy": written } }));
      });
      Then("the answer shall carry that policy unchanged", () => expect(policy).toBe(written));
    });

    RuleScenario("The policy every page is rendered with", ({ Given, Then, And }) => {
      let directives: Record<string, string[]>;
      Given("the SvelteKit options the five apps share", () => {
        const { csp } = createSvelteKitOptions();
        // A nonce would differ between two identical requests (operate/deploy/README.md, "Headers").
        expect(csp?.mode).toBe("hash");
        directives = csp?.directives as Record<string, string[]>;
      });
      Then("pages may run scripts from the app itself, Adobe's PDF viewer and Pyodide, and no inline ones", () => {
        expect(directives["script-src"]).toEqual(["self", "wasm-unsafe-eval", "https://*.adobe.com", "https://cdn.jsdelivr.net/pyodide/"]);
      });
      And("pages may hold no plugin, no other base address and no frame on another site", () => {
        expect(directives).toMatchObject({ "object-src": ["none"], "base-uri": ["self"], "frame-ancestors": ["self"] });
      });
    });

    RuleScenario("Nothing the apps load is left out", ({ When, Then }) => {
      const loaded: { directive: "script-src" | "style-src"; address: string }[] = [];
      When("the scripts and stylesheets the product code loads from other sites are listed", () => {
        for (const area of ["src/ui", "src/services", "src/platform", "src/apps/reader/src", "src/apps/catalogue/src", "src/apps/live/src", "src/apps/time/src", "src/apps/validator/src"]) {
          for (const file of walk(`${REPO_ROOT}/${area}`, (path: string) => /\.(svelte|ts|html)$/.test(path))) {
            const source = readText(file);
            for (const m of source.matchAll(/\.src = "(https:[^"]+)"|<script[^>]*\ssrc="(https:[^"]+)"/g)) loaded.push({ directive: "script-src", address: m[1] ?? m[2] });
            for (const [tag] of source.matchAll(/<link\b[^>]*>/g)) {
              const address = /\shref="(https:[^"]+)"/.exec(tag)?.[1];
              if (address && /rel="stylesheet"/.test(tag)) loaded.push({ directive: "style-src", address });
            }
          }
        }
      });
      Then("the policy allows each of them", () => {
        const allows = (source: string, address: string) =>
          source.includes("*.") ? new URL(address).hostname.endsWith(source.split("*")[1]) : source.startsWith("https://") && `${address}/`.startsWith(source);
        expect(loaded.length).toBeGreaterThanOrEqual(5);
        expect(loaded.filter(({ directive, address }) => !cspDirectives[directive].some((source) => allows(source, address)))).toEqual([]);
      });
    });
  });
});
