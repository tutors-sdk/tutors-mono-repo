import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect, vi } from "vitest";
import { readText } from "../../../../tools/scripts/checks/lib/repo.ts";

const feature = await loadFeature("tests/bdd/features/student/whiteboard-own-scripts.feature");

/** The names an ES module's export lists give away. */
const exportedNames = (source: string) => [...source.matchAll(/export \{([^}]*)\}/g)].flatMap((m) => m[1].split(",").map((name) => name.trim()));

describeFeature(feature, ({ Rule }) => {
  Rule("When a whiteboard opens, the reader shall load every script, style and font it needs from the reader's own site.", ({ RuleScenarioOutline, RuleScenario }) => {
    RuleScenarioOutline("A whiteboard page", ({ Given, When, Then, And }, { page, entry }) => {
      let html = "";
      let addresses: string[] = [];
      Given('the whiteboard page "<page>"', () => {
        html = readText(`src/apps/reader/static/${page}`);
      });
      When("its addresses are read", () => {
        addresses = [...html.matchAll(/(?:\b(?:src|href)=|\bfrom |\bimport ?\(? ?|\burl\(|@import )["']?([^"')\s>]+)["')]/g)].map((m) => m[1]);
      });
      Then("every one is on the reader's own site", () => {
        expect(addresses).toContain(`/whiteboard-lib/${entry}`);
        expect(addresses.filter((address) => !/^\/(?!\/)/.test(address))).toEqual([]);
        expect(html).not.toContain("importmap");
      });
      And('"<entry>" exports every name the page imports from it', () => {
        const imported = /import \{([^}]*)\} from "\/whiteboard-lib\//.exec(html)![1].split(",").map((name) => name.trim());
        expect(exportedNames(readText(`src/apps/reader/whiteboard/scripts/${entry}`))).toEqual(expect.arrayContaining(imported));
      });
    });

    RuleScenario("Excalidraw's fonts", ({ Given, When, Then }) => {
      const page: { EXCALIDRAW_ASSET_PATH?: string } = {};
      Given("the bundle the whiteboard pages load", () => {
        for (const entry of ["editor.js", "viewer.js"]) expect(readText(`src/apps/reader/whiteboard/scripts/${entry}`)).toContain('import "./asset-path.js";');
      });
      When("Excalidraw asks where its fonts are", async () => {
        vi.stubGlobal("window", page);
        // @ts-expect-error a plain JavaScript module with nothing to import
        await import("../../../../src/apps/reader/whiteboard/scripts/asset-path.js");
        vi.unstubAllGlobals();
      });
      Then("the answer is {string}", (_ctx: unknown, path: string) => {
        expect(page.EXCALIDRAW_ASSET_PATH).toBe(path);
      });
    });
  });
});
