# @tutors/course-rules

The rules core behind `tutors validate` and Tutors Studio. It walks a course folder, reports every problem with the file or folder at fault and a fix written for a lecturer, and never writes.

```ts
import { MemoryFileSystem, validate } from "@tutors/course-rules";

const findings = await validate(new MemoryFileSystem({ "course.md": "# My course\n", "Week 3/slides.pdf": "%PDF" }));
// [{ rule: "V002", severity: "error", path: "Week 3", message: "The folder \"Week 3\" won't appear in your course ...", suggestedName: "topic-week-3" }]
```

The package has no file-system access of its own. A shell passes a `FileSystemPort` (`list`, `read`, `write`, `move`, `exists`): node:fs in the CLI, Tauri commands in Studio, `MemoryFileSystem` in the reader and in tests. So every shell runs the same rules.

| Id   | Severity | Rule                                                                                                                                                                                                                                                                            |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V001 | error    | The course folder has a course.md                                                                                                                                                                                                                                               |
| V002 | error    | A folder holding course material (slides, a video id, lab steps, a page named for a kind, a learning object) has a name that starts with a learning-object kind; otherwise the generator leaves it out                                                                          |
| V003 | error    | Every unit, side and topic has a descriptor .md                                                                                                                                                                                                                                 |
| V004 | error    | A talk has a .md and at most one PDF; a note has one .md; a lab's steps are named `NN.Title.md`                                                                                                                                                          |
| V005 | error    | A web link's `weburl` starts with `https://`; a GitHub link's `githubid` is `owner/repo` or its github.com URL                                                                                                                                                                  |
| V006 | error    | properties.yaml, calendar.yaml, enrollment.yaml and badges.yaml parse and have the shape the generator reads                                                                                                                                                                    |
| V018 | warn     | A folder of no kind that holds only working files (code, scripts, slide sources) is named, without a fix: students won't see it, which may be intended                                                                                                                          |
| V019 | warn     | A lab's steps start at 00 or 01 and skip no number; the generator shows every step either way, in file-name order                                                                                                                                                               |
| V020 | error    | Published `tutors.json` matches the generated-course schema; run by Tutors Validator for URL checks, not by source-folder validation                                                                                                                                            |
| V021 | warn     | A topic's or learning object's pages show and link only to files inside its own folder, so it still works when copied into another course (Tutors Studio composes courses this way); web addresses, anchors and code examples are not checked                                   |
| V022 | warn     | A topic's, unit's, side unit's, talk's, panel talk's, web link's, GitHub link's or archive's card .md holds no writing after the line under its title: the reader shows only the title and that line (course.md is shown whole in the course information, so it is not checked) |
| V023 | warn | A talk has its slides (one PDF, a .marp deck or a videoid) and a tutorial its PDF; until then students see a card with nothing behind it, but the course still builds and deploys |
| V024 | warn | What a lab's first step names under `secondScreen:` in its front matter (for the lab, or for its steps) is a talk, note or video in the lab's topic, each step named is one the lab has, and a slide is a number from 1 ([how to pair a lab](../../../docs/guides/SECOND-SCREEN.md)) |

