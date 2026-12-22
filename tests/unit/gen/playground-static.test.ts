import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Course } from "../../../src/course/model/src/types/learning-objects";

/**
 * A static (tutors-lite) build gives every playground a page of its own, rendered with the
 * Playground template, beneath its topic or unit, as it does a note or a tutorial. The emitter
 * is checked through the pages it asks the template engine for, so the test stays cheap.
 */

const { publishTemplate } = vi.hoisted(() => ({ publishTemplate: vi.fn(async () => {}) }));
vi.mock("../../../src/course/generator/src/templates/template-engine.ts", () => ({ publishTemplate }));

const { emitStaticCourse } = await import("../../../src/course/generator/src/services/course-emitter.ts");

const playground = { type: "playground", id: "playground-01-doubling", los: [] };
const unitPlayground = { type: "playground", id: "playground-02-tripling", los: [] };
const unit = { type: "unit", id: "unit-1", los: [unitPlayground] };
const topic = { type: "topic", id: "topic-01-exercises", los: [playground, unit] };
const course = { type: "course", id: "programming", los: [topic] } as unknown as Course;

beforeEach(() => publishTemplate.mockClear());

describe("a static build of a course with playgrounds", () => {
  it("writes a playground's page beneath its topic with the Playground template", async () => {
    await emitStaticCourse("site", course);

    expect(publishTemplate).toHaveBeenCalledWith("site/topic-01-exercises/playground-01-doubling", "index.html", "Playground", playground);
  });

  it("writes a playground in a unit beneath the unit", async () => {
    await emitStaticCourse("site", course);

    expect(publishTemplate).toHaveBeenCalledWith("site/topic-01-exercises/unit-1/playground-02-tripling", "index.html", "Playground", unitPlayground);
  });

  it("renders a playground with no other learning object's template", async () => {
    await emitStaticCourse("site", course);

    const templates = publishTemplate.mock.calls.filter((call) => call[3] === playground).map((call) => call[2]);
    expect(templates).toEqual(["Playground"]);
  });

  it("still writes the topic's own page and the course's", async () => {
    await emitStaticCourse("site", course);

    expect(publishTemplate).toHaveBeenCalledWith("site/topic-01-exercises", "index.html", "Composite", topic);
    expect(publishTemplate).toHaveBeenCalledWith("site", "index.html", "Composite", course);
  });
});
