import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { flushSync, mount, unmount } from "svelte";
import { expect, vi } from "vitest";

import ErrorView from "../../../../src/apps/reader/src/lib/ErrorView.svelte";
import BrokenPages from "../../../../src/ui/navigation/src/buttons/BrokenPages.svelte";
import { courseService, setPageNotFoundHandler, type PageNotFoundError } from "../../../../src/services/course/src/course/index.ts";
import { decorateCourseTree, type Course } from "../../../../src/course/model/src/tutors.ts";
import { tutorsId } from "../../../../src/platform/runes/src/index.svelte.ts";
import type { BrokenPage } from "../../../../src/services/data/src/index.ts";

const feature = await loadFeature("tests/bdd/features/student/broken-pages.feature");

const lo = (type: string, id: string, title: string, route: string, more: object = {}) => ({ type, id, title, summary: "", contentMd: "", route, img: "", los: [], ...more });

function webDev(): Course {
  const at = "{{COURSEURL}}/topic-1";
  return {
    ...lo("course", "web-dev-101", "Web Dev 101", "/course/{{COURSEURL}}"),
    properties: {},
    los: [
      lo("topic", "topic-1", "Topic 1", `/topic/${at}`, {
        los: [
          lo("note", "note-a", "Note A", `/note/${at}/note-a`, { video: `/video/${at}/note-a/abc123` }),
          lo("note", "my note", "My note", `/note/${at}/my note`),
          lo("lab", "book-a", "Lab A", `/lab/${at}/book-a`, { los: [lo("step", "Setup", "Setup", `/lab/${at}/book-a/Setup`, { shortTitle: "Setup" })] })
        ]
      })
    ]
  } as unknown as Course;
}

type Sent = { method: string; path: string; body: Record<string, unknown> };

