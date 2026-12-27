// @vitest-environment jsdom
import { expect, it } from "vitest";
import { sanitizeMarpSectionHtml } from "../../../src/ui/primitives/src/utils/sanitize.ts";

// Alone in its file: the embed rule is installed by the first call in a page, and a student who opens a talk
// first makes that call with a slide, not with a note.
it("the first thing a page sanitizes can be a slide, and its embeds are already limited", () => {
  expect(sanitizeMarpSectionHtml('<iframe src="https://evil.example/"></iframe>')).toBe("<iframe></iframe>");
});
