#!/usr/bin/env node
// Rule 0778: the one `tutors` program (src/apps/cli) as a single executable, made with Node's
// single executable applications (`node --build-sea`) rather than `deno compile`.
//
//   node tools/scripts/release/tutors-program.mjs <out-dir> [--target <target>] [--node <node binary> | --official-node]
//
// <target> is a key of src/apps/cli/targets.json and names the file; it defaults to the platform this
// runs on. The program is built into <node binary>, by default the Node running this script. --official-node
// downloads the target's Node from nodejs.org at the version in .nvmrc and checks it against SHASUMS256.txt first:
// that is how one runner builds for another platform (the release builds every target that way).
// The program is bundled whole first (src/apps/cli/npm/tutors/build.mjs --standalone), because a single executable's
// main script can import only Node's built-in modules. A macOS executable must be signed after (codesign --sign -).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { confinedPath } from "../lib/confine.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const TARGETS = JSON.parse(readFileSync(join(ROOT, "src/apps/cli/targets.json"), "utf8"));

/** The targets.json key for a platform and architecture, as Node names them. */
export function hostTarget(platform = process.platform, arch = process.arch) {
  const key = {
    "win32-x64": "x86_64-pc-windows-msvc",
    "darwin-arm64": "aarch64-apple-darwin",
    "darwin-x64": "x86_64-apple-darwin",
    "linux-x64": "x86_64-unknown-linux-gnu"
  }[`${platform}-${arch}`];
  if (!key) throw new Error(`no tutors program target for ${platform}-${arch}`);
  return key;
}

/** The official Node for a target, at the repository's Node version, checked against the release's SHASUMS256.txt. */
export async function officialNode(target, version = readFileSync(join(ROOT, ".nvmrc"), "utf8").trim()) {
  const platform = { "x86_64-pc-windows-msvc": "win-x64", "aarch64-apple-darwin": "darwin-arm64", "x86_64-apple-darwin": "darwin-x64", "x86_64-unknown-linux-gnu": "linux-x64" }[
    target
  ];
  if (!platform) throw new Error(`no official Node for ${target}`);
  const base = `https://nodejs.org/dist/v${version.replace(/^v/, "")}`;
  const file = platform === "win-x64" ? "win-x64/node.exe" : `node-v${version.replace(/^v/, "")}-${platform}.tar.gz`;
  const get = async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };
  const sums = (await get(`${base}/SHASUMS256.txt`)).toString("utf8");
  const expected = sums
    .split("\n")
    .find((line) => line.trim().endsWith(`  ${file}`))
    ?.split(/\s+/)[0];
  if (!expected) throw new Error(`${file} is not in ${base}/SHASUMS256.txt`);
  const bytes = await get(`${base}/${file}`);
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expected) throw new Error(`${file}: sha256 ${actual}, SHASUMS256.txt says ${expected}`);
  const dir = mkdtempSync(join(tmpdir(), `node-${platform}-`));
  const node = join(dir, platform === "win-x64" ? "node.exe" : "node");
  if (platform === "win-x64") writeFileSync(node, bytes);
  else {
    writeFileSync(join(dir, "node.tar.gz"), bytes);
    const member = `${file.replace(/\.tar\.gz$/, "")}/bin/node`;
    writeFileSync(node, execFileSync("tar", ["-xzOf", join(dir, "node.tar.gz"), member], { maxBuffer: 512 * 1024 * 1024 })); // NOSONAR javascript:S4036 repo tooling runs the developer's or CI runner's own tar
  }
  chmodSync(node, 0o755);
  return node;
}

/** Builds the program for one target into outDir and returns the file it wrote. */
export async function buildProgram(outDir, { target = hostTarget(), node = process.execPath } = {}) {
  const name = TARGETS[target];
  if (!name) throw new Error(`unknown target ${target}: expected one of ${Object.keys(TARGETS).join(", ")}`);
  const work = mkdtempSync(join(tmpdir(), "tutors-program-"));
  const { standalone } = await import(pathToFileURL(join(ROOT, "src/apps/cli/npm/tutors/build.mjs")).href);
  await standalone(join(work, "tutors.mjs"));
  mkdirSync(outDir, { recursive: true });
  const output = resolve(outDir, name);
  const config = {
    main: join(work, "tutors.mjs"),
    mainFormat: "module",
    executable: resolve(node),
    output,
    disableExperimentalSEAWarning: true,
    // A code cache is made by the Node running the build and only fits that platform; the program starts in well
    // under a second without one.
    useCodeCache: false,
    useSnapshot: false
  };
  writeFileSync(join(work, "sea.json"), JSON.stringify(config, null, 2));
  execFileSync(process.execPath, ["--build-sea", join(work, "sea.json")], { stdio: "inherit" });
  return output;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { target: { type: "string" }, node: { type: "string" }, "official-node": { type: "boolean" } } });
  if (positionals.length !== 1) {
    process.stderr.write("usage: node tools/scripts/release/tutors-program.mjs <out-dir> [--target <target>] [--node <node binary> | --official-node]\n");
    process.exit(2);
  }
  const target = values.target ?? hostTarget();
  const node = values["official-node"] ? await officialNode(target) : values.node;
  process.stdout.write(`${await buildProgram(confinedPath(positionals[0], [ROOT, tmpdir()]), { target, node })}\n`);
}
