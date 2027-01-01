import { readFileSync } from "node:fs";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { load } from "js-yaml";
import { expect } from "vitest";

const feature = await loadFeature("tests/bdd/features/developer/observability-stack.feature");

type Compose = { services: Record<string, { ports?: string[] }> };

/** The ports as Compose publishes them: `${NAME:-default}` takes the environment's value, or the default when it is unset or empty. */
function publishedPorts(env: Record<string, string>): string[] {
  const text = readFileSync("operate/observability/compose.yaml", "utf8").replace(/\$\{(\w+):-([^}]*)\}/g, (_whole, name: string, fallback: string) => env[name] || fallback);
  return Object.values((load(text) as Compose).services).flatMap((service) => service.ports ?? []);
}

describeFeature(feature, ({ Rule }) => {
  Rule("While no bind address is set, Tutors shall publish the observability stack's ports on the loopback address only.", ({ RuleScenario }) => {
    let env: Record<string, string> = {};
    let ports: string[] = [];
    const start = () => {
      ports = publishedPorts(env);
    };
    const boundTo = (_ctx: unknown, address: string) => {
      expect(ports).toHaveLength(2);
      for (const port of ports) expect(port).toMatch(new RegExp(`^${address.replaceAll(".", "\\.")}:\\d+:\\d+$`));
    };

    RuleScenario("The stack is started without settings", ({ Given, When, Then }) => {
      Given("no bind address is set for the observability stack", () => {
        env = {};
      });
      When("the operator starts the observability stack", start);
      Then("every published port is bound to {string}", boundTo);
    });

    RuleScenario("The operator opens the stack to other machines", ({ Given, When, Then }) => {
      Given("the bind address of the observability stack is {string}", (_ctx, address: string) => {
        env = { OBSERVABILITY_BIND: address };
      });
      When("the operator starts the observability stack", start);
      Then("every published port is bound to {string}", boundTo);
    });
  });
});
