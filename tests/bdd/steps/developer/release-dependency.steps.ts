import { readdirSync, readFileSync } from "node:fs";
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { load } from "js-yaml";
import { expect } from "vitest";
import { releaseManifest, sumsName } from "../../../../tools/scripts/release/release-manifest.mjs";
import { PART } from "../../../../tools/scripts/release/static-reader-asset.mjs";

const feature = await loadFeature("tests/bdd/features/developer/release-dependency.feature");

type Part = { name: string; asset: string; target?: string; url: string; sha256: string };
type Manifest = { tutors: string; prerelease: boolean; program: string; node: string; parts: Part[] };

const targets: Record<string, string> = JSON.parse(readFileSync("src/apps/cli/targets.json", "utf8"));
const hex = (n: number) => n.toString(16).padStart(64, "0");

describeFeature(feature, ({ Rule }) => {
  let release = { tag: "", commit: "", repository: "" };
  let sums: Record<string, string> = {};
  let assets: string[] = [];
  let manifest: Manifest | undefined;
  let failure = "";
  let workflow = "";

  const theRelease = (_ctx: unknown, tag: string, commit: string, repository: string) => {
    release = { tag, commit, repository };
  };
  const carriesEverything = () => {
    const version = release.tag.replace(/^v/, "");
    const reader = `${PART}-${version}.tar.gz`;
    const tools = Object.values(targets);
    sums = {
      [sumsName(PART, version)]: `${hex(1)}  ${reader}\n`,
      [sumsName("tutors", version)]: tools.map((file, i) => `${hex(i + 2)}  ${file}`).join("\n") + "\n"
    };
    assets = [reader, ...tools, ...Object.keys(sums)];
  };
  const written = () => {
    manifest = undefined;
    failure = "";
    try {
      manifest = releaseManifest({ ...release, program: "5.4.0", node: "26.13.0", sums, assets, targets }) as Manifest;
    } catch (error) {
      failure = (error as Error).message;
    }
  };
  const part = (name: string) => {
    const found = manifest?.parts.find((p) => p.name === name);
    expect(found, `part ${name}`).toBeDefined();
    return found as Part;
  };
  const theWorkflow = () => {
    workflow = readFileSync(".github/workflows/release-assets.yml", "utf8");
  };

  Rule(
    "When a Tutors release is published, tutors shall attach tutors-release.json naming the release's version, tag and commit, the tutors npm package and the Node it was made with, and every attached part with its download address and SHA-256.",
    ({ RuleScenario }) => {
      RuleScenario("The manifest names each part with its address and sum", ({ Given, And, When, Then }) => {
        Given("the release {string} at commit {string} of {string}", theRelease);
        And("it carries the static reader and the tutors program for every target, each with its sums file", carriesEverything);
        When("its manifest is written", written);
        Then("the manifest names Tutors {string}, the program {string} and Node {string}", (_ctx: unknown, tutors: string, program: string, node: string) => {
          expect(failure).toBe("");
          expect(manifest).toMatchObject({ tutors, program, node, prerelease: false, tag: release.tag, commit: release.commit });
        });
        And("it lists the parts {string}, {string}, {string}, {string} and {string}", (_ctx: unknown, ...names: string[]) =>
          expect(manifest?.parts.map((p) => p.name)).toEqual(names)
        );
        And("the part {string} is downloaded from {string} with the SHA-256 its sums file gives", (_ctx: unknown, name: string, url: string) => {
          expect(part(name)).toMatchObject({ url, sha256: hex(1) });
        });
        And("the part {string} names its target {string}", (_ctx: unknown, name: string, target: string) => {
          expect(part(name)).toMatchObject({ target, asset: targets[target] });
        });
      });

      RuleScenario("A candidate's manifest says it is a prerelease", ({ Given, And, When, Then }) => {
        Given("the release {string} at commit {string} of {string}", theRelease);
        And("it carries the static reader and the tutors program for every target, each with its sums file", carriesEverything);
        When("its manifest is written", written);
        Then("the manifest says it is a prerelease", () => {
          expect(manifest).toMatchObject({ tutors: "17.2.0-rc.1", prerelease: true });
        });
      });

      RuleScenario("The release workflow writes the manifest after both parts are attached", ({ Given, Then, And }) => {
        Given("the release assets workflow", theWorkflow);
        Then("it calls the static reader and tutors program workflows for the release's tag", () => {
          expect(workflow).toContain("uses: ./.github/workflows/static-reader-release.yml");
          expect(workflow).toContain("uses: ./.github/workflows/tutors-cli-release.yml");
          expect(workflow).toMatch(/on:\n {2}release:\n {4}types: \[published\]/);
        });
        And("it writes and attaches tutors-release.json only after both are attached", () => {
          expect(workflow).toContain("needs: [reader, tutors]");
          const write = workflow.indexOf("release-manifest.mjs write");
          expect(write).toBeGreaterThan(-1);
          expect(write).toBeLessThan(workflow.indexOf('gh release upload "$TAG" tutors-release.json'));
        });
        And("the release candidate dispatch calls it for the candidate's tag", () => {
          const dispatch = readFileSync(".github/workflows/release-dispatch.yml", "utf8");
          expect(dispatch).toContain("uses: ./.github/workflows/release-assets.yml");
        });
      });
    }
  );

  Rule(
    "If a sums file lists a part that the release does not carry, or two sums files list the same part, then tutors shall refuse to attach tutors-release.json, naming each such part.",
    ({ RuleScenario }) => {
      const fails = (_ctx: unknown, problem: string) => {
        expect(manifest).toBeUndefined();
        expect(failure.split("\n")).toContain(problem);
      };
      RuleScenario("A part that was not attached is named", ({ Given, And, But, When, Then }) => {
        Given("the release {string} at commit {string} of {string}", theRelease);
        And("it carries the static reader and the tutors program for every target, each with its sums file", carriesEverything);
        But("the asset {string} was not attached", (_ctx: unknown, asset: string) => {
          assets = assets.filter((a) => a !== asset);
        });
        When("its manifest is written", written);
        Then("writing fails, naming {string}", fails);
      });
      RuleScenario("A part two sums files list is named", ({ Given, And, But, When, Then }) => {
        Given("the release {string} at commit {string} of {string}", theRelease);
        And("it carries the static reader and the tutors program for every target, each with its sums file", carriesEverything);
        But("{string} also lists {string}", (_ctx: unknown, file: string, asset: string) => {
          sums[file] = `${hex(99)}  ${asset}\n`;
          assets.push(file);
        });
        When("its manifest is written", written);
        Then("writing fails, naming {string}", fails);
      });
    }
  );

  Rule(
    "Tutors shall name each release part's sums file after the part and the release version, so that no two release workflows attach a file of the same name.",
    ({ RuleScenario }) => {
      RuleScenario("The reader and the tutors program have their own sums files", ({ Given, Then, And }) => {
        Given("the release assets workflow", theWorkflow);
        Then("the static reader's sums file is {string} for version {string}", (_ctx: unknown, name: string, version: string) => {
          expect(sumsName(PART, version)).toBe(name);
        });
        And("the tutors program's sums file is {string} for version {string}", (_ctx: unknown, name: string, version: string) => {
          expect(sumsName("tutors", version)).toBe(name);
          const cli = readFileSync(".github/workflows/tutors-cli-release.yml", "utf8");
          expect(cli).toContain('sums="tutors-${TAG#v}.SHA256SUMS"');
        });
        And("no release workflow attaches a file named {string}", (_ctx: unknown, name: string) => {
          for (const file of readdirSync(".github/workflows")) {
            const text = readFileSync(`.github/workflows/${file}`, "utf8");
            expect(text, file).not.toMatch(new RegExp(`[\\s/>]${name}(\\s|$|")`, "m"));
          }
        });
      });
    }
  );

  Rule(
    "Where the STUDIO_DISPATCH_TOKEN secret is set, tutors shall send Tutors Studio a tutors-release repository dispatch naming the tag and the address of tutors-release.json once a final release carries it.",
    ({ RuleScenario }) => {
      const studioJob = () => workflow.slice(workflow.indexOf("\n  studio:\n"));
      RuleScenario("With the secret, Studio is told about a final release, never a candidate", ({ Given, Then, And }) => {
        Given("the release assets workflow", theWorkflow);
        Then("its Studio job waits for the manifest and skips a tag with a hyphen", () => {
          expect(studioJob()).toContain("needs: [manifest]");
          expect(studioJob()).toContain("if: ${{ !contains(inputs.tag || github.event.release.tag_name, '-') }}");
        });
        And("it sends the {string} event to {string} with the tag and the manifest's address", (_ctx: unknown, event: string, repo: string) => {
          expect(studioJob()).toContain(`event_type: "${event}"`);
          expect(studioJob()).toContain(`gh api repos/${repo}/dispatches`);
          expect(studioJob()).toContain("client_payload: {tag: $tag, manifest: $manifest}");
          expect(studioJob()).toContain("MANIFEST_URL: ${{ needs.manifest.outputs.url }}");
        });
      });
      RuleScenario("Without the secret, the run says Studio was not told and succeeds", ({ Given, Then, And }) => {
        Given("the release assets workflow", theWorkflow);
        Then("its Studio job reads the token from the STUDIO_DISPATCH_TOKEN secret", () => {
          expect(studioJob()).toContain("GH_TOKEN: ${{ secrets.STUDIO_DISPATCH_TOKEN }}");
        });
        And("with no token it gives a notice and sends nothing", () => {
          const job = studioJob();
          expect(job).toMatch(/if \[ -z "\$GH_TOKEN" \]; then\n\s+echo "::notice::STUDIO_DISPATCH_TOKEN is not set[^\n]*\n\s+exit 0/);
          expect(job.indexOf("exit 0")).toBeLessThan(job.indexOf("/dispatches"));
        });
      });
    }
  );

  Rule(
    "When a Tutors release's parts and tutors-release.json are attached, tutors shall attach tutors-X.Y.Z.sigstore.json, a Sigstore-signed build provenance attestation for every part, every sums file and tutors-release.json, and record it for gh attestation verify.",
    ({ RuleScenario }) => {
      type Step = { id?: string; uses?: string; with?: Record<string, string>; run?: string };
      type Job = { needs?: string[]; permissions?: Record<string, string>; steps?: Step[]; uses?: string };
      const jobs = (file: string) => (load(readFileSync(`.github/workflows/${file}`, "utf8")) as { jobs: Record<string, Job> }).jobs;
      let job: Job = {};
      const run = () => (job.steps ?? []).map((step) => step.run ?? "").join("\n");
      RuleScenario("The release workflow attests every part once the manifest is attached", ({ Given, Then, And }) => {
        Given("the release assets workflow", () => {
          theWorkflow();
          job = jobs("release-assets.yml").provenance!;
        });
        Then("its provenance job waits for the manifest and attests the sums files, the parts they list and the manifest", () => {
          expect(job.needs).toEqual(["manifest"]);
          expect(run()).toContain("--pattern '*.SHA256SUMS' --pattern tutors-release.json");
          expect(run()).toContain("cat -- *.SHA256SUMS && sha256sum -- *.SHA256SUMS tutors-release.json");
          const attest = job.steps?.find((step) => step.uses?.startsWith("actions/attest@"));
          expect(attest?.uses).toMatch(/^actions\/attest@[0-9a-f]{40}$/);
          expect(attest?.with).toEqual({ "subject-checksums": "subjects.sha256" });
        });
        And("it may sign and record the attestation, and nothing else beyond writing to the release", () => {
          expect(job.permissions).toEqual({ contents: "write", "id-token": "write", attestations: "write" });
        });
        And("it verifies the attestation before attaching the bundle as {string}", (_ctx: unknown, name: string) => {
          expect(run()).toContain(`bundle="${name}"`);
          const verify = run().indexOf("gh attestation verify subjects/tutors-release.json");
          expect(verify).toBeGreaterThan(-1);
          expect(verify).toBeLessThan(run().indexOf('gh release upload "$TAG" "$bundle"'));
        });
        And("the release candidate dispatch lets it sign and record the attestation", () => {
          const assets = jobs("release-dispatch.yml").assets!;
          expect(assets.uses).toBe("./.github/workflows/release-assets.yml");
          expect(assets.permissions).toMatchObject({ "id-token": "write", attestations: "write" });
        });
      });
    }
  );
});
