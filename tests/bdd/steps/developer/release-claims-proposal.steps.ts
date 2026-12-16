import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect } from "vitest";
import { planProposal, sha256, type ClaimsProposal, type ForecastEntry, type ProposalPlan } from "../../../../tools/scripts/release-claims-proposal.ts";

const feature = await loadFeature("tests/bdd/features/developer/release-claims-proposal.feature");

const MAIN = "# What this release meant to change.\nclaims: []\n";
const claimFor = (reason: string) =>
  `# What this release meant to change.\nclaims:\n  # Proposed by the release harness from Main to RC sha-378ff0d (2026-12-15): traced to #654, 3 differences.\n  - artefact: "dom"\n    scope: "reader:lab"\n    reason: ${JSON.stringify(reason)}\n`;

describeFeature(feature, ({ Rule }) => {
  let main = MAIN;
  let forecast: ForecastEntry | undefined;
  let proposal: ClaimsProposal | undefined;
  let proposed: string | undefined;
  let plan: ProposalPlan | undefined;

  const judged = () => {
    main = MAIN;
    forecast = undefined;
    proposal = undefined;
    proposed = undefined;
    plan = undefined;
  };
  const moved = () => {
    judged();
    main = '# What this release meant to change.\nclaims:\n  - artefact: dom\n    scope: reader:home\n    reason: "CHANGELOG: home page heading"\n';
  };
  const propose = (candidate: string, o: { reason?: string; changed?: boolean; needsPerson?: number }) => {
    const changed = o.changed ?? true;
    forecast = {
      id: "2026-12-15T03-40-00Z-release",
      mode: "release",
      ranAt: "2026-12-15T03:40:00.000Z",
      proposal: { added: changed ? 1 : 0, removed: 0, needsPerson: o.needsPerson ?? 0, changed }
    };
    proposal = {
      schemaVersion: 1,
      ranAt: forecast.ranAt,
      production: "18.0.0",
      candidate,
      claimsSha256: sha256(MAIN),
      added: changed
        ? [
            {
              artefact: "dom",
              scope: "reader:lab",
              reason: o.reason ?? "PR #654 (feat(reader): richer code blocks) made it, traced by the code: dom: text",
              prs: ["#654"],
              how: "pinned",
              covers: 3
            }
          ]
        : [],
      removed: [],
      needsPerson: Array.from({ length: o.needsPerson ?? 0 }, (_, i) => ({
        key: `sbom: version ${i}`,
        covers: 2,
        why: "appeared between two forecasts with no PR merged between them",
        scope: "*/node"
      })),
      changed
    };
    proposed = changed ? claimFor(o.reason ?? proposal.added[0]!.reason) : MAIN;
  };
  const tracedClaim = (_ctx: unknown, candidate: string, _pr: string, needsPerson: number) => propose(candidate, { needsPerson });
  const planned = () => {
    plan = planProposal({ ...(forecast ? { forecast } : {}), ...(proposal ? { proposal } : {}), ...(proposed !== undefined ? { proposed } : {}), main });
  };
  const notOpened = (_ctx: unknown, because: string) => {
    expect(plan?.kind).toBe("skip");
    expect(plan?.kind === "skip" ? plan.reason : "").toContain(because);
  };

  Rule(
    "When the newest Main to RC forecast proposes a change to release/claims.yaml, tutors shall write the proposed file to release/claims.yaml on the claims/next branch and open or update one pull request that names each added claim's PR, each claim taken out and each cause no PR explains.",
    ({ RuleScenario }) => {
      RuleScenario("A forecast's traced claims become one pull request", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml is the file the forecast judged", judged);
        And("the newest forecast {string} adds a claim traced to {string} and leaves {int} cause no PR explains", tracedClaim);
        When("the proposal is planned", planned);
        Then("a pull request titled {string} shall be opened with the proposed file", (_ctx: unknown, title: string) => {
          expect(plan).toMatchObject({ kind: "open", title, claims: proposed });
        });
        And("its body shall name {string} and the cause no PR explains", (_ctx: unknown, pr: string) => {
          const body = plan?.kind === "open" ? plan.body : "";
          expect(body).toContain(`traced to the code of ${pr} (3 differences)`);
          expect(body).toContain("### Not claimed: 1 cause no PR explains");
          expect(body).toContain("`sbom: version 0` (2 differences, scope `*/node`)");
        });
      });
    }
  );

  Rule(
    "If release/claims.yaml on main is not the file the newest forecast judged, then tutors shall open no claims pull request and say that main's claims changed since the forecast.",
    ({ RuleScenario }) => {
      RuleScenario("Main's claims moved after the forecast", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml has changed since the forecast judged it", moved);
        And("the newest forecast {string} adds a claim traced to {string} and leaves {int} causes no PR explains", tracedClaim);
        When("the proposal is planned", planned);
        Then("no pull request shall be opened, because {string}", notOpened);
      });
    }
  );

  Rule(
    "If the newest Main to RC forecast proposes no change to release/claims.yaml, or proposes nothing, then tutors shall open no claims pull request and say why.",
    ({ RuleScenario }) => {
      RuleScenario("Nothing to add or take out", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml is the file the forecast judged", judged);
        And("the newest forecast {string} proposes no change and leaves {int} causes no PR explains", (_ctx: unknown, candidate: string, needsPerson: number) =>
          propose(candidate, { changed: false, needsPerson })
        );
        When("the proposal is planned", planned);
        Then("no pull request shall be opened, because {string}", notOpened);
      });

      RuleScenario("A forecast kept before the harness proposed claims", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml is the file the forecast judged", judged);
        And("the newest forecast carries no proposal", () => {
          forecast = { id: "2026-12-14T03-40-00Z-release", mode: "release", ranAt: "2026-12-14T03:40:00.000Z" };
        });
        When("the proposal is planned", planned);
        Then("no pull request shall be opened, because {string}", notOpened);
      });
    }
  );

  Rule(
    "If the proposed release/claims.yaml fails pnpm check:release-claims, then tutors shall open no claims pull request and name what the check refuses.",
    ({ RuleScenario }) => {
      RuleScenario("A proposed claim the check refuses", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml is the file the forecast judged", judged);
        And("the newest forecast {string} proposes a claim whose reason is {string}", (_ctx: unknown, candidate: string, reason: string) => propose(candidate, { reason }));
        When("the proposal is planned", planned);
        Then("no pull request shall be opened, because {string}", (_ctx: unknown, because: string) => {
          notOpened(_ctx, because);
          expect(plan?.kind === "skip" ? plan.reason : "").toContain("rubber stamp");
        });
      });
    }
  );
});