describeFeature(feature, ({ Background, AfterEachScenario, Rule }) => {
  let course: Course;
  let target: HTMLElement;
  let component: ReturnType<typeof mount> | undefined;
  let sent: Sent[];
  let reachable: boolean;

  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
  };
  const signedIn = (_ctx: unknown, login: string) => {
    tutorsId.value = { login } as never;
  };
  const cannotReach = () => {
    reachable = false;
  };
  const showError = async (address: string, from: string | null, status = 404, courseId: string | undefined = "web-dev-101") => {
    component = mount(ErrorView, { target, props: { status, courseId, address, from } });
    await settle();
  };
  const press = async (_ctx: unknown, name: string) => {
    const button = [...target.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);
    expect(button, `a button named ${name}`).toBeDefined();
    button!.click();
    await settle();
  };
  const says = (_ctx: unknown, text: string) => expect(target.textContent).toContain(text);
  const silent = (_ctx: unknown, text: string) => expect(target.textContent).not.toContain(text);

  Background(({ Given, And }) => {
    Given("the course {string} has the note {string} and the lab {string} with the step {string}", (_ctx, id: string, note: string, lab: string) => {
      course = webDev();
      decorateCourseTree(course, id, `${id}.netlify.app`);
      expect(course.loIndex.has(note)).toBe(true);
      expect(course.loIndex.has(lab)).toBe(true);
      courseService.courses.clear();
      courseService.labs.clear();
      courseService.courses.set(id, course);
      tutorsId.value = null;
      sent = [];
      reachable = true;
      vi.stubGlobal("fetch", async (path: string, init: { method: string; body?: string }) => {
        sent.push({ method: init.method, path, body: JSON.parse(init.body ?? "{}") });
        if (!reachable) throw new TypeError("Failed to fetch");
        return new Response(null, { status: 204 });
      });
      target = document.createElement("div");
      document.body.append(target);
    });
    And("{string} is an educator of the course", (_ctx, login: string) => {
      course.enrollment = { educators: [login] } as never;
    });
  });
  AfterEachScenario(() => {
    if (component) unmount(component);
    component = undefined;
    target.remove();
    vi.unstubAllGlobals();
  });

  Rule("If the address of a course page matches nothing in the course, then the reader shall show the page not found error and name the course it belongs to.", ({ RuleScenarioOutline }) => {
    let failure: unknown;
    let opened: { title?: string } | undefined;
    // What each route's load does with the address in the browser's bar.
    const open = async (address: string) => {
      setPageNotFoundHandler((e: PageNotFoundError) => {
        throw { status: 404, courseId: e.courseId };
      });
      failure = opened = undefined;
      const [, type, id] = address.split("/");
      const { fetch } = globalThis;
      try {
        if (type === "lab") opened = (await courseService.readLab(id, address, fetch)).lab;
        else if (type === "notebook") opened = (await courseService.readNotebook(id, address, fetch)).notebook;
        else if (type === "topic") opened = await courseService.readTopic(id, address, fetch);
        else opened = await courseService.readLo(id, address, fetch);
      } catch (cause) {
        failure = cause;
      }
    };
    RuleScenarioOutline("An address the course does not have", ({ When, Then }, variables) => {
      When('a student opens "<address>"', () => open(variables.address));
      Then("the reader shall show a 404 error for the course {string}", (_ctx, courseId: string) => {
        expect(opened).toBeUndefined();
        expect(failure).toEqual({ status: 404, courseId });
      });
    });
    RuleScenarioOutline("An address the course has still opens", ({ When, Then }, variables) => {
      When('a student opens "<address>"', () => open(variables.address));
      Then('the reader shall show "<title>"', () => {
        expect(failure).toBeUndefined();
        expect(opened?.title).toBe(variables.title);
      });
    });
  });

  Rule("While a signed-in student is on the page not found error of a course that has an educator, the reader shall offer to notify the lecturer.", ({ RuleScenario, RuleScenarioOutline }) => {
    RuleScenario("A student sends the broken address and the page that linked to it", ({ Given, When, Then, And }) => {
      Given("{string} is signed in", signedIn);
      When("the error page is shown for {string}, reached from {string}", (_ctx, address: string, from: string) => showError(address, from));
      Then("the page shall ask {string}", says);
      And("nothing shall have been sent", () => expect(sent).toEqual([]));
      When("the student selects {string}", press);
      Then("the reader shall send the course {string}, the address {string} and the page {string}", (_ctx, id: string, route: string, from: string) => {
        expect(sent).toEqual([{ method: "POST", path: `/api/courses/${id}/broken-links`, body: { route, from } }]);
      });
      And("the page shall say {string}", says);
    });
    RuleScenario("A link that leaves the course's own addresses is offered for the course the student came from", ({ Given, When, Then }) => {
      Given("{string} is signed in", signedIn);
      When("the error page is shown for {string} with no course, reached from {string}", async (_ctx, address: string, from: string) => {
        component = mount(ErrorView, { target, props: { status: 404, address, from } });
        await settle();
      });
      Then("the page shall ask {string}", says);
    });
    RuleScenario("A report that does not reach the server can be sent again", ({ Given, And, When, Then }) => {
      Given("{string} is signed in", signedIn);
      And("the server cannot be reached", cannotReach);
      When("the error page is shown for {string}, reached from {string}", (_ctx, address: string, from: string) => showError(address, from));
      And("the student selects {string}", press);
      Then("the page shall say {string}", says);
      And("the button {string} shall be ready to use again", (_ctx, name: string) => {
        const button = [...target.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);
        expect(button?.disabled).toBe(false);
      });
    });
    RuleScenarioOutline("There is nobody to ask, or nobody to tell", ({ Given, Then }, variables) => {
      Given("<visitor> is on the error page and the course has <educators>", async () => {
        if (variables.visitor.includes("educator")) tutorsId.value = { login: "Lecturer" } as never;
        if (variables.visitor.includes("signed-in")) tutorsId.value = { login: "student" } as never;
        if (variables.educators === "no educators") course.enrollment = { educators: [] } as never;
        await showError("/note/web-dev-101/topic-1/renamed", null);
      });
      Then("the page shall not ask {string}", (ctx, text: string) => {
        expect(target.textContent).toContain("Page Not Found");
        silent(ctx, text);
      });
    });
    RuleScenario("An error other than page not found", ({ Given, When, Then }) => {
      Given("{string} is signed in", signedIn);
      When("the error page is shown with status {number} for {string}", (_ctx, status: number, address: string) => showError(address, null, status));
      Then("the page shall not ask {string}", silent);
    });
  });

  Rule("When an educator opens Broken Links in Educator Control, the reader shall list each reported address with the page that links to it, how often and when it was last reported.", ({ RuleScenario }) => {
    let reported: BrokenPage[];
    const given = (_ctx: unknown, route: string, reports: number, from: string) => {
      reported = [{ route, from, reports, firstReportedAt: "2026-12-20T09:00:00Z", lastReportedAt: "2026-12-24T09:00:00Z" }];
    };
    const openList = () => {
      component = mount(BrokenPages, { target, props: { course, pages: reported } });
      flushSync();
      expect(target.querySelector("time")?.getAttribute("datetime")).toBe("2026-12-24T09:00:00Z");
    };
    const linksTo = (_ctx: unknown, route: string) => expect([...target.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain(route);

    RuleScenario("The lecturer reads a report and marks it as fixed", ({ Given, When, Then, And }) => {
      Given("students reported {string} {number} times from {string}", given);
      When("the lecturer opens Broken Links", openList);
      Then("the list shall link to {string}", linksTo);
      And("the list shall link to {string} as {string}", (_ctx, route: string, title: string) => {
        expect([...target.querySelectorAll("a")].find((a) => a.getAttribute("href") === route)?.textContent?.trim()).toBe(title);
      });
      And("the list shall show {number} reports", (_ctx, count: number) => {
        expect([...target.querySelectorAll("dd")].map((dd) => dd.textContent)).toContain(String(count));
      });
      When("the lecturer selects {string}", press);
      Then("the reader shall ask the server to remove {string}", (_ctx, route: string) => {
        expect(sent).toEqual([{ method: "DELETE", path: "/api/courses/web-dev-101/broken-links", body: { route } }]);
      });
      And("the list shall say {string}", says);
    });
    RuleScenario("A removal the server refuses keeps the report", ({ Given, And, When, Then }) => {
      Given("students reported {string} {number} times from {string}", given);
      And("the server cannot be reached", cannotReach);
      When("the lecturer opens Broken Links", openList);
      And("the lecturer selects {string}", press);
      Then("the list shall say {string}", says);
      And("the list shall link to {string}", linksTo);
    });
  });
});
