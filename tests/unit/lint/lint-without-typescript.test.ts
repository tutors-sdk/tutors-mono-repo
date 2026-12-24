// The lint pass parses TypeScript without the `typescript` package
// (tools/scripts/lint), so a TypeScript major does not wait on typescript-eslint.
import type { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { byCodeUnit } from "../../../tools/scripts/lib/order.mjs";
import { parse } from "svelte/compiler";
import { keepTypeImports, parseForESLint, typescript } from "../../../tools/scripts/lint/strip-types-parser.mjs";
import plugin, { typeReferences } from "../../../tools/scripts/lint/svelte-typescript-plugin.mjs";

describe("strip-types parser", () => {
  it("keeps every offset when it strips types", () => {
    const code = "const a: Map<string, number> = new Map();\nexport const b = a as unknown as number;\n";
    // oxlint-disable-next-line typescript/no-explicit-any
    const ast: any = parseForESLint(code, { filePath: "x.ts" }).ast;
    const b = ast.body[1].declaration.declarations[0];
    expect(code.slice(b.id.range[0], b.id.range[1])).toBe("b");
    expect(ast.body[0].declarations[0].init.range[0]).toBe(code.indexOf("new Map"));
  });

  it("leaves JavaScript files as they are", () => {
    const { ast } = parseForESLint("export const x = 1 < 2;", { filePath: "x.js" });
    expect(ast.body).toHaveLength(1);
  });

  it("parses enums and parameter properties, which type stripping alone refuses", () => {
    const code = "enum Mode { A, B }\nclass C { constructor(private readonly n: number) {} }\n";
    expect(parseForESLint(code, { filePath: "x.ts" }).ast.body.length).toBeGreaterThan(0);
  });

  it("turns type-only imports into bindings of the same length", () => {
    for (const line of ['import type { A, B } from "x";', 'import { a, type B } from "x";', 'import type X from "y";']) {
      const kept = keepTypeImports(line);
      expect(kept).toHaveLength(line.length);
      expect(kept).not.toMatch(/\btype\b/);
    }
    expect(keepTypeImports('export type { A } from "x";')).toBe('export type { A } from "x";');
  });

  it("parses Svelte script blocks with their type imports kept as bindings", () => {
    // oxlint-disable-next-line typescript/no-explicit-any
    const ast: any = typescript.parseForESLint('import type { Lo } from "m";\nlet x: Lo | undefined = $state();', {}).ast;
    expect(ast.body[0].type).toBe("ImportDeclaration");
    expect(ast.body[0].specifiers[0].local.name).toBe("Lo");
  });
});

describe("svelte-typescript plugin", () => {
  const component = `<script lang="ts">
  import type { Lo } from "m";
  import { Worker } from "w";
  import type { Unused } from "u";
  let w: Worker | undefined;
  let items: Array<Lo> = [];
  let n: typeof w = undefined;
</script>
<p>{items[0]?.title!}</p>
<p>{(w as any)}</p>`;

  it("finds the names used in type positions", () => {
    const names = typeReferences(parse(component, { modern: true }));
    expect(([...names] as string[]).sort(byCodeUnit)).toEqual(["Array", "Lo", "Worker", "w"]);
  });

  it("reports non-null assertions on optional chains and any in template expressions", async () => {
    const { Linter } = await import("eslint");
    const svelte = (await import("eslint-plugin-svelte")).default;
    const svelteParser = svelte.configs.recommended.find((c) => c.languageOptions?.parser)?.languageOptions?.parser;
    const linter = new Linter({ configType: "flat" });
    const messages = linter.verify(
      component,
      [
        {
          files: ["**/*.svelte"],
          plugins: { "tutors-ts": plugin as ESLint.Plugin },
          languageOptions: { parser: svelteParser, parserOptions: { parser: { ts: typescript } } },
          rules: {
            "no-unused-vars": "warn",
            "tutors-ts/type-usage": "error",
            "tutors-ts/no-non-null-asserted-optional-chain": "warn",
            "tutors-ts/no-explicit-any": "warn"
          }
        }
      ],
      "C.svelte"
    );
    const found = messages.map((m) => `${m.ruleId}:${m.line}`).sort();
    expect(found).toEqual(["no-unused-vars:4", "no-unused-vars:7", "tutors-ts/no-explicit-any:10", "tutors-ts/no-non-null-asserted-optional-chain:9"]);
  });
});
