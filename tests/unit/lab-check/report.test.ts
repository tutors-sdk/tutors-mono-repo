import { describe, expect, it } from "vitest";
import { stepLabel, stepTitle, type Fault, type LabResult } from "../../../src/course/lab-check/src/check.ts";
import { counts, detail, headline, instruction, toMarkdown, worthTidying, type Report } from "../../../src/course/lab-check/src/report.ts";
import { toHtml } from "../../../src/course/lab-check/src/report-html.ts";

const fault = (over: Partial<Fault> = {}): Fault => ({
  title: "lowdb has changed",
  why: "Students now get 8.",
  evidence: "Error: <no> './node'",
  file: "topic 1/book-1/05.05.md",
  line: 12,
  step: "05",
  seenStep: "06",
  fix: [{ kind: "version", text: "npm install lowdb@7" }],
  solved: true,
  tried: 1,
  ...over
});
const lab = (over: Partial<LabResult> = {}): LabResult => ({
  id: "book-1",
  title: "Lab 1",
  startedFrom: "an empty folder",
  steps: [
    { file: "book-1/00.md", name: "Lab-1", title: "Objectives", did: [] },
    {
      file: "book-1/05.md",
      name: "05",
      title: 'The "store"',
      did: [
        { what: "ran", line: 3, text: "npm install" },
        { what: "edited", line: 4, text: "a.js" },
        { what: "edited", line: 5, text: "b.js" }
      ]
    },
    {
      file: "book-1/06.md",
      name: "06",
      title: "Use it",
      did: [
        { what: "started the app", line: 3, text: "npm start", pages: 4 },
        { what: "not followed", line: 9, text: "a: 1" }
      ]
    }
  ],
  faults: [],
  unclear: [],
  stopped: null,
  partly: null,
  verdict: "fine",
  download: null,
  ...over
});
const report = (labs: LabResult[], over: Partial<Report> = {}): Report => ({
  course: "Web & more",
  checked: "2026-12-28T23:30:00.000Z",
  node: "v22.11.0",
  source: null,
  total: labs.length,
  labs,
  ...over
});

const stuck = lab({ verdict: "stuck", faults: [fault()] });
const look = lab({ title: "Lab 2", verdict: "look", faults: [fault({ title: "Opening /a fails", why: null, step: "06", fix: null, solved: false, tried: 3 })] });
const partly = lab({ title: "Lab 3", verdict: "partly", stopped: "it needs a database", partly: "it stopped early: it needs a database" });

describe("the headline and what follows it", () => {
  it.each([
    [[stuck], "Students will get stuck in this lab."],
    [[stuck, stuck], "Students will get stuck in both labs."],
    [[stuck, stuck, stuck], "Students will get stuck in all 3 labs."],
    [[stuck, look, lab()], "Students will get stuck in 1 of 3 labs."],
    [[look, lab()], "Something needs a look in 1 of 2 labs."],
    [[partly, lab()], "A student can follow 1 of 2 labs from start to finish."],
    [[partly], "This lab couldn't be checked all the way through."],
    [[partly, partly], "None of these labs could be checked all the way through."]
  ])("sums up %#", (labs, expected) => expect(headline(report(labs))).toBe(expected));

  it("says what was found and how sure it is", () => {
    expect(detail(report([lab()]))).toBe("Every step was carried out in a clean project.");
    expect(detail(report([stuck]))).toBe("1 problem has a fix that was tried in a clean copy of the project.");
    expect(detail(report([look]))).toBe("1 problem needs checking by hand, because no fix was found.");
    expect(detail(report([look, look]))).toBe("2 problems need checking by hand, because no fix was found.");
    expect(detail(report([stuck, stuck, look, partly], { total: 9 }))).toBe(
      "2 problems have a fix that was tried in a clean copy of the project. 1 more needs checking by hand, because no fix was found. 1 of 4 labs could only be checked in part. These are 4 of the 9 labs in this course."
    );
    expect(detail(report([stuck, look, look]))).toContain("2 more need checking");
    expect(detail(report([partly], { total: 2 }))).toBe("This lab could only be checked in part. This is 1 of the 2 labs in this course.");
    expect(counts(report([stuck, look, partly, lab()]))).toEqual({ labs: 4, faults: 2, fixed: 1, open: 1, downloads: 0, stuck: 1, look: 1, partly: 1, fine: 1 });
    const broken = lab({ verdict: "look", download: "Error: gone" });
    expect(counts(report([broken])).downloads).toBe(1);
    expect(detail(report([broken]))).toBe("The finished project students can download doesn't run in 1 lab.");
    expect(detail(report([stuck, broken, broken]))).toContain("project. The finished project students can download doesn't run in 2 labs.");
  });

  it("names a step by its number and title, since Tutors can number the same step one higher", () => {
    expect([stepLabel({ name: "03", title: "Save it" }), stepLabel({ name: "03", title: "03" }), stepLabel({ name: "Setup", title: "Set up" })]).toEqual([
      "step 3 (Save it)",
      "step 3",
      "Setup"
    ]);
    expect([stepTitle({ name: "03", title: "Save it" }), stepTitle({ name: "03", title: "03" }), stepTitle({ name: "Setup", title: "Set up" })]).toEqual([
      "Step 3: Save it",
      "Step 3",
      "Set up"
    ]);
  });
});

