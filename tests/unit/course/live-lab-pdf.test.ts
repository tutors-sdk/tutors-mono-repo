import { describe, expect, it } from "vitest";
import type { Course, Lab } from "../../../src/course/model/src/tutors.ts";
import { LiveLab } from "../../../src/services/course/src/course/services/live-lab.ts";

describe("a lab that is only a PDF", () => {
  it("opens with no step on screen", () => {
    const lab = { type: "lab", route: "/lab/demo/book-1", title: "Handout", pdf: "https://demo.netlify.app/book-1/handout.pdf", los: [] } as unknown as Lab;
    const live = new LiveLab({ courseId: "demo" } as Course, lab, lab.route);
    live.setFirstPageActive();
    expect(live).toMatchObject({ steps: [], content: "", index: 0, currentChapterShortTitle: "" });
  });
});
