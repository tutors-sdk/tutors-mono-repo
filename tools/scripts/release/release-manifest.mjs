// Rules 0790-0792 (issue #621): tutors-release.json, the one file that says what a Tutors release carries, so an
// installer such as Tutors Studio can take a release as a dependency: it reads this file, downloads each part from
// its url and checks its SHA-256, and pins the tutors npm package (the generator, tutors-lite and every other command)
// and the Node the release was made with. Schema 2 (issue #640): schema 1 named JSR packages and Deno.
//
//   node tools/scripts/release/release-manifest.mjs write <sums folder> <assets file> <out file> <tag> <commit> <repository>
//       reads every *.SHA256SUMS in <sums folder> and the release's asset names (one per line) from <assets file>,
//       and writes the manifest to <out file>; exit 1, naming each part, when a sum and the release disagree
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { byCodeUnit } from "../lib/order.mjs";

export const SUMS_SUFFIX = ".SHA256SUMS";

/** Rule 0792: a part's checksum file is named for the part and the version, so two workflows never share one. */
export const sumsName = (part, version) => `${part}-${version}${SUMS_SUFFIX}`;

/** The lines of a sha256sum file, as { sha256, asset }. A `*` before the name (binary mode) is dropped. */
export function parseSums(text) {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const match = /^([0-9a-f]{64})\s+(\S.*|[^\S\n\r\u2028\u2029])$/.exec(line.trim());
      if (!match) throw new Error(`not a sha256sum line: ${line}`);
      // sha256sum marks a binary-mode file with a `*` before its name; a lone `*` is the name.
      const asset = match[2].length > 1 && match[2].startsWith("*") ? match[2].slice(1) : match[2];
      return { sha256: match[1], asset };
    });
}

/**
 * The manifest of one release (Rule 0790), from its checksum files and the names of the assets it carries.
 * Throws, naming each part, when a sum lists an asset the release does not carry or two sums list one asset (Rule 0791).
 *
 * @param {{ tag: string, commit: string, repository: string, program: string, node: string,
 *   sums: Record<string, string>, assets: string[], targets: Record<string, string> }} release
 */
export function releaseManifest({ tag, commit, repository, program, node, sums, assets, targets }) {
  const version = tag.replace(/^v/, "");
  const targetOf = Object.fromEntries(Object.entries(targets).map(([target, file]) => [file, target]));
  const problems = [];
  const seen = new Map();
  const parts = [];
  for (const sumsFile of Object.keys(sums).sort(byCodeUnit)) {
    if (!assets.includes(sumsFile)) problems.push(`${sumsFile}: not attached to ${tag}`);
    for (const { sha256, asset } of parseSums(sums[sumsFile])) {
      if (seen.has(asset)) {
        problems.push(`${asset}: listed by both ${seen.get(asset)} and ${sumsFile}`);
        continue;
      }
      seen.set(asset, sumsFile);
      if (!assets.includes(asset)) problems.push(`${asset}: listed by ${sumsFile} but not attached to ${tag}`);
      const target = targetOf[asset];
      parts.push({
        name: target ? `tutors-${target}` : asset.startsWith("tutors-reader-static-") ? "reader" : asset,
        asset,
        ...(target ? { target } : {}),
        url: `https://github.com/${repository}/releases/download/${tag}/${asset}`,
        sha256
      });
    }
  }
  if (parts.length === 0) problems.push(`no checksum file lists a part of ${tag}`);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  parts.sort((a, b) => a.name.localeCompare(b.name));
  return {
    schema: 2,
    tutors: version,
    tag,
    commit,
    repository,
    prerelease: version.includes("-"),
    program: `tutors@${program}`,
    node,
    parts
  };
}

if (process.argv[1]?.endsWith("release-manifest.mjs")) {
  const [command, ...rest] = process.argv.slice(2);
  if (command !== "write" || rest.length !== 6) {
    process.stderr.write("usage: release-manifest.mjs write <sums folder> <assets file> <out file> <tag> <commit> <repository>\n");
    process.exit(2);
  }
  const [folder, assetsFile, out, tag, commit, repository] = rest;
  const versionOf = (file) => JSON.parse(readFileSync(file, "utf8")).version;
  const sums = Object.fromEntries(
    readdirSync(folder)
      .filter((file) => file.endsWith(SUMS_SUFFIX))
      .map((file) => [file, readFileSync(join(folder, file), "utf8")])
  );
  try {
    const manifest = releaseManifest({
      tag,
      commit,
      repository,
      program: versionOf("src/apps/cli/npm/tutors/package.json"),
      node: readFileSync(".nvmrc", "utf8").trim(),
      sums,
      assets: readFileSync(assetsFile, "utf8").split("\n").filter(Boolean),
      targets: JSON.parse(readFileSync("src/apps/cli/targets.json", "utf8"))
    });
    writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`);
    process.stdout.write(`${out}: ${manifest.parts.length} parts of ${tag}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}
