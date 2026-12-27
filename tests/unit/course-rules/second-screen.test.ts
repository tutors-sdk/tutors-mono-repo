import { describe, expect, it } from "vitest";
import { MemoryFileSystem, validate } from "../../../src/course/rules/src/mod.ts";
import { messages } from "../../../src/course/rules/src/messages.ts";
import type { FileMap } from "../../support/second-screen-courses.ts";
import { builtLab, PAIRINGS, pairedCourse } from "../../support/second-screen-courses.ts";
import { secondScreenForLab, secondScreenForStep } from "../../../src/course/model/src/tutors.ts";

const v024 = async (files: FileMap) => (await validate(new MemoryFileSystem(files))).filter((f) => f.rule === "V024").map((f) => `${f.severity} ${f.path} ${f.message}`);
const PAGE = "topic-01/unit-1/book-a/01.Setup.md";
const reports = (...said: string[]) => said.map((message) => `warn ${PAGE} ${message}`);

describe("V024 what a lab puts on a second screen", () => {
  it.each([
    ["a lab that pairs nothing", "", []],
    ["front matter about something else", "icon: x", []],
    ["front matter that is not a list of names", "just words", []],
    ["the talk beside it", "secondScreen: talk-1", []],
    ["the talk beside it, with a slide", "secondScreen: talk-1#12", []],
    ["a note", "secondScreen: note-1", []],
    ["a panel video", "secondScreen: panelvideo-1", []],
    ["a panel talk", "secondScreen: paneltalk-1", []],
    ["a talk elsewhere in the topic", "secondScreen: talk-only", []],
    ["a talk named by its unit", "secondScreen: unit-2/talk-1/", []],
    ["a folder that is not there", "secondScreen: talk-9", reports(messages.secondScreenMissing("talk-9"))],
    ["part of a folder's name", "secondScreen: only", reports(messages.secondScreenMissing("only"))],
    ["another topic's talk", "secondScreen: talk-other", reports(messages.secondScreenMissing("talk-other"))],
    ["a lab", "secondScreen: book-a", reports(messages.secondScreenMissing("book-a"))],
    ["a folder with no kind", "secondScreen: working", reports(messages.secondScreenMissing("working"))],
    ["no folder, only a slide", "secondScreen: '#3'", reports(messages.secondScreenMissing("#3"))],
    ["a name used twice elsewhere in the topic", "secondScreen: talk-twice", reports(messages.secondScreenTwice("talk-twice"))],
    ["slide 0", "secondScreen: talk-1#0", reports(messages.secondScreenSlide("talk-1#0"))],
    ["a slide that is a word", "secondScreen: talk-1#12b", reports(messages.secondScreenSlide("talk-1#12b"))],
    ["a list", "secondScreen: [talk-1]", reports(messages.secondScreenShape())],
    ["nothing after the colon", "secondScreen:", reports(messages.secondScreenShape())],
    ["steps that are not named", "secondScreen:\n  steps: talk-1", reports(messages.secondScreenShape())],
    ["a step with a number for a target", "secondScreen:\n  steps:\n    Setup: 12", reports(messages.secondScreenShape())],
    ["show alone", "secondScreen:\n  show: talk-9", reports(messages.secondScreenMissing("talk-9"))],
    ["steps by name, number and file name", "secondScreen:\n  steps:\n    Setup: talk-1\n    02.Build: talk-1\n    02.Build.md: talk-1", []],
    ["a step it does not have", "secondScreen:\n  steps:\n    Deploy: talk-1", reports(messages.secondScreenStep("Deploy"))]
  ])("%s", async (_what, frontMatter, expected) => {
    expect(await v024(pairedCourse(frontMatter))).toEqual(expected);
  });

  it("leaves front matter the generator cannot read to the generator", async () => {
    expect(await v024(pairedCourse("secondScreen: [talk-1"))).toEqual([]);
  });

  it("reads a page written on Windows", async () => {
    expect(await v024({ ...pairedCourse(""), [PAGE]: "\uFEFF---\r\nsecondScreen: talk-9\r\n---\r\n# Setup\r\n" })).toEqual(reports(messages.secondScreenMissing("talk-9")));
  });

  it("looks in the unit for a lab that is in no topic, and finds nothing for a lab at the top of the course", async () => {
    const lab = "---\nsecondScreen: talk-1\n---\n# Setup\n";
    const files = { "course.md": "# C\n", "unit-1/topic.md": "# U\n", "unit-1/talk-1/talk.md": "# T\n", "unit-1/book-a/01.Setup.md": lab, "book-b/01.Setup.md": lab, "book-empty/readme.txt": "" };
    expect(await v024(files)).toEqual([`warn book-b/01.Setup.md ${messages.secondScreenMissing("talk-1")}`]);
  });

  // The reader ignores a pairing it cannot follow, so this check is the only thing that tells the lecturer.
  it.each(PAIRINGS)("agrees with the reader about %s", async (target) => {
    const forLab = pairedCourse(`secondScreen: ${target}`);
    const said = (await v024(forLab)).filter((text) => !text.includes(messages.secondScreenSlide(target)));
    const step = secondScreenForStep(await builtLab(pairedCourse(`secondScreen:\n  steps:\n    Setup: ${target}`)), "Setup", () => true);
    expect(step === undefined).toBe(said.length > 0);
    // For the lab as a whole a pairing that leads nowhere falls back to the only talk beside the lab.
    if (step !== undefined) expect(secondScreenForLab(await builtLab(forLab), () => true)).toBe(step);
  });
});