describe("fixes in words", () => {
  const says = (fix: Partial<NonNullable<Fault["fix"]>[number]>) => instruction({ kind: "finished", text: "the fix", file: "src/a.js", ...fix });
  it("says what to change, and what to change it to", () => {
    expect(says({ before: "a", after: "b" })).toEqual({ say: "In a.js, change this line:", from: "a", to: "b" });
    expect(says({ after: "b" })).toEqual({ say: "In a.js, add:", to: "b" });
    expect(says({ before: "a" })).toEqual({ say: "In a.js, take out:", from: "a" });
    expect(says({})).toEqual({ say: "the fix" });
    expect(says({ file: undefined, after: "b" })).toEqual({ say: "the fix" });
    expect(says({ kind: "command", text: "npm install joi" })).toEqual({ say: "Add this command to the notes:", to: "npm install joi" });
    expect(says({ kind: "version", text: "npm install joi@17" })).toEqual({ say: "In the notes, change the command to:", to: "npm install joi@17" });
  });
});

describe("what is worth tidying", () => {
  const folder = (name: string) => ({ kind: "folder" as const, name, file: "01.md", line: 3 });
  it("puts the files with no folder in one line and says each slip once", () => {
    const unclear: LabResult["unclear"] = [
      ...["a.js", "b.js", "a.js", "c.js", "d.js", "e.js"].map(folder),
      { kind: "name", name: ".eslint.json", instead: ".eslintrc.json", file: "02.md", line: 4 },
      { kind: "name", name: ".eslint.json", instead: ".eslintrc.json", file: "02.md", line: 9 },
      { kind: "loose", name: "src/a.js", file: "03.md", line: 5 },
      { kind: "missing", name: "img/1.png", file: "03.md", line: 6 },
      { kind: "setting", name: "db", instead: "DB", file: "src/a.js" }
    ];
    expect(worthTidying(report([lab({ unclear })]))).toEqual([
      { lab: "Lab 1", file: "01.md", line: 3, text: "5 new files are named without saying which folder they go in: a.js, b.js, c.js, d.js and 1 more." },
      { lab: "Lab 1", file: "02.md", line: 4, text: "The notes call a file .eslint.json, but the project has it as .eslintrc.json." },
      { lab: "Lab 1", file: "03.md", line: 5, text: "A line of code for a.js is outside the code block, so it shows as ordinary text." },
      { lab: "Lab 1", file: "03.md", line: 6, text: "The page points to img/1.png, which isn't in the course folder." },
      { lab: "Lab 1", text: ".env sets db but src/a.js reads DB." }
    ]);
    expect(worthTidying(report([lab({ unclear: [folder("a.js")] })]))[0].text).toBe("1 new file is named without saying which folder it goes in: a.js.");
  });
});

const tidy = lab({ unclear: [{ kind: "missing", name: "img/1.png", file: "book-1/01.md", line: 6 }] });

