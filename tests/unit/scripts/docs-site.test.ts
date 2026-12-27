import { describe, expect, it } from "vitest";
import { readComponent } from "../../../tools/scripts/docs-site/components.ts";
import { brief, importOf } from "../../../tools/scripts/docs-site/pages.ts";
import { endpointComment, methodsOf, routePath } from "../../../tools/scripts/docs-site/routes.ts";

const component = (script: string, markup = "<p></p>") => readComponent(`<script lang="ts">\n${script}\n</script>\n${markup}`);

describe("a component's props", () => {
  it("reads a type written in place, an alias and an intersection", () => {
    expect(component("let { a }: { a: number } = $props();").props).toMatchObject([{ name: "a", type: "number", required: true }]);
    const { props, alsoAccepts } = component("type Props = { a: number } & HTMLAttributes<HTMLElement>;\nlet { a, ...rest }: Props = $props();");
    expect(props.map(({ name }) => name)).toEqual(["a"]);
    expect(alsoAccepts).toEqual(["HTMLAttributes<HTMLElement>"]);
  });

  it("names the props of a component that gives them no type", () => {
    expect(component("let { labelled = false, lo } = $props();").props).toMatchObject([
      { name: "labelled", type: "", required: false, default: "false" },
      { name: "lo", type: "", required: true, default: "" }
    ]);
  });

  it("marks a bindable prop, with the default inside $bindable", () => {
    expect(component("let { open = $bindable(false) }: { open?: boolean } = $props();").props).toMatchObject([{ name: "open", bindable: true, default: "false", required: false }]);
  });

  it("takes a description from @component and from no other comment", () => {
    expect(component("", "<!-- @component\n  A card. -->\n<p></p>").description).toBe("A card.");
    expect(component("", "<!-- why this div is here -->\n<p></p>").description).toBe("");
  });
});

describe("a route", () => {
  it("leaves (group) folders out of its path", () => {
    expect(routePath("(course-reader)/lab/[courseid]/[...loid]")).toBe("/lab/[courseid]/[...loid]");
    expect(routePath("(home)")).toBe("/");
  });

  it("reads methods declared and re-exported", () => {
    expect(methodsOf('export async function POST() {}\nexport const GET = 1;\nexport { metricsEndpoint as OPTIONS } from "x";')).toEqual(["GET", "OPTIONS", "POST"]);
  });

  it("takes the comment of the file, or else the one directly above its first handler", () => {
    expect(endpointComment("/**\n * Locks one.\n *\n * More.\n */\nimport x from 'x';")).toBe("Locks one.");
    expect(endpointComment("import x from 'x';\n/** Saves it. */\nexport const PUT = 1;")).toBe("Saves it.");
    expect(endpointComment("/* licence */\n/** A helper. */\nconst a = 1;\nexport const PUT = 1;")).toBe("");
  });
});

describe("a name in a table", () => {
  it("keeps whole sentences of a long summary and never half a code span", () => {
    expect(brief(`Short one. ${"x".repeat(400)}`)).toBe("Short one.");
    expect(brief(`\`${"x".repeat(400)}\``)).not.toContain("`");
    expect(brief("See {@link Course} and {@link Lo | an object}.")).toBe("See Course and an object.");
  });

  it("imports a type as a type and a default export by its module's name", () => {
    expect(importOf("@tutors/x", { name: "Lo", kind: "interface" })).toBe('import type { Lo } from "@tutors/x"');
    expect(importOf("@tutors/x-y", { name: "default", kind: "variable" })).toBe('import xY from "@tutors/x-y"');
  });
});
