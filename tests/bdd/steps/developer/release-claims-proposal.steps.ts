import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import yaml from "js-yaml";
import { expect } from "vitest";
import { REPO_ROOT } from "../../../../tools/scripts/checks/lib/repo.ts";
import { COMMENT_MARKER, planProposal, sha256, type ClaimsProposal, type ForecastEntry, type ProposalPlan } from "../../../../tools/scripts/release-claims-proposal.ts";

type Step = { name?: string; id?: string; uses?: string; run?: string; if?: string; with?: Record<string, unknown>; env?: Record<string, string> };
type Job = { if?: string; needs?: string | string[]; steps?: Step[]; permissions?: Record<string, string> };
type Workflow = { on: Record<string, { cron: string }[] | null | object>; jobs: Record<string, Job> };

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
  const comment = () => (plan?.kind === "apply" ? plan.comment : (plan?.comment ?? ""));

  Rule(
    "When the newest Main to RC forecast proposes a change to release/claims.yaml, tutors shall write the proposed file to release/claims.yaml on the release pull request's branch and keep one comment on the release pull request that names each added claim's PR, each claim taken out and each cause no PR explains.",
    ({ RuleScenario }) => {
      RuleScenario("A forecast's traced claims are applied to the release pull request", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml is the file the forecast judged", judged);
        And("the newest forecast {string} adds a claim traced to {string} and leaves {int} cause no PR explains", tracedClaim);
        When("the proposal is planned", planned);
        Then("the proposed file shall be applied with the message {string}", (_ctx: unknown, message: string) => {
          expect(plan).toMatchObject({ kind: "apply", message, claims: proposed });
        });
        And("the comment shall name {string}, the cause no PR explains and the forecast", (_ctx: unknown, pr: string) => {
          const body = comment();
          expect(body.startsWith(`${COMMENT_MARKER}\n`)).toBe(true);
          expect(body).toContain("Applied to `release/claims.yaml` on this pull request");
          expect(body).toContain(`traced to the code of ${pr} (3 differences)`);
          expect(body).toContain("### Still needs a person: 1 cause no PR explains");
          expect(body).toContain("`sbom: version 0` (2 differences, scope `*/node`)");
          expect(body).toContain("https://github.com/tutors-sdk/tutors-release-harness/tree/main-preview/reports/2026-12-15T03-40-00Z-release");
        });
      });

      RuleScenario("The release-please workflow applies the claims after each rewrite, on its schedule and by hand", ({ Given, Then, And }) => {
        let workflow: Workflow = { on: {}, jobs: {} };
        let claims: Job = {};
        const step = (name: string) => claims.steps!.find((s) => s.name === name)!;
        Given("the release-please workflow", () => {
          workflow = yaml.load(readFileSync(resolve(REPO_ROOT, ".github/workflows/release-please.yml"), "utf8")) as Workflow;
          claims = workflow.jobs.claims!;
        });
        Then("it runs at {string} and {string} and by hand, where only its claims job runs", (_ctx: unknown, a: string, b: string) => {
          expect(workflow.on.schedule).toEqual([{ cron: a }, { cron: b }]);
          expect(Object.keys(workflow.on)).toContain("workflow_dispatch");
          // The release job, and every job that needs it, runs on a push to main only.
          expect(workflow.jobs.release!.if).toContain("github.event_name == 'push'");
          expect(claims.if).toContain("always()");
          expect(claims.if).toContain("vars.RELEASE_PLEASE == 'true'");
          expect(claims.if).toContain("(github.event_name != 'push' || needs.pull-request.result == 'success')");
        });
        And("its claims job runs after the pull request job and before the stamp job", () => {
          expect(claims.needs).toEqual(["release", "pull-request"]);
          expect(workflow.jobs.stamp!.needs).toEqual(["pull-request", "claims"]);
          expect(workflow.jobs.stamp!.if).toBe("always() && needs.pull-request.result == 'success'");
          expect(claims.permissions).toEqual({ contents: "write", "pull-requests": "write" });
        });
        And("it plans against main's release/claims.yaml and writes the branch's file through the contents API only when it differs", () => {
          const checkout = step("Checkout main");
          expect(checkout.with).toMatchObject({ ref: "${{ github.event.repository.default_branch }}", "persist-credentials": false });
          expect(step("Plan from the newest forecast").run).toContain("pnpm --silent release:claims:proposal --out .proposal");
          const write = step("Write the claims to the release pull request").run!;
          expect(write).toContain("contents/release/claims.yaml?ref=$RELEASE_BRANCH");
          expect(write).toMatch(/if cmp -s claims\.branch\.yaml \.proposal\/claims\.yaml; then[\s\S]*?exit 0/);
          expect(write.indexOf("cmp -s")).toBeLessThan(write.indexOf("gh api -X PUT"));
          expect(write).not.toMatch(/git push/);
          for (const s of claims.steps!) if (s.run) expect(s.run, s.name).not.toContain("${{");
        });
        And("it finds its one comment by the marker the script writes", () => {
          const post = step("Post or update the claims comment");
          expect(post.env?.MARKER).toBe(COMMENT_MARKER);
          expect(post.run).toContain('select(.user.type == "Bot")');
          expect(post.run).toContain("--method PATCH");
          expect(post.run).toContain("--method POST");
        });
      });
    }
  );

  Rule(
    "If release/claims.yaml on main is not the file the newest forecast judged, then tutors shall apply no claims to the release pull request and say that it waits for the next forecast.",
    ({ RuleScenario }) => {
      RuleScenario("Main's claims moved after the forecast", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml has changed since the forecast judged it", moved);
        And("the newest forecast {string} adds a claim traced to {string} and leaves {int} causes no PR explains", tracedClaim);
        When("the proposal is planned", planned);
        Then("no claims shall be applied, because {string}", notOpened);
        And("the comment shall say {string}", (_ctx: unknown, words: string) => {
          expect(plan).toMatchObject({ kind: "skip", cause: "stale" });
          expect(comment()).toContain(words);
        });
      });
    }
  );

  Rule(
    "If the newest Main to RC forecast proposes no change to release/claims.yaml, or proposes nothing, then tutors shall apply no claims to the release pull request and say why.",
    ({ RuleScenario }) => {
      RuleScenario("Nothing to add or take out", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml is the file the forecast judged", judged);
        And("the newest forecast {string} proposes no change and leaves {int} causes no PR explains", (_ctx: unknown, candidate: string, needsPerson: number) =>
          propose(candidate, { changed: false, needsPerson })
        );
        When("the proposal is planned", planned);
        Then("no claims shall be applied, because {string}", notOpened);
      });

      RuleScenario("A forecast kept before the harness proposed claims", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml is the file the forecast judged", judged);
        And("the newest forecast carries no proposal", () => {
          forecast = { id: "2026-12-14T03-40-00Z-release", mode: "release", ranAt: "2026-12-14T03:40:00.000Z" };
        });
        When("the proposal is planned", planned);
        Then("no claims shall be applied, because {string}", notOpened);
      });
    }
  );

  Rule(
    "If the proposed release/claims.yaml fails pnpm check:release-claims, then tutors shall apply no claims to the release pull request and name what the check refuses.",
    ({ RuleScenario }) => {
      RuleScenario("A proposed claim the check refuses", ({ Given, And, When, Then }) => {
        Given("main's release/claims.yaml is the file the forecast judged", judged);
        And("the newest forecast {string} proposes a claim whose reason is {string}", (_ctx: unknown, candidate: string, reason: string) => propose(candidate, { reason }));
        When("the proposal is planned", planned);
        Then("no claims shall be applied, because {string}", (_ctx: unknown, because: string) => {
          notOpened(_ctx, because);
          expect(plan?.kind === "skip" ? plan.reason : "").toContain("rubber stamp");
        });
      });
    }
  );
});
