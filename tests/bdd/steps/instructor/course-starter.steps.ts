import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { strFromU8, unzipSync } from "fflate";
import { expect } from "vitest";
import { POST } from "../../../../src/apps/reader/src/routes/(create)/create/course.zip/+server.ts";
import { fetchStarterZip } from "../../../../src/apps/reader/src/routes/(create)/create/download-starter.ts";
import { MemoryFileSystem, validate } from "../../../../src/course/rules/src/mod.ts";
import { newItem, starterCourseFiles, type StarterAnswers } from "../../../../src/course/creation/src/starter.ts";
import type { GeneratedFile } from "../../../../src/course/creation/src/generate.ts";
import { byCodeUnit } from "../../../../tools/scripts/lib/order.mjs";

const feature = await loadFeature("tests/bdd/features/instructor/course-starter.feature");

describeFeature(feature, ({ Rule }) => {
  let answers: StarterAnswers;
  let files: GeneratedFile[];
  let response: Response | undefined;
  let refused: number | undefined;
  let entries: Record<string, Uint8Array>;
  let server: () => Promise<Response>;
  let got: { name: string; zip: Blob };

  const course = (_ctx: unknown, name: string, topic: string, slides: string, sheet: string, link: string, url: string) => {
    answers = {
      courseName: name,
      lecturerName: "",
      icon: "",
      topics: [
        {
          title: topic,
          summary: "",
          icon: "",
          items: [
            { ...newItem("slides"), title: slides },
            { ...newItem("lab-sheet"), title: sheet },
            { ...newItem("link"), title: link, url }
          ]
        }
      ]
    };
  };
  const given = "a starter course {string} with a topic {string} holding slides {string}, a lab sheet {string} and a link {string} to {string}";
  const make = () => {
    files = starterCourseFiles(answers);
  };
  const file = (path: string) => files.find((f) => f.relativePath === path)!.content;
  const holds = (_ctx: unknown, path: string, text: string) => expect(file(path)).toContain(text);
  const ask = async (body: string) => {
    refused = undefined;
    try {
      response = await POST({ request: new Request("http://reader/create/course.zip", { method: "POST", headers: { "content-type": "application/json" }, body }) } as never);
    } catch (error) {
      response = undefined;
      refused = (error as { status?: number }).status;
    }
  };
  const asked = async () => {
    await ask(JSON.stringify(answers));
    if (response?.ok) entries = unzipSync(new Uint8Array(await response.arrayBuffer()));
  };

  Rule(
    "Tutors shall make a starter course as tutors-create's course root, a README, and one topic-NN folder at the course root per topic, holding the topic's card page and, for each card, a talk-NN folder for slides, a tutorial-NN folder for a lab sheet or a web-NN folder with its weburl for a link, with no unit, side unit or calendar.",
    ({ RuleScenario }) => {
      RuleScenario("Two topics with slides, a lab sheet and a link", ({ Given, And, When, Then }) => {
        Given(given, course);
        And("a second topic {string}", (_ctx, title: string) => {
          answers.topics.push({ title, summary: "", icon: "", items: [newItem("slides")] });
        });
        When("the starter course's files are made", make);
        Then("the course's files shall be exactly {string}", (_ctx, expected: string) => expect(files.map((f) => f.relativePath)).toEqual(expected.split("; ")));
        And("the file {string} shall hold {string}", holds);
      });
    }
  );

  Rule(
    "Where a lecturer chooses an icon for a starter course's card, tutors shall write that Iconify name to the card page's settings, or to properties.yaml for the course's own card.",
    ({ RuleScenario }) => {
      RuleScenario("The course and a topic with their own icons", ({ Given, And, When, Then }) => {
        Given(given, course);
        And("the course's icon is {string} and the topic's is {string}", (_ctx, courseIcon: string, topicIcon: string) => {
          answers.icon = courseIcon;
          answers.topics[0].icon = topicIcon;
        });
        When("the starter course's files are made", make);
        Then("the file {string} shall hold {string}", holds);
        And("the file {string} shall hold {string}", holds);
      });
      RuleScenario("No icons chosen", ({ Given, When, Then, And }) => {
        Given(given, course);
        When("the starter course's files are made", make);
        Then("the file {string} shall hold {string}", holds);
        And("the file {string} shall be {string}", (_ctx, path: string, text: string) => expect(file(path)).toBe(text.replaceAll("\\n", "\n")));
      });
    }
  );

  Rule(
    "When the reader is asked for a starter course's .zip, the reader shall build it on its server from the lecturer's answers alone and answer a .zip of one folder named for the course, for which tutors validate reports no error and a V023 warning for each folder waiting for its PDF.",
    ({ RuleScenario }) => {
      RuleScenario("The .zip of a course with slides, a lab sheet and a link", ({ Given, When, Then, And }) => {
        Given(given, course);
        When("the reader is asked for its .zip", asked);
        Then("the answer shall be a .zip named {string}", (_ctx, name: string) => {
          expect(response?.status).toBe(200);
          expect(response?.headers.get("content-type")).toBe("application/zip");
          expect(response?.headers.get("content-disposition")).toBe(`attachment; filename="${name}"`);
        });
        And("every file in it shall be under {string}", (_ctx, folder: string) => {
          expect(Object.keys(entries).length).toBeGreaterThan(0);
          for (const path of Object.keys(entries)) expect(path.startsWith(folder)).toBe(true);
        });
        And("tutors validate shall find exactly {string} in it", async (_ctx, expected: string) => {
          const inside = Object.fromEntries(Object.entries(entries).map(([path, bytes]) => [path.slice(path.indexOf("/") + 1), bytes]));
          const findings = await validate(new MemoryFileSystem(inside));
          expect(findings.map((f) => `${f.rule} ${f.severity} ${f.path}`).sort(byCodeUnit)).toEqual(expected.split("; ").sort(byCodeUnit));
        });
      });
    }
  );

  Rule(
    "If a starter course's answers have no course name, a topic or card with no title, a link with no web address, an icon that is not an Iconify name, or more topics or cards than a starter course holds, then the reader shall answer 422 naming each problem where it is and send no .zip.",
    ({ RuleScenario }) => {
      RuleScenario("A course with no name and a link with no address", ({ Given, When, Then }) => {
        Given(given, course);
        When("the reader is asked for its .zip", asked);
        Then("the answer shall be 422 naming {string} and {string}", async (_ctx, first: string, second: string) => {
          expect(response?.status).toBe(422);
          expect(response?.headers.get("content-type")).toContain("application/json");
          const body = (await response!.json()) as { problems: { topic: number | null; item: number | null; message: string }[] };
          expect(body.problems).toEqual([
            { topic: null, item: null, message: first },
            { topic: 0, item: 2, message: second }
          ]);
        });
      });
      RuleScenario("A request that is not answers at all", ({ When, Then }) => {
        When("the reader is asked for a .zip with the body {string}", (_ctx, body: string) => ask(body));
        Then("the answer's status shall be {int}", (_ctx, status: number) => expect(refused ?? response?.status).toBe(status));
      });
    }
  );

  Rule(
    "Tutors shall write into a starter course's README.md each folder that waits for a PDF, with the card it is for, and the Tutors Studio installers for Mac, Windows and Linux.",
    ({ RuleScenario }) => {
      RuleScenario("The README of a course with slides and a lab sheet", ({ Given, When, Then }) => {
        Given(given, course);
        When("the starter course's files are made", make);
        Then("the file {string} shall hold each of {string}", (_ctx, path: string, texts: string) => {
          for (const text of texts.split("; ")) expect(file(path)).toContain(text);
        });
      });
    }
  );

  Rule(
    "While the reader has no server, as in the static build Tutors Studio carries, the reader shall build a starter course's .zip in the browser from the same answers instead.",
    ({ RuleScenario }) => {
      const pageAsks = async () => {
        got = await fetchStarterZip(answers, (() => server()) as typeof fetch);
      };
      RuleScenario("The server's route is not there", ({ Given, And, When, Then }) => {
        Given(given, course);
        And("the reader's server answers 404", () => {
          server = async () => new Response("Not found", { status: 404 });
        });
        When("the page asks for the .zip", pageAsks);
        Then("the page shall have a .zip named {string} holding {string}", async (_ctx, name: string, path: string) => {
          expect(got.name).toBe(name);
          const inside = unzipSync(new Uint8Array(await got.zip.arrayBuffer()));
          expect(strFromU8(inside[path])).toBe("https://tutors.dev\n");
        });
      });
      RuleScenario("The server builds it", ({ Given, And, When, Then }) => {
        const fromServer = new Uint8Array([80, 75, 5, 6]);
        Given(given, course);
        And("the reader's server answers with its .zip", () => {
          server = async () => new Response(new Blob([fromServer]), { status: 200, headers: { "content-type": "application/zip" } });
        });
        When("the page asks for the .zip", pageAsks);
        Then("the page shall have the server's .zip", async () => expect(new Uint8Array(await got.zip.arrayBuffer())).toEqual(fromServer));
      });
    }
  );
});