Each rule is an EARS Rule in `tests/bdd/features/instructor/course-validation.feature` (Rules 0695-0700, 0731-0732 for V018 and for a learning object's own resource folders, such as a lab's `assets/`, which are never named, 0740 for V019, 0741 for a V002 suggestion that keeps a kind the name already has, 0763 for V004's step-name fix, 0810 for V023, 0785 for V021, 0797 for V022 and 0989 for V024 in `course-warnings.feature`) with a broken and a fixed course under `tests/fixtures/validate/`. A conformance test builds every fixture with the generator and checks that the folders it leaves out are exactly the V002 and V018 findings.

## Older courses

Since the standard netlify.toml runs `tutors validate` before the generator, an error stops a course's deploy. Courses written before then often break a rule without anyone noticing, because the generator quietly made do. The two most common:

- **A page in a lab that isn't a step** (V004), such as `solutions.md` or `talk.md` kept beside `01.Setup.md`. The generator shows it as a step with no id or address. `tutors validate --fix` renames it to a step, keeping its title: a free number the name already starts with (`4-Deploy.md` to `04.Deploy.md`), otherwise the number after the lab's last step (`solutions.md` to `09.solutions.md`).
- **A folder whose name has no kind** (V002), such as `-talk-00-intro` or `Week 3`. `--fix` renames it when the name only needs tidying or belongs in a topic. A folder inside a topic whose name names no kind, such as `reference-5`, has no safe rename: the lecturer chooses its kind.

The text report ends by saying how many findings `--fix` can fix, so a failed deploy log names the command.

## Quizzes, Marp decks and Mermaid diagrams

| Id   | Severity | Rule                                                                                                                     |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------ |
| V013 | error    | Every question in a quiz reaches students: each has text, two or more answers and a right answer that exists             |
| V014 | warn     | A quiz has one quiz block and a time limit in whole seconds                                                              |
| V015 | error    | A Marp deck has `marp: true` in its own or its talk's front matter, so Tutors shows it as slides                         |
| V016 | warn     | A Talk has one Marp deck, on a theme Tutors has (default, gaia, uncover), with no script the reader removes outside code |
| V017 | error    | Every Mermaid diagram draws                                                                                              |

V009 also checks the images a Marp deck shows. These are Rules 0724-0728 in `tests/bdd/features/instructor/course-rich-content.feature`; a conformance test builds the V015 fixtures with the generator and checks it shows the deck as slides exactly when V015 is silent.

V017 needs Mermaid, which the package does not import. A shell that has it hands `validate` a `DiagramPort`, most simply the adapter over Mermaid itself:

```ts
import mermaid from "mermaid";
import { mermaidDiagrams, validate } from "@tutors/course-rules";

const findings = await validate(fs, "", { diagrams: mermaidDiagrams(mermaid) });
```

Without one, V017 does not run. A diagram the checker cannot judge (a type that needs a browser, under Node) is never reported.

The quiz format lives in `@tutors/course-rules/quiz`, so the reader, the validator and Studio read and write quizzes one way: `extractQuizBlock` and `parseQuizMarkdown` (what the reader shows), `diagnoseQuiz` (what it would leave out, and why) and `writeQuizBlock` / `writeQuizPage` (a lecturer's draft as the markdown the reader reads back to the same questions; Rules 0729-0730). The reader's `@tutors/quiz` re-exports the parser and adds scoring.

## Reports and exit codes

`report(findings, "text" | "json" | "sarif", version, root)` renders findings for a person, for a program (the JSON array of findings Studio and CI read) or for GitHub code scanning (SARIF 2.1.0, a finding on the course folder located at `course.md`). `exitCodeFor(findings, strict)` is 0 when clean, 1 with errors, 2 with only warnings under `--strict`.

From a terminal:

```sh
npx tutors validate [folder] [--format text|json|sarif] [--strict] [--fix | --plan]
```

Exit 3 means the folder could not be read or the arguments were wrong.

`--plan` prints the safe fixes `--fix` would apply as a JSON array of file operations and changes nothing, so a shell such as Studio can show the plan before anything moves (Rule 0745).

## Rewiring a course

`planReorder`, `planMove`, `planRetitle`, `planHide`, `planBin` and `planRestore` sit beside `planFixes` (`src/rewire.ts`). Each returns `{ ok: true, ops, notes }`, the file operations that leave names and files Tutors accepts, or `{ ok: false, reason }` in a lecturer's words. None of them writes; `applyFixes` (or Studio's own apply) does, once the plan is accepted.

- **Reorder** renumbers the items of one kind in a folder (`talk-01-css`, `talk-02-html`), keeping each name after its number. Tutors orders a folder's items by kind first, so items of different kinds are refused.
- **Move** gives an item the next free number of its kind in its new folder, and refuses a folder Tutors would not show that kind in.
- **Retitle** rewrites only the title line of the page the card takes its title from.
- **Hide** adds a top-level topic or unit to `properties.yaml`'s `ignore` list. Tutors can't hide an item inside a topic, so that is refused.
- **Remove** moves the item into `.tutors-bin/` in the course. The generator never reads a folder that starts with a dot, so the item is not published, and nothing is deleted. **Restore** puts it back.

A write that replaces a file is marked `replace: true`. Renaming a top-level folder keeps the `ignore` list pointing at it, and a page that links to a renamed folder by name is named in `notes`.

The generator applies `ignore` to the course's own items only, so an id naming a folder inside a unit or topic hides nothing. Moving a hidden topic or unit off the top of the course therefore takes it out of the list and says so in `notes`, rather than leaving behind an id that would hide whichever top-level item has that name. A plan's operations lean on each other, so a shell applying one passes `{ stopOnSkip: true }` to `applyFixes` and nothing after a refused operation is attempted; the fixes of `--fix` stand alone and keep the default. A planner acts only on paths inside the course: one that climbs out of the folder is refused, and `diskCourse` rejects one as a backstop. From a terminal:

```sh
npx tutors rewire reorder topic-01 talk-02-css talk-01-html [--course folder] [--plan]
npx tutors rewire move topic-01/talk-02-css topic-02
npx tutors rewire retitle topic-01/talk-01-html "HTML basics"
npx tutors rewire hide topic-02        # or show topic-02
npx tutors rewire remove topic-01/talk-01-html
npx tutors rewire restore talk-01-html topic-01
```

These are Rules 0745-0753 and 0782-0784 in `tests/bdd/features/instructor/course-rewiring.feature`.

## Tutors Validator

`src/apps/validator` checks published `tutors.json` against the shared data schema (V020) and runs `checkMetadata` on properties, calendar, and enrollment (V006). Enrollment checks identify every invalid student entry and null list, including how to correct `name` and `id`. Published quizzes use the same `checkQuizText` as source quizzes. Source ZIPs enable all rules, including the browser Mermaid parser, and use `validate` through the shared browser adapter in `@tutors/course/validation`. Rules 0754–0757 in `tests/bdd/features/ui/course-validator.feature` cover the app.