describe("the Markdown report", () => {
  it("lists each problem with its evidence, fix and place, then the labs with none", () => {
    expect(toMarkdown(report([stuck, look, partly, tidy]))).toBe(`# Lab check: Web & more

**Students will get stuck in 1 of 4 labs.**

1 problem has a fix that was tried in a clean copy of the project. 1 more needs checking by hand, because no fix was found. 1 of 4 labs could only be checked in part.

## Lab 1

### lowdb has changed

**Step 5: The "store"**, topic 1/book-1/05.05.md, line 12

Students now get 8.

What the student sees:

~~~text
Error: <no> './node'
~~~

**Fix (tried, and it works):** \`npm install lowdb@7\`

## Lab 2

### Opening /a fails

**Step 6: Use it**, topic 1/book-1/05.05.md, line 12

What the student sees:

~~~text
Error: <no> './node'
~~~

**No fix found.** Check this by hand: it could be the notes, or the check misreading them.

## No problems found

- Lab 3 (only checked in part: it stopped early: it needs a database)
- Lab 1

## Worth tidying

- Lab 1: The page points to img/1.png, which isn't in the course folder. book-1/01.md, line 6
`);
  });

  it("says when the finished project no longer runs, whatever the notes do", () => {
    const text = toMarkdown(report([lab({ verdict: "look", download: "Error: gone" })]));
    expect(text).toContain("## Lab 1\n\nThe finished project students can download doesn't run:\n\n~~~text\nError: gone\n~~~\n");
    expect(text).not.toContain("No problems found");
  });

  it("links each place to its line when it knows where the notes are on the web", () => {
    expect(toMarkdown(report([stuck], { source: "https://github.com/a/b/blob/c1/" }))).toContain(
      "[topic 1/book-1/05.05.md, line 12](https://github.com/a/b/blob/c1/topic%201/book-1/05.05.md?plain=1#L12)"
    );
  });
});

describe("the HTML report", () => {
  it("shows each lab's steps, problems and how much was done", () => {
    const html = toHtml(report([stuck, look, partly, tidy]));
    expect(html).toContain("<title>Lab check: Web &amp; more</title>");
    expect(html).toContain("<h1>Students will get stuck in 1 of 4 labs.</h1>");
    expect(html).toContain("Checked 28 December 2026 with Node 22.");
    expect(html).toContain(
      '<li class="ok" title="Objectives">Lab-1 fine</li><li class="bad" title="The &quot;store&quot;">5 problem</li><li class="ok" title="Use it">6 fine</li>'
    );
    expect(html).toContain('<li class="part" title="Use it">6 stopped here</li>');
    expect(html).toContain('<p class="soft">Started from an empty folder · 2 commands · 2 file edits · 4 pages and forms tried</p>');
    expect(html).toContain(
      '<p class="where">Step 5: The &quot;store&quot; <span class="soft">05.05.md, line 12</span></p>\n<h3>lowdb has changed</h3>\n<p>Students now get 8.</p>'
    );
    expect(html).toContain("What the student sees, once they reach step 6 (Use it)</p><pre class=\"sees\">Error: &lt;no&gt; './node'</pre>");
    expect(html).toContain('<p class="label">Fix <b>Tried, and it works</b></p><p>In the notes, change the command to:</p><pre class="to">npm install lowdb@7</pre>');
    expect(html).toContain("<p>None found after 3 attempts. Check this one by hand");
    expect(html).toContain("Only checked in part: it stopped early: it needs a database.");
    expect(html).toContain("No problems in what was checked.");
    expect(html).toContain("No problems. A student can follow this from start to finish.");
    expect(html).toContain("<h2>Worth tidying</h2>");
    expect(html).toContain("It couldn't follow 4 pieces of code: Lab 1, 06.md, line 9; Lab 2, 06.md, line 9;");
  });

  it("leaves out what there is none of", () => {
    const quiet = lab({ steps: [{ file: "a.md", name: "01", title: "", did: [] }], download: "Error: gone" });
    const html = toHtml(report([quiet]));
    for (const absent of ["Worth tidying", "couldn't follow", "pages and forms tried<", 'class="fault"', "Only checked in part"]) expect(html).not.toContain(absent);
    expect(html).toContain("· 0 commands · 0 file edits</p>");
    expect(html).toContain("The finished project students can download doesn't run: Error: gone");
    const plain = toHtml(report([lab({ faults: [fault({ fix: null, tried: 0, seenStep: "05", solved: false })] })]));
    expect(plain).toContain("None found. Check");
    expect(plain).toContain("What the student sees</p>");
  });

  it("links to the notes, says when a fix only gets further, and shows an edit as before and after", () => {
    const edit = fault({ solved: false, fix: [{ kind: "edit", text: "x", file: ".env", before: "a<b", after: "b" }] });
    const html = toHtml(report([lab({ faults: [edit] })], { source: "https://github.com/a/b/blob/c1/" }));
    expect(html).toContain('<a href="https://github.com/a/b/blob/c1/topic%201/book-1/05.05.md?plain=1#L12">05.05.md, line 12</a>');
    expect(html).toContain('Tried, and it gets past this</b></p><p>In .env, change this line:</p><pre class="from">a&lt;b</pre><pre class="to">b</pre>');
  });
});
