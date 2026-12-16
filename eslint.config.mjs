// ESLint now runs one pass: the Svelte rules (eslint-plugin-svelte), plus the
// core JavaScript rules for .svelte files, where only svelte-eslint-parser sees
// the template and both script blocks together. Everything else — the core
// rules for .ts/.js and every TypeScript rule — runs in oxlint (.oxlintrc.json).
//
// No pass loads the `typescript` package: .svelte scripts and .ts files are
// parsed by tools/scripts/lint/strip-types-parser.mjs (types stripped by amaro,
// parsed by espree), so linting does not hold TypeScript back a major version.
import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import * as stripTypesParser from "./tools/scripts/lint/strip-types-parser.mjs";
import svelteTypescript from "./tools/scripts/lint/svelte-typescript-plugin.mjs";

const svelteWarnings = {
  "svelte/require-each-key": "warn",
  "svelte/no-at-html-tags": "warn",
  "svelte/no-navigation-without-resolve": "warn",
  "svelte/prefer-svelte-reactivity": "warn",
  "svelte/prefer-writable-derived": "warn",
  "svelte/no-useless-mustaches": "warn",
  "svelte/no-unused-svelte-ignore": "warn",
  "svelte/no-dom-manipulating": "warn"
};

// The same core-rule downgrades oxlint applies (.oxlintrc.json), for .svelte files.
const coreWarnings = {
  "no-case-declarations": "warn",
  "no-useless-assignment": "warn",
  "no-empty": "warn",
  "no-fallthrough": "warn",
  "getter-return": "warn",
  "no-control-regex": "warn",
  "no-cond-assign": "warn",
  "no-useless-escape": "warn",
  "no-unused-private-class-members": "warn",
  "no-redeclare": "warn",
  "prefer-const": "warn",
  "preserve-caught-error": "warn",
  "no-undef": "warn",
  "no-unassigned-vars": "warn",
  "no-unused-vars": "warn",
  "no-unused-expressions": "warn",
  // issue #211: console.* belongs to @tutors/logger
  "no-console": "error"
};

export default [
  ...svelte.configs.recommended,

  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node
      }
    }
  },

  // .svelte and .svelte.ts/.svelte.js: svelte-eslint-parser, with TypeScript
  // script blocks handed to the strip-types parser.
  {
    files: ["**/*.svelte", "**/*.svelte.ts", "**/*.svelte.js"],
    languageOptions: {
      parserOptions: {
        parser: { ts: stripTypesParser.typescript, typescript: stripTypesParser.typescript, js: stripTypesParser }
      }
    }
  },

  // Plain .ts/.js files only carry the Svelte rules (e.g. navigation without
  // resolve() in a load function); oxlint lints the rest of them.
  {
    files: ["**/*.ts", "**/*.mts", "**/*.cts", "**/*.js", "**/*.mjs", "**/*.cjs"],
    ignores: ["**/*.svelte.ts", "**/*.svelte.js"],
    languageOptions: {
      parser: stripTypesParser
    }
  },

  // Core JavaScript rules for .svelte files (oxlint only sees their scripts one
  // block at a time, without the template), plus the TypeScript rules oxlint
  // cannot apply to template expressions.
  {
    files: ["**/*.svelte"],
    plugins: { "tutors-ts": svelteTypescript },
    rules: {
      ...js.configs.recommended.rules,
      ...coreWarnings,
      "tutors-ts/type-usage": "error",
      "tutors-ts/no-non-null-asserted-optional-chain": "warn",
      "tutors-ts/no-explicit-any": "warn"
    }
  },

  { rules: svelteWarnings },

  {
    files: ["src/platform/logger/**"],
    rules: {
      "no-console": "off"
    }
  },

  {
    linterOptions: {
      // Directives for rules that moved to oxlint (typescript/*, core rules in
      // .ts files) are read by oxlint; ESLint must not call them unused.
      reportUnusedDisableDirectives: "off"
    }
  },

  // Ignored paths (mirrored in .oxlintrc.json ignorePatterns)
  {
    ignores: [
      "**/node_modules/**",
      "**/build/**",
      "**/dist/**",
      "**/.svelte-kit/**",
      "**/.netlify/**",
      "**/coverage/**",
      "**/static/**",
      "src/course/{types,model,rules,creation,generator}/**",
      "src/apps/cli/*.ts",
      "src/apps/cli/src/**",
      "src/services/time/**",
      "src/services/community/realtime/**",
      "src/platform/identity/**",
      "services/**",
      ".claude/**",
      ".generator-diff/**",
      ".validate-corpus/**"
    ]
  }
];
