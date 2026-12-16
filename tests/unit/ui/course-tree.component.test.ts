import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Lo } from "@tutors/tutors-model-lib";
import LoContextTreeView from "../../../packages/svelte/ui-primitives/src/components/LoContextTreeView.svelte";

vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/course/demo") } }));

// Two topics that each hold a unit called `unit-1`: a learning object's id is unique only among its
// siblings, and a unit shares its topic's route, so neither can name a node of the course tree.
function lo(type: string, id: string, route: string, title: string, children: Lo[] = []): Lo {
  return { type, id, route, title, los: children, hide: false } as unknown as Lo;
}
const course = lo("course", "demo", "/course/demo", "Demo", [
  lo("topic", "topic-1", "/topic/demo/topic-1", "Topic one", [
    lo("unit", "unit-1", "/topic/demo/topic-1", "Unit one", [lo("note", "note-1", "/note/demo/topic-1/unit-1/note-1", "Note A")])
  ]),
  lo("topic", "topic-2", "/topic/demo/topic-2", "Topic two", [
    lo("unit", "unit-1", "/topic/demo/topic-2", "Unit one", [lo("note", "note-1", "/note/demo/topic-2/unit-1/note-1", "Note B")])
  ])
]);

describe("the course tree", () => {
  let target: HTMLElement;
  let component: ReturnType<typeof mount>;

  beforeEach(() => {
    target = document.createElement("div");
    document.body.append(target);
    component = mount(LoContextTreeView, { target, props: { lo: course, isVisible: () => true } });
    flushSync();
  });
  afterEach(() => {
    unmount(component);
    target.remove();
  });

  it("gives every element a distinct id when sibling learning objects in different branches share an id", () => {
    const ids = [...target.querySelectorAll("[id]")].map((element) => element.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it("opens only the unit that was chosen, not every unit with the same id", () => {
    const units = [...target.querySelectorAll<HTMLElement>('[role="treeitem"][aria-level="2"]')];
    const expanded = () => units.map((unit) => unit.getAttribute("aria-expanded"));
    expect(units).toHaveLength(2);
    expect(expanded()).toEqual(["false", "false"]);
    units[0].querySelector<HTMLElement>(".tree-section")!.click();
    flushSync();
    expect(expanded()).toEqual(["true", "false"]);
  });
});
