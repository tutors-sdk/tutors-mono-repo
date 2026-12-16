import { describe, expect, it } from "vitest";
import { ZOD_OBJECT_SCHEMA } from "../../../tools/scripts/generate-okf.ts";

const schemas = (source: string) => [...source.matchAll(new RegExp(ZOD_OBJECT_SCHEMA))].map((m) => [m[1], m[2]]);

describe("generate-okf: the Zod schema pattern", () => {
  it("reads each schema's name and body, with one level of nested braces", () => {
    const source = [
      "export const UserSchema = z.object({ id: z.string(), opts: { a: 1 } })",
      "export const Empty = z.object({})",
      "export const Nested = z.object({ a: z.object({ b: z.string() }) })"
    ].join("\n");
    expect(schemas(source)).toEqual([
      ["UserSchema", " id: z.string(), opts: { a: 1 } "],
      ["Empty", ""],
      // The body ends at the first "})" it can, so a nested z.object cuts it short, as it always has.
      ["Nested", " a: z.object({ b: z.string() "]
    ]);
  });

  it("gives up in linear time on text with many open braces and no closing })", () => {
    // CodeQL js/redos alert 11: each "{" could be read two ways, so the time doubled with every one.
    const source = "export const A = z.object({" + "{{}".repeat(28);
    const started = performance.now();
    expect(schemas(source)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(250);
  });
});
