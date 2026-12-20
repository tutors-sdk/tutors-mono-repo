import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect } from "vitest";
import { fixCourse, MemoryFileSystem, validate, type Finding } from "../../../../src/course/rules/src/mod.ts";
import { validateFixture, type FixtureForm } from "../../../support/validate-fixtures.ts";
import { byCodeUnit } from "../../../../tools/scripts/lib/order.mjs";

const feature = await loadFeature("tests/bdd/features/instructor/course-validation.feature");

describeFeature(feature, ({ Rule }) => {
  let course: MemoryFileSystem;
  let findings: Finding[];

  const givenFixture = (_ctx: unknown, form: string, rule: string) => {
    course = new MemoryFileSystem(validateFixture(rule, form as FixtureForm));
  };
  const whenValidated = async () => {
    findings = await validate(course);
  };
  const exactly = (_ctx: unknown, expected: string) => {
    const actual = findings.map((f) => `${f.rule} ${f.severity} ${f.path === "" ? "<root>" : f.path}`).sort(byCodeUnit);
    expect(actual).toEqual(expected.split("; ").sort(byCodeUnit));
  };
  const none = () => expect(findings).toEqual([]);
  const findingFor = (path: string) => findings.find((f) => f.path === path)!;
  const says = (_ctx: unknown, path: string, text: string) => expect(findingFor(path).message).toContain(text);
  const suggests = (_ctx: unknown, path: string, name: string) => expect(findingFor(path).suggestedName).toBe(name);

  Rule("If a course folder has no course.md at its root, then tutors shall report rule V001 against the course folder.", ({ RuleScenario }) => {
    RuleScenario("A folder of topics with no course.md", ({ Given, When, Then }) => {
      Given("the {string} course of fixture {string}", givenFixture);
      When("the course is validated", whenValidated);
      Then("the findings shall be exactly {string}", exactly);
    });
    RuleScenario("The same course with its course.md", ({ Given, When, Then }) => {
      Given("the {string} course of fixture {string}", givenFixture);
      When("the course is validated", whenValidated);
      Then("there shall be no findings", none);
    });
  });

  Rule(
    "If a folder in the course, a unit, a side or a topic has a name that starts with no learning-object kind and holds course material (slides, a video id, lab steps, a page named for a kind or a learning object), then tutors shall report rule V002 against that folder with a sentence saying it won't appear in the course.",
    ({ RuleScenario }) => {
      RuleScenario("Folders named for a week, a lab and slides are each named once", ({ Given, When, Then, And }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the findings shall be exactly {string}", exactly);
        And("the finding for {string} shall say {string}", says);
        And("the finding for {string} shall suggest the name {string}", suggests);
      });
      RuleScenario("Typed folders, an img folder and hidden folders pass", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("there shall be no findings", none);
      });
    }
  );

  Rule("If a unit, side or topic folder holds no .md file, then tutors shall report rule V003 against that folder.", ({ RuleScenario }) => {
    RuleScenario("A unit and a topic with no descriptor", ({ Given, When, Then }) => {
      Given("the {string} course of fixture {string}", givenFixture);
      When("the course is validated", whenValidated);
      Then("the findings shall be exactly {string}", exactly);
    });
    RuleScenario("The same course with descriptors", ({ Given, When, Then }) => {
      Given("the {string} course of fixture {string}", givenFixture);
      When("the course is validated", whenValidated);
      Then("there shall be no findings", none);
    });
  });

  Rule(
    "If a talk lacks a .md or holds more than one PDF, a note holds other than one .md, or a lab's steps are misnamed, then tutors shall report rule V004 against the folder or file at fault.",
    ({ RuleScenario }) => {
      RuleScenario("Two PDFs, two notes and a misnamed step", ({ Given, When, Then, And }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the findings shall be exactly {string}", exactly);
        And("the finding for {string} shall say {string}", says);
      });
      RuleScenario("Each talk with one deck, each note with one file, contiguous steps", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("there shall be no findings", none);
      });
    }
  );

  Rule(
    "If a web link's weburl file or a GitHub link's githubid file is missing or its first line is not an address, then tutors shall report rule V005 against the link.",
    ({ RuleScenario }) => {
      RuleScenario("A missing weburl, an empty weburl and a githubid in prose", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the findings shall be exactly {string}", exactly);
      });
      RuleScenario("Each link file holding its address", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("there shall be no findings", none);
      });
    }
  );

  Rule(
    "If properties.yaml, calendar.yaml, enrollment.yaml or badges.yaml does not parse or does not have the shape the generator reads, then tutors shall report rule V006 against that file.",
    ({ RuleScenario }) => {
      RuleScenario("A tab in properties, a calendar with no weeks and an enrollment that is a bare list", ({ Given, When, Then, And }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the findings shall be exactly {string}", exactly);
        And("the finding for {string} shall say {string}", says);
      });
      RuleScenario("The same files written as the generator reads them", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("there shall be no findings", none);
      });
    }
  );
  Rule(
    "If a folder in the course, a unit, a side or a topic has a name that starts with no learning-object kind and holds only working files, then tutors shall report rule V018 as a warning against that folder, saying students won't see it and offering no fix.",
    ({ RuleScenario }) => {
      RuleScenario("Code, scripts and exam notes kept beside a course", ({ Given, When, Then, And }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the findings shall be exactly {string}", exactly);
        And("the finding for {string} shall say {string}", says);
        And("the finding for {string} shall offer no fix", (_ctx: unknown, path: string) => {
          expect(findingFor(path).fix).toBeUndefined();
          expect(findingFor(path).suggestedName).toBeUndefined();
        });
      });
      RuleScenario("The course without its working folders", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("there shall be no findings", none);
      });
    }
  );

  Rule(
    "For a folder of no learning-object kind inside a lab, note, talk or other single learning object, tutors shall treat it as that learning object's resources and report neither V002 nor V018 against it.",
    ({ RuleScenario }) => {
      RuleScenario("A lab's assets folder of downloads is not named", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the folder {string} shall not be named", (_ctx: unknown, path: string) => expect(findings.filter((f) => f.path.startsWith(path))).toEqual([]));
      });
    }
  );

  Rule(
    "If a talk holds no PDF, Marp deck or videoid, or a tutorial holds no PDF, then tutors shall report rule V023 as a warning, never an error, against that folder, saying students see its card with nothing behind it until the PDF is added.",
    ({ RuleScenario }) => {
      RuleScenario("A course built as a structure first, before its PDFs", ({ Given, When, Then, And }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the findings shall be exactly {string}", exactly);
        And("the finding for {string} shall say {string}", says);
        And("the course shall have no errors", () => expect(findings.filter((f) => f.severity === "error")).toEqual([]));
      });
      RuleScenario("The same course once each PDF is in its folder", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("there shall be no findings", none);
      });
    }
  );

  Rule(
    "If a lab's first step is numbered above 01 or its steps skip a number, then tutors shall report rule V019 as a warning against the lab, saying students still see every step.",
    ({ RuleScenario }) => {
      RuleScenario("A gap in one lab's steps and another lab starting at 02", ({ Given, When, Then, And }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the findings shall be exactly {string}", exactly);
        And("the finding for {string} shall say {string}", says);
      });
      RuleScenario("Steps numbered from 00 or 01 with no gaps", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("there shall be no findings", none);
      });
    }
  );

  Rule(
    "If a folder V002 names becomes a learning-object kind once its name is tidied to lower case and hyphens, then tutors shall suggest that tidied name, keeping the kind, rather than a topic.",
    ({ RuleScenario }) => {
      RuleScenario("A lab and a talk whose names only need tidying", ({ Given, When, Then, And }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the finding for {string} shall suggest the name {string}", suggests);
        And("the finding for {string} shall also suggest the name {string}", suggests);
      });
    }
  );

  Rule(
    "If a lab holds a .md not named as a step, then tutors shall offer, as the V004 finding's fix, a rename to a step name that keeps the page's title, using a free step number the name already starts with or else the number after the lab's last step.",
    ({ RuleScenario }) => {
      const offers = (_ctx: unknown, path: string, to: string) => expect(findingFor(path).fix).toEqual({ op: "move", from: path, to });
      RuleScenario("A notes page after three steps becomes step 04", ({ Given, When, Then }) => {
        Given("the {string} course of fixture {string}", givenFixture);
        When("the course is validated", whenValidated);
        Then("the finding for {string} shall offer the rename to {string}", offers);
      });
      RuleScenario("A page numbered without the dot keeps its number, the rest follow the last step, and the fixes settle", ({ Given, When, Then, And }) => {
        let lab = "";
        Given("a lab {string} holding {string}", (_ctx: unknown, path: string, files: string) => {
          lab = path;
          const pages = Object.fromEntries(files.split(", ").map((file) => [`${path}/${file}`, `# ${file}\n`]));
          course = new MemoryFileSystem({ "course.md": "# Course\n", "topic-01/topic.md": "# Week one\n", ...pages });
        });
        When("the course is validated", whenValidated);
        Then("the finding for {string} shall offer the rename to {string}", offers);
        And("the finding for {string} shall next offer the rename to {string}", offers);
        And("the finding for {string} shall then offer the rename to {string}", offers);
        And("once the fixes are applied the lab shall have no V004 finding", async () => {
          const { findings: left } = await fixCourse(course);
          expect(left.filter((f) => f.rule === "V004" && f.path.startsWith(lab))).toEqual([]);
        });
      });
    }
  );
});
