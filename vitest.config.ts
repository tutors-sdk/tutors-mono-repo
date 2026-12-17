import { defineConfig } from "vitest/config";
import { workspaceAliases } from "./tools/config/vitest.aliases";
import coverageFloors from "./tests/suite-health/coverage-floors.json" with { type: "json" };

export default defineConfig({
  test: {
    // Vitest 5 clears every mock before each test by default. A vitest-cucumber step is its own
    // test, so a When step's calls must survive into its Then step: keep Vitest 4's behaviour.
    clearMocks: false,
    include: ["tests/**/*.test.ts", "tests/**/*.steps.ts"],
    // Fuzz suites use tools/config/vitest.config.fuzz.ts (threads pool) — see issue #8.
    // Replaces Vitest's default exclude, so node_modules must be listed again (the isolated
    // Lighthouse runner under tests/performance/lighthouse has its own).
    // Tests that mount a Svelte component run under tools/config/vitest.components.config.ts (Rules 0680, 0681).
    exclude: ["**/node_modules/**", "tests/e2e/**", "tests/release/**", "tests/fuzz/**", "tests/**/*.component.steps.ts", "tests/**/*.component.test.ts"],
    // Unit and property tiers never reach the network (runway tier B).
    setupFiles: ["tests/support/no-network.ts", "tests/support/keep-repository.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "html", "json-summary"],
      reportsDirectory: "./coverage",
      // Measure every source file, not only the ones a test happens to import, so an
      // untested module counts as 0% rather than being invisible (Rule 0110).
      include: ["src/*/*/src/**/*.ts", "src/*/*/*/src/**/*.ts"],
      exclude: ["**/__tests__/**", "**/*.d.ts", "**/.svelte-kit/**", "**/node_modules/**"],
      // Floors live in tests/suite-health/coverage-floors.json and only go up (Rules 0111, 0112).
      thresholds: { ...coverageFloors.global, ...coverageFloors.packages }
    },
    projects: [{ extends: true, test: { name: "node" } }, "./tools/config/vitest.components.config.ts"]
  },
  resolve: {
    alias: workspaceAliases
  }
});
