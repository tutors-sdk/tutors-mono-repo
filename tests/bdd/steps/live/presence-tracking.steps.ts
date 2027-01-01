import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";

// The seams: Supabase (by the path product code resolves, and by name for a hoisted install), the public env,
// SvelteKit and the identity adapter. Everything between them is product code.
vi.mock("../../../../src/services/community/node_modules/@supabase/supabase-js/dist/index.mjs", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("@supabase/supabase-js", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("$app/env/public", async () => ({ ...(await import("../../support/supabase-recorder.ts")).publicEnv, PUBLIC_READER_ORIGIN: "https://tutors.dev" }));
// `$app/env` and `$app/navigation` are aliased to one stub file, so one mock serves both.
vi.mock("$app/env", () => ({ browser: true, goto: vi.fn() }));
vi.mock("$app/env/private", async () => (await import("../../support/supabase-recorder.ts")).privateEnv);

import { freshBrowser, labsOf, loEventArrives, publishedCourse, studentOpensLab } from "../../support/connect.ts";
import { liveService } from "../../../../src/services/community/src/services/live.svelte.ts";
import { presenceService } from "../../../../src/services/community/src/services/presence.svelte.ts";
import { activityUrl } from "../../../../src/ui/primitives/src/utils/site-urls.ts";

const feature = await loadFeature("tests/bdd/features/live/presence-tracking.feature");

const list = (csv: string) => csv.split(",").map((item) => item.trim());

describeFeature(feature, ({ Rule }) => {
  Rule("When students come online, the live dashboard shall show one card per course they are on and the number of students active.", ({ RuleScenario }) => {
    RuleScenario("Display courses with active students", ({ Given, When, Then, And }) => {
      // The home page of the live app: one listener on the channel every reader broadcasts to.
      Given("I am viewing the live dashboard", async () => {
        freshBrowser();
        await liveService.startGlobalPresenceService();
      });
      // Each student signs in to the reader and opens a lab; what reaches the dashboard is the reader's own broadcast.
      When("{number} students come online across the courses {string}", async (_ctx, count: number, courseIds: string) => {
        const courses = list(courseIds).map((courseId) => publishedCourse(courseId));
        for (let i = 0; i < count; i++) await studentOpensLab(`Student ${i + 1}`, courses[i % courses.length]);
      });
      Then("I should see {number} course cards, for {string}", (_ctx, count: number, courseIds: string) => {
        expect(liveService.coursesOnline.value).toHaveLength(count);
        expect(liveService.coursesOnline.value.map((lo) => lo.courseId)).toEqual(list(courseIds));
      });
      And("the dashboard should count {number} active students", (_ctx, count: number) => {
        expect(liveService.studentsOnline.value.map((lo) => lo.user?.fullName)).toEqual(Array.from({ length: count }, (_, i) => `Student ${i + 1}`));
      });
    });
  });

  Rule("When a student becomes active on a course, the live dashboard shall list the student with their avatar on that course's view.", ({ RuleScenario }) => {
    RuleScenario("Display individual student on a course", ({ Given, When, Then, And }) => {
      const course = publishedCourse("web-dev-101");
      // The course page of the live app listens through the presence service, on the channel of that course.
      Given("I am viewing the course detail for {string}", async (_ctx, courseId: string) => {
        freshBrowser();
        await presenceService.startPresenceListener(courseId);
      });
      When("a student {string} becomes active on {string}", (_ctx, name: string, courseId: string) => {
        loEventArrives(courseId, name, course, labsOf(course)[0]);
      });
      Then("I should see {string} in the active students list", (_ctx, name: string) => {
        expect(presenceService.studentsOnline.value.map((lo) => lo.user?.fullName)).toEqual([name]);
      });
      And("I should see their avatar {string}", (_ctx, avatar: string) => {
        expect(presenceService.studentsOnline.value[0].user?.avatar).toBe(avatar);
      });
    });
  });

  Rule("When a student's activity names a page, the live dashboard shall link the student's card to that page on the reader's own site.", ({ RuleScenarioOutline }) => {
    RuleScenarioOutline("A student's card stays on the reader's site", ({ When, Then }, variables) => {
      let link: string;
      When('a student\'s activity names the page "<page>"', () => {
        link = activityUrl({ type: "lab", loRoute: variables.page });
      });
      Then("the student's card should lead to the site {string}", (_ctx, site: string) => {
        expect(new URL(link).origin).toBe(site);
      });
    });
  });
});
