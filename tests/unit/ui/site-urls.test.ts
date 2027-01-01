import { afterEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({}) as Record<string, string | undefined>);
vi.mock("$app/env/public", () => ({
  get PUBLIC_READER_ORIGIN() { return env.PUBLIC_READER_ORIGIN; },
  get PUBLIC_CATALOGUE_ORIGIN() { return env.PUBLIC_CATALOGUE_ORIGIN; },
  get PUBLIC_LIVE_ORIGIN() { return env.PUBLIC_LIVE_ORIGIN; },
  get PUBLIC_TIME_ORIGIN() { return env.PUBLIC_TIME_ORIGIN; },
  get PUBLIC_VALIDATOR_ORIGIN() { return env.PUBLIC_VALIDATOR_ORIGIN; }
}));
const { activityUrl, readerUrl, siteUrls } = await import("../../../src/ui/primitives/src/utils/site-urls.ts");

afterEach(() => { for (const name of Object.keys(env)) delete env[name]; });

const sites = [
  ["reader", "PUBLIC_READER_ORIGIN", "https://tutors.dev"],
  ["catalogue", "PUBLIC_CATALOGUE_ORIGIN", "https://catalogue.tutors.dev"],
  ["live", "PUBLIC_LIVE_ORIGIN", "https://live.tutors.dev"],
  ["time", "PUBLIC_TIME_ORIGIN", "https://time.tutors.dev"],
  ["validator", "PUBLIC_VALIDATOR_ORIGIN", "https://validator.tutors.dev"]
] as const;

it.each(sites)("links to %s go to the public site when %s is unset or empty", (site, variable, production) => {
  expect(siteUrls[site]).toBe(production);
  env[variable] = "";
  expect(siteUrls[site]).toBe(production);
});

// The image is built once and told where it runs when it starts, so the address is read on each use.
it.each(sites)("links to %s follow %s, set after the module loaded, and leave the other sites alone", (site, variable) => {
  env[variable] = `https://${site}.next.example`;
  expect(siteUrls[site]).toBe(`https://${site}.next.example`);
  for (const [other, , production] of sites) if (other !== site) expect(siteUrls[other]).toBe(production);
});

it.each(sites)("a slash at the end of %s's address is dropped, so a path added to it has one slash", (site, variable) => {
  env[variable] = "https://host.example/base/";
  expect(`${siteUrls[site]}/course/x`).toBe("https://host.example/base/course/x");
});

it.each(["@evil.example/x", ".evil.example/x", "//evil.example/x", ":pass@evil.example/x", "https://evil.example/x"])("a page named %s stays on the reader's site", (route) => {
  expect(new URL(readerUrl(route)).origin).toBe("https://tutors.dev");
});

it("a student's card leads to a web resource's own address, and to the reader otherwise", () => {
  expect(activityUrl({ type: "web", loRoute: "https://example.org/x" })).toBe("https://example.org/x");
  expect(activityUrl({ type: "web", loRoute: "http://example.org/x" })).toBe("http://example.org/x");
  expect(activityUrl({ type: "web", loRoute: "javascript:alert(1)//https://example.org" })).toBe("https://tutors.dev/javascript:alert(1)//https://example.org");
  expect(activityUrl({ type: "lab", loRoute: "https://evil.example/lab" })).toBe("https://tutors.dev/https://evil.example/lab");
  expect(activityUrl({ type: "web", loRoute: "httpx:y" })).toBe("https://tutors.dev/httpx:y");
  expect(activityUrl({ type: "lab", loRoute: "/lab/a/b" })).toBe("https://tutors.dev/lab/a/b");
});
