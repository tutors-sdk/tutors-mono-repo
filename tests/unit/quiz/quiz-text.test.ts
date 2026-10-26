import { describe, it, expect } from "vitest";
import { isBlockQuizText, quizTextToHtml } from "../../../packages/svelte/ui-components/src/quiz/quiz-text";

describe("isBlockQuizText", () => {
  it("calls text that spans lines a block", () => {
    expect(isBlockQuizText("What does this print?\n\n```js\nx()\n```")).toBe(true);
  });

  it("calls one-line text inline, so existing quizzes are unchanged", () => {
    expect(isBlockQuizText("Use `const` here")).toBe(false);
  });
});

describe("quizTextToHtml", () => {
  it("renders one-line text inline, without wrapping it in a paragraph", () => {
    const html = quizTextToHtml("Use `const` here", "ayu-dark");
    expect(html).toContain("<code>const</code>");
    expect(html).not.toContain("<p>");
  });

  it("renders text that spans lines as a markdown block", () => {
    const html = quizTextToHtml("First line\n\nSecond line", "ayu-dark");
    expect(html).toContain("<p>");
    expect(html).toContain("Second line");
  });

  it("highlights a fenced code block with the given code theme", () => {
    const html = quizTextToHtml("What does this print?\n\n```js\nlet x = 1;\n```", "ayu-dark");
    expect(html).toContain("<pre");
    expect(html).toContain("let");
  });
});
