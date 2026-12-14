// Rule 0775 (issues #602, #640): on a Tutors release, after the tutors npm package is published, publish to JSR
// each forwarding package (packages/jsr-forward, Rule 0807) whose version JSR does not have yet. Plain Node, no
// install. The libraries Tutors once published to JSR get no new versions: npm and Node replaced JSR and Deno.
//
//   node scripts/release/jsr-publish.mjs plan       print the folders to publish, one per line, with name@version
//
// npm-publish.yml runs `deno publish` in each printed folder.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const FORWARD_ROOT = "packages/jsr-forward";

/** The forwarding packages, each as { path, name, version, forwardsTo } read from its deno.json and mod.ts. */
export function forwardersAt(root) {
  return readdirSync(join(root, FORWARD_ROOT), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const path = `${FORWARD_ROOT}/${entry.name}`;
      const config = JSON.parse(readFileSync(join(root, path, "deno.json"), "utf8"));
      const source = readFileSync(join(root, path, "mod.ts"), "utf8");
      const forwardsTo = [...source.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]);
      return { path, name: config.name, version: config.version, forwardsTo };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** The forwarders JSR does not serve yet. `has(name, version)` says whether it does. */
export async function publishPlan(forwarders, has) {
  const missing = [];
  for (const forwarder of forwarders) if (!(await has(forwarder.name, forwarder.version))) missing.push(forwarder);
  return missing;
}

/** Whether jsr.io serves `name@version`, from the package's meta.json. */
export async function jsrHas(name, version) {
  const response = await fetch(`https://jsr.io/${name}/meta.json`, { headers: { accept: "application/json" } });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`jsr.io answered ${response.status} for ${name}`);
  const meta = await response.json();
  return Boolean(meta.versions?.[version]);
}

if (process.argv[1]?.endsWith("jsr-publish.mjs")) {
  const [command] = process.argv.slice(2);
  if (command !== "plan") {
    process.stderr.write("usage: jsr-publish.mjs plan\n");
    process.exit(2);
  }
  const plan = await publishPlan(forwardersAt(process.cwd()), jsrHas);
  for (const forwarder of plan) process.stdout.write(`${forwarder.path}\t${forwarder.name}@${forwarder.version}\n`);
}
