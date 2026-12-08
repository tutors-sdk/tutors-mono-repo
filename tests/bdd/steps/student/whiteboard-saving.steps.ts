import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";

vi.mock("../../../../packages/adapters/driven/store-supabase/node_modules/@supabase/supabase-js/dist/index.mjs", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("@supabase/supabase-js", async () => ({ createClient: (await import("../../support/supabase-recorder.ts")).createClient }));
vi.mock("$app/env/public", async () => {
  const { publicEnv } = await import("../../support/supabase-recorder.ts");
  const { READER_ORIGIN } = await import("../../support/reader-api.ts");
  return Object.assign(publicEnv, { PUBLIC_READER_URL: READER_ORIGIN });
});
vi.mock("$app/env/private", async () => (await import("../../support/supabase-recorder.ts")).privateEnv);
vi.mock("$app/env", () => ({ browser: true, building: false, goto: vi.fn() }));

import type { Course, Lo } from "../../../../packages/jsr/model/src/tutors.ts";
import type { WhiteboardRoom } from "../../../../packages/application/src/ports/whiteboard.ts";
import { adapters } from "../../../../packages/adapters/driving/svelte-state/src/adapters.ts";
import { saveWhiteboardScene } from "../../../../packages/adapters/driving/ui-components/src/learning-objects/content/whiteboard/whiteboard-scene.ts";
import { whiteboardRoomId } from "../../../../packages/adapters/driven/store-supabase/src/server/learner-store.ts";
import { freshBrowser, githubUser, labsOf, publishedCourse, signIn } from "../../support/connect.ts";
import { readerRequest } from "../../support/reader-api.ts";
import { recorder } from "../../support/supabase-recorder.ts";

const feature = await loadFeature("tests/bdd/features/student/whiteboard-saving.feature");

type Element = { id: string; type: string; version: number; x?: number; fileId?: string };
type File = { id: string; mimeType: string; dataURL: string };

/** An image's bytes as Excalidraw keeps them: a data: URL, here of `bytes` characters of payload. */
function imageFile(id: string, bytes = 32): File {
  return { id, mimeType: "image/png", dataURL: `data:image/png;base64,${id.replace(/[^a-z0-9]/gi, "A").padEnd(bytes, "A")}` };
}
const shape = (version = 1, x = 0): Element => ({ id: "shape-1", type: "rectangle", version, x });
const image = (id: string): Element => ({ id: `el-${id}`, type: "image", version: 1, fileId: id });

describeFeature(feature, ({ Background, Rule }) => {
  let course: Course;
  let lab: Lo;
  let room: WhiteboardRoom;
  let openedFiles: unknown = {};
  let elements: Element[] = [];
  let status = "";
  let response: Response;

  const roomId = (r: WhiteboardRoom) => whiteboardRoomId(r.courseId as never, r.route as never, r.shared ? null : "alice");
  const personal = (): WhiteboardRoom => ({ courseId: course.courseId, route: lab.route, shared: false });
  const shared = (): WhiteboardRoom => ({ courseId: course.courseId, route: lab.route, shared: true });
  const stored = (r: WhiteboardRoom) => recorder.rows("whiteboard_scenes").find((row) => row.room_id === roomId(r));
  const seedBoard = (r: WhiteboardRoom, imageId: string) =>
    recorder.seed("whiteboard_scenes", [{ room_id: roomId(r), elements: [shape(), image(imageId)], app_state: {}, files: { [imageId]: imageFile(imageId) }, updated_at: "2026-12-01T00:00:00Z" }]);

  async function openBoard(r: WhiteboardRoom) {
    room = r;
    const scene = await adapters().whiteboard!.load(r);
    elements = structuredClone((scene?.elements as Element[]) ?? []);
    openedFiles = scene?.files ?? {};
  }
  async function editorSends(files: Record<string, unknown>) {
    status = await saveWhiteboardScene(adapters().whiteboard!, room, { elements, files }, openedFiles);
  }
  const moveShape = () => {
    elements = elements.map((el) => (el.id === "shape-1" ? shape(el.version + 1, (el.x ?? 0) + 10) : el));
  };
  const holdsImages = (r: WhiteboardRoom, ids: string) => {
    const files = stored(r)?.files as Record<string, File>;
    expect(Object.keys(files).sort()).toEqual(ids.split(", ").sort());
    for (const id of ids.split(", ")) expect(files[id]).toEqual(imageFile(id));
  };
  const onlyImage = (r: WhiteboardRoom, id: string) => {
    expect(stored(r)?.elements).toEqual([shape(), image(id)]);
    expect(stored(r)?.files).toEqual({ [id]: imageFile(id) });
  };

  Background(({ Given, And }) => {
    Given("the course {string} is published with a whiteboard lab", (_ctx, courseId: string) => {
      freshBrowser();
      course = publishedCourse(courseId, 1);
      lab = labsOf(course)[0];
      openedFiles = {};
      elements = [];
      status = "";
    });
    And("{string} is signed in to the reader", async (_ctx, name: string) => {
      await signIn(githubUser(name));
    });
  });

  Rule("When a whiteboard scene is saved, the reader shall store every image file the scene's elements reference with the scene.", ({ RuleScenario }) => {
    RuleScenario("Editing a personal board keeps its existing image", ({ Given, When, And, Then }) => {
      Given("Alice's personal board holds a shape and the image {string}", (_ctx, id: string) => seedBoard(personal(), id));
      When("Alice opens her personal board in the editor", () => openBoard(personal()));
      And("Alice moves the shape and the editor sends the scene without its files", async () => {
        moveShape();
        await editorSends({});
      });
      Then("the save reports {string}", (_ctx, expected: string) => expect(status).toBe(expected));
      And("Alice's personal board holds the image {string} with its original bytes", (_ctx, id: string) => holdsImages(personal(), id));
    });

    RuleScenario("An image whose file arrives after its element is saved", ({ Given, When, And, Then }) => {
      Given("the shared board is empty", () => expect(recorder.rows("whiteboard_scenes")).toEqual([]));
      When("Alice opens the shared board in the editor", () => openBoard(shared()));
      And("Alice adds the image {string} and the editor sends the scene with its file", async (_ctx, id: string) => {
        elements = [...elements, image(id)];
        await editorSends({ [id]: imageFile(id) });
      });
      Then("the shared board holds the images {string} with their original bytes", (_ctx, ids: string) => holdsImages(shared(), ids));
    });

    RuleScenario("Adding a second image keeps the first through repeated saves", ({ Given, When, And, Then }) => {
      Given("the shared board holds a shape and the image {string}", (_ctx, id: string) => seedBoard(shared(), id));
      When("Alice opens the shared board in the editor", () => openBoard(shared()));
      And("Alice adds the image {string} and the editor sends the scene with its file", async (_ctx, id: string) => {
        elements = [...elements, image(id)];
        await editorSends({ [id]: imageFile(id) });
      });
      And("Alice moves the shape and the editor sends the scene without its files", async () => {
        moveShape();
        await editorSends({});
      });
      Then("the shared board holds the images {string} with their original bytes", (_ctx, ids: string) => holdsImages(shared(), ids));
    });

    RuleScenario("A peer without the image file does not erase it", ({ Given, When, Then }) => {
      Given("the shared board holds a shape and the image {string}", (_ctx, id: string) => seedBoard(shared(), id));
      When("a peer whose editor never loaded {string} moves the shape and saves the scene", async (_ctx, id: string) => {
        // The peer joined over the relay: it has the elements but was never opened with the stored files.
        room = shared();
        openedFiles = {};
        elements = [shape(2, 10), image(id)];
        await editorSends({});
      });
      Then("the shared board holds the images {string} with their original bytes", (_ctx, ids: string) => holdsImages(shared(), ids));
    });
  });

  Rule("If a whiteboard scene is malformed or larger than 4 MiB, then the reader shall keep the last saved scene and report that the changes were not saved.", ({ RuleScenario }) => {
    RuleScenario("An oversize scene is not written", ({ Given, When, And, Then }) => {
      Given("Alice's personal board holds a shape and the image {string}", (_ctx, id: string) => seedBoard(personal(), id));
      When("Alice opens her personal board in the editor", () => openBoard(personal()));
      And("Alice adds a {number} MiB image {string} and the editor sends the scene with its file", async (_ctx, mib: number, id: string) => {
        elements = [...elements, image(id)];
        await editorSends({ [id]: imageFile(id, mib * 1024 * 1024) });
      });
      Then("the save reports {string}", (_ctx, expected: string) => expect(status).toBe(expected));
      And("Alice's personal board still holds only the image {string}", (_ctx, id: string) => onlyImage(personal(), id));
    });

    RuleScenario("A malformed image file is not written", ({ Given, When, And, Then }) => {
      Given("Alice's personal board holds a shape and the image {string}", (_ctx, id: string) => seedBoard(personal(), id));
      When("Alice opens her personal board in the editor", () => openBoard(personal()));
      And("the editor sends a scene whose image file {string} has no data", async (_ctx, id: string) => {
        elements = [...elements, image(id)];
        await editorSends({ [id]: { id, mimeType: "image/png" } });
      });
      Then("the save reports {string}", (_ctx, expected: string) => expect(status).toBe(expected));
      And("Alice's personal board still holds only the image {string}", (_ctx, id: string) => onlyImage(personal(), id));
    });

    RuleScenario("The reader refuses a malformed save that skips the editor", ({ Given, When, Then, And }) => {
      Given("Alice's personal board holds a shape and the image {string}", (_ctx, id: string) => seedBoard(personal(), id));
      When("a request saves Alice's personal board with an image file {string} that has no data", async (_ctx, id: string) => {
        response = await readerRequest("PUT", "/api/whiteboard", { ...personal(), elements: [shape(2), image(id)], files: { [id]: { id } } });
      });
      Then("the reader answers {number}", (_ctx, code: number) => expect(response.status).toBe(code));
      And("Alice's personal board still holds only the image {string}", (_ctx, id: string) => onlyImage(personal(), id));
    });
  });
});
