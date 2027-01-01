import { describe, expect, it } from "vitest";
import { secondScreenForLab, secondScreenForStep, secondScreenItems, slideOf, type Lo } from "../../../src/course/model/src/tutors.ts";
import { builtCourse, builtLab, pairedCourse, type FileMap } from "../../support/second-screen-courses.ts";

const all = () => true;
const forLab = (files: FileMap, visible: (lo: Lo) => boolean = all) => secondScreenForLab(builtLab(files), visible);
const forStep = (files: FileMap, step: string, visible: (lo: Lo) => boolean = all) => secondScreenForStep(builtLab(files), step, visible);
const TALK = "/talk/paired/topic-01/unit-1/talk-1";
const NOTE = "/note/paired/topic-01/unit-1/note-1";
const without = (files: FileMap, ...paths: string[]) => Object.fromEntries(Object.entries(files).filter(([path]) => !paths.some((start) => path.startsWith(start))));

describe("what goes beside a lab", () => {
  it("is the only talk in its folder when the lecturer paired nothing", () => {
    expect(forLab(pairedCourse(""))).toBe(TALK);
  });

  it("is nothing when its folder has two talks, or none", () => {
    expect(forLab({ ...pairedCourse(""), "topic-01/unit-1/talk-2/talk.md": "# Two\n", "topic-01/unit-1/talk-2/talk.pdf": "%PDF" })).toBeUndefined();
    expect(forLab(without(pairedCourse(""), "topic-01/unit-1/talk-1"))).toBeUndefined();
  });

  it("is the video when the talk is only a video", () => {
    const files = { ...without(pairedCourse(""), "topic-01/unit-1/talk-1/talk-1.pdf"), "topic-01/unit-1/talk-1/videoid": "abc123\n" };
    expect(forLab(files)).toBe("/video/paired/topic-01/unit-1/talk-1/abc123");
  });

  it("is what the lecturer paired, before the talk in its folder", () => {
    expect(forLab(pairedCourse("secondScreen: note-1"))).toBe(NOTE);
    expect(forLab(pairedCourse("secondScreen:\n  show: note-1"))).toBe(NOTE);
    expect(forLab(pairedCourse("secondScreen: unit-2/talk-1"))).toBe("/talk/paired/topic-01/unit-2/talk-1");
  });

  it("falls back to the talk in its folder when the pairing leads nowhere or cannot be read", () => {
    for (const written of ["talk-9", "talk-twice", "''", "[talk-1]", "7", ""]) expect(forLab(pairedCourse(`secondScreen: ${written}`)), written).toBe(TALK);
    expect(forLab(pairedCourse("secondScreen:\n  show: 7\n  steps: talk-1"))).toBe(TALK);
  });

  it("opens the slide the lecturer named, and ignores one that is not a number from 1", () => {
    expect(forLab(pairedCourse("secondScreen: talk-1#12"))).toBe(`${TALK}#slide-12`);
    expect(forLab(pairedCourse("secondScreen: talk-1#0"))).toBe(TALK);
    expect(forLab(pairedCourse("secondScreen: talk-1#x"))).toBe(TALK);
  });

  it("is nothing this student may not see", () => {
    const locked = (route: string) => (lo: Lo) => lo.route !== route;
    expect(forLab(pairedCourse(""), locked(TALK))).toBeUndefined();
    expect(forLab(pairedCourse("secondScreen: note-1"), locked(NOTE))).toBe(TALK);
  });
});

describe("what goes beside a step", () => {
  const steps = "secondScreen:\n  steps:\n    Setup: talk-1#3\n    02.Build.md: note-1\n    03.Tidy Up: talk-1\n    Lost: talk-9\n    Odd: 7";

  it("is found by the step's name, however the lecturer wrote it", () => {
    expect(forStep(pairedCourse(steps), "Setup")).toBe(`${TALK}#slide-3`);
    expect(forStep(pairedCourse(steps), "Build")).toBe(NOTE);
    expect(forStep(pairedCourse(steps), "Tidy Up")).toBe(TALK);
  });

  it("is nothing for a step that is not paired, or is paired with something that is not there", () => {
    for (const step of ["Other", "Lost", "Odd"]) expect(forStep(pairedCourse(steps), step), step).toBeUndefined();
    expect(forStep(pairedCourse("secondScreen: talk-1"), "Setup")).toBeUndefined();
    expect(forStep(pairedCourse("secondScreen:\n  steps:\n"), "Setup")).toBeUndefined();
    expect(forStep(pairedCourse(steps), "Setup", (lo) => lo.route !== TALK)).toBeUndefined();
  });
});

describe("what a student can choose from", () => {
  it("is the topic's talks, videos and notes, in course order, and not the lab, links or another topic", () => {
    const items = secondScreenItems(builtLab(pairedCourse("")), all);
    expect(items.map(({ title, type }) => `${type} ${title}`)).toEqual([
      "talk Talk one",
      "note Note one",
      "talk Talk one of unit two",
      "talk Only here",
      "talk Twice",
      "talk Twice again",
      "paneltalk Panel talk",
      "video Panel video"
    ]);
    expect(items[0].route).toBe(TALK);
    expect(items[7].route).toBe("/video/paired/topic-01/unit-3/panelvideo-1/abc123");
  });

  it("offers a talk with a recording as both", () => {
    const items = secondScreenItems(builtLab({ ...pairedCourse(""), "topic-01/unit-1/talk-1/videoid": "abc123\n" }), all);
    expect(items.slice(0, 2)).toEqual([
      { title: "Talk one", type: "talk", route: TALK },
      { title: "Talk one", type: "video", route: "/video/paired/topic-01/unit-1/talk-1/abc123" }
    ]);
  });

  it("leaves out what this student may not see", () => {
    expect(secondScreenItems(builtLab(pairedCourse("")), (lo) => lo.type === "note").map(({ title }) => title)).toEqual(["Note one"]);
  });

  it("is the unit for a lab in no topic, and nothing for a lab at the top of the course", () => {
    const talk = { "talk.md": "# T\n", "talk.pdf": "%PDF" };
    const files: FileMap = { "course.md": "# C\n", "unit-1/topic.md": "# U\n", "unit-1/book-a/01.Setup.md": "# S\n", "book-b/01.Setup.md": "# S\n" };
    for (const [name, text] of Object.entries(talk)) Object.assign(files, { [`unit-1/talk-1/${name}`]: text, [`talk-top/${name}`]: text });
    const labs = [...new Set(builtCourse(files).loIndex.values())].filter((lo) => lo.type === "lab");
    expect(labs.map((lab) => `${lab.route} ${secondScreenItems(lab, all).map(({ route }) => route).join()}`).sort()).toEqual(["/lab/paired/book-b ", "/lab/paired/unit-1/book-a /talk/paired/unit-1/talk-1"]);
  });
});

describe("the slide an address asks for", () => {
  it("is read from #slide-12 alone", () => {
    expect(slideOf("#slide-12")).toBe(12);
    for (const hash of ["", "#slide-0", "#slide-", "#slide-3x", "#x#slide-3", "slide-3"]) expect(slideOf(hash), hash).toBeUndefined();
  });
});
