import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { flushSync, mount, unmount, type Component } from "svelte";
import { expect, vi } from "vitest";
import { locale, setLocale, type SupportedLocale } from "../../../../src/platform/i18n/src/index.ts";
import { parseQuizMarkdown } from "../../../../src/course/quiz/src/index.ts";
import QuizTaker from "../../../../src/ui/components/src/content/quiz/QuizTaker.svelte";
import NotebookSolutionCell from "../../../../src/ui/components/src/content/notebook/cells/NotebookSolutionCell.svelte";
import TalkClient from "../../../../src/ui/components/src/content/talk/TalkClient.svelte";
import WhiteboardViewer from "../../../../src/ui/components/src/content/whiteboard/WhiteboardViewer.svelte";

// The test aliases send every $app module to one stub, so one mock stands for them all.
vi.mock("$app/navigation", () => ({ browser: false, PUBLIC_ANON_MODE: "TRUE", page: { url: new URL("http://localhost/") }, beforeNavigate: () => {}, goto: () => {} }));

const feature = await loadFeature("tests/bdd/features/student/translated-content.feature");

const question = (text: string, correct: number) => `question: ${text}
type: multiple-choice
options:
  - Structure
  - Style
correct: ${correct}`;
const quiz = parseQuizMarkdown([question("What does HTML describe?", 0), question("What does CSS describe?", 1)].join("\n---\n"));

describeFeature(feature, ({ BeforeEachScenario, AfterEachScenario, Rule }) => {
  let target: HTMLElement;
  let component: ReturnType<typeof mount> | undefined;

  BeforeEachScenario(() => {
    target = document.createElement("div");
    document.body.append(target);
  });
  AfterEachScenario(() => {
    if (component) unmount(component);
    component = undefined;
    target.remove();
    locale.value = "en";
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each component has its own props
  const show = (Shown: Component<any>, props: Record<string, unknown>) => {
    component = mount(Shown, { target, props });
    flushSync();
  };
  const reads = (_ctx: unknown, language: string) => {
    locale.value = language as SupportedLocale;
  };
  const buttons = () => [...target.querySelectorAll("button")];
  const pageReads = (_ctx: unknown, text: string) => expect(target.textContent?.replace(/\s+/g, " ")).toContain(text);
  const offers = (_ctx: unknown, name: string) => expect(buttons().map((button) => button.textContent?.replace(/[▾▸]/g, "").trim())).toContain(name);
  const names = (_ctx: unknown, name: string) => expect(buttons().map((button) => button.getAttribute("aria-label"))).toContain(name);
  const opensQuiz = () => {
    expect(quiz?.questions).toHaveLength(2);
    show(QuizTaker, { quiz, fallbackTitle: "The web" });
  };

  Rule("The reader shall show the controls and messages of quizzes, notebooks, talks and whiteboards in the language the student selected.", ({ RuleScenario }) => {
    RuleScenario("A quiz in French", ({ Given, When, Then, And }) => {
      Given("a student reads Tutors in {string}", reads);
      When("the student opens a quiz of 2 questions", opensQuiz);
      Then("the page reads {string}", pageReads);
      And("the page offers the button {string}", offers);
      And("the page names the button {string}", names);
    });

    RuleScenario("A quiz follows a change of language", ({ Given, When, And, Then }) => {
      Given("a student reads Tutors in {string}", reads);
      When("the student opens a quiz of 2 questions", opensQuiz);
      And("the student changes the language to {string}", (_ctx, language: string) => {
        setLocale(language as SupportedLocale);
        flushSync();
      });
      Then("the page reads {string}", pageReads);
    });

    RuleScenario("A notebook solution in Spanish", ({ Given, When, Then }) => {
      Given("a student reads Tutors in {string}", reads);
      When("the student opens a notebook solution", () => {
        show(NotebookSolutionCell, {
          cell: { cellType: "code", source: "1 + 1", sourceHtml: "<pre>1 + 1</pre>" },
          index: 0,
          solutionRevealed: false,
          outputRevealed: false,
          onToggleSolution: () => {},
          onToggleOutput: () => {}
        });
      });
      Then("the page offers the button {string}", offers);
    });

    RuleScenario("A talk in Italian", ({ Given, When, Then, And }) => {
      Given("a student reads Tutors in {string}", reads);
      When("the student opens a talk", () => {
        show(TalkClient, { lo: { type: "talk", title: "Intro", route: "/talk/demo/intro", pdf: "https://course.invalid/intro.pdf", contentMd: "" } });
      });
      Then("the page reads {string}", pageReads);
      And("the page reads {string}", pageReads);
    });

    RuleScenario("A whiteboard in Irish", ({ Given, When, Then, And }) => {
      Given("a student reads Tutors in {string}", reads);
      When("the student opens a whiteboard", () => {
        show(WhiteboardViewer, { lo: { type: "whiteboard", title: "Sketch", route: "/whiteboard/demo/sketch", excalidraw: "https://course.invalid/sketch.excalidraw" } });
      });
      Then("the page offers the button {string}", offers);
      And("the page offers the button {string}", offers);
    });
  });
});
