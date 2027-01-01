import { expect, it } from "vitest";
import { disarmLinks, runsCode } from "../../../src/course/model/src/utils/safe-links.ts";
import type { Course, Lo } from "../../../src/course/model/src/types/index.ts";

it.each(["javascript:x", " \n javascript:x", "java\nscript:x", "JAVASCRIPT:x", "vbscript:x", "data:text/html,x", ["javascript:x"]])("refuses %j", (address) => {
  expect(runsCode(address)).toBe(true);
});

it.each(["", "#", "/note/javascript:x", "https://a.example/?q=javascript:x", "mailto:a@example.org", "msteams:/l/x", "zoommtg://x", "https://[bad", undefined, null])("keeps %j", (address) => {
  expect(runsCode(address)).toBe(false);
});

it("clears the addresses that would run code and keeps the others", () => {
  const bad = { route: "javascript:1", video: "javascript:2", pdf: "javascript:3" } as unknown as Lo;
  const good = { route: "/a", video: "/b", pdf: "https://c.example/d.pdf" } as unknown as Lo;
  const course = { properties: { github: "javascript:4" } } as unknown as Course;
  disarmLinks(course, [bad, good]);
  expect(bad).toEqual({ route: "#", video: "", pdf: "" });
  expect(good).toEqual({ route: "/a", video: "/b", pdf: "https://c.example/d.pdf" });
  expect(course.properties.github).toBe("");
  const kept = { properties: { github: "https://github.com/a/b" } } as unknown as Course;
  disarmLinks(kept, []);
  expect(kept.properties.github).toBe("https://github.com/a/b");
});
