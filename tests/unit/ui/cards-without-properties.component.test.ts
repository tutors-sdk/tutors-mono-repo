import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, expect, it, vi } from "vitest";
import type { Course, Lo } from "@tutors/tutors-model-lib";
import { currentCourse } from "../../../packages/svelte/runes/src/index.svelte.ts";
import Cards from "../../../packages/svelte/ui-components/src/learning-objects/layout/Cards.svelte";

// Locks and presence play no part here. The real modules load the community package, which this project
// compiles differently, so the coverage report would count its code a second time, uncovered.
vi.mock("../../../packages/svelte/utils/rbac/src/index.ts", () => ({
  rbacService: { isLoCardVisible: () => true, isLoLocked: () => false, isLockPending: () => false }
}));
vi.mock("../../../packages/svelte/community/src/index.ts", () => ({ LoRecord: class {} }));

let target: HTMLElement | undefined;
let component: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (component) unmount(component);
  target?.remove();
  currentCourse.value = null;
});

// A course with no properties.yaml has no `properties` at all: the generator only sets them from that file.
it("shows a course's cards when the course has no properties", async () => {
  const note = { type: "note", id: "note-1", route: "/note/demo/note-1", title: "Note one", hide: false } as unknown as Lo;
  currentCourse.value = { type: "course", id: "demo", courseId: "demo", route: "/course/demo", title: "Demo", los: [note] } as unknown as Course;
  target = document.createElement("div");
  document.body.append(target);
  component = mount(Cards, { target, props: { los: [note] } });
  flushSync();
  await tick();
  expect(target.textContent).toContain("Note one");
});
