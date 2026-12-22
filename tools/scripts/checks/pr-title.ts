/**
 * The pull request title check (Rule 0906; docs/RELEASES.md).
 *
 * Pull requests are squash-merged with their title as the commit subject, and release-please reads those
 * subjects to choose the next version and write the release notes: `feat` is a minor, `fix`, `perf`, `revert` and
 * `security` a patch, a `!` after the type or scope a major; the other types are left out of the notes. A title release-please cannot read is a change it leaves out
 * of the version and the notes, so this fails it before the merge, and says what a good one looks like.
 *
 *   type(scope)!: subject (artefact, hints)
 *
 * The scope and the `!` are optional; the type is one of TYPES, in lower case. The artefact hint is checked by
 * changelog-hint.yml, not here. GitHub's own titles for a revert (`Revert "..."`) pass.
 *
 *   PR_TITLE='feat(reader): quiz wall (dom)' node tools/scripts/checks/pr-title.ts
 */
import { pathToFileURL } from "node:url";

/** The types release-please is configured for (.github/release-please/config.json), in its order. */
export const TYPES = ["feat", "fix", "perf", "revert", "security", "refactor", "docs", "test", "build", "ci", "chore", "style", "deps", "release", "deploy"] as const;

export type Bump = "major" | "minor" | "patch" | "none";

export type TitleVerdict = { ok: true; type: string; scope?: string; breaking: boolean; bump: Bump } | { ok: false; reason: string };

const CONVENTIONAL = /^([a-z]+)(?:\(([^()\s][^()]*)\))?(!)?: (\S.*)$/;
const GITHUB_REVERT = /^Revert ".+"$/;

/** Whether release-please can read `title`, and what it would make of it. */
export function checkTitle(raw: string): TitleVerdict {
  const title = raw.trim();
  if (title === "") return { ok: false, reason: "the title is empty" };
  if (GITHUB_REVERT.test(title)) return { ok: true, type: "revert", breaking: false, bump: "patch" };
  const match = CONVENTIONAL.exec(title);
  if (!match) {
    const typeLike = /^(\w[\w-]*)(\([^)]*\))?!?:/.exec(title);
    if (typeLike && !(TYPES as readonly string[]).includes(typeLike[1]!)) {
      return { ok: false, reason: `"${typeLike[1]}" is not a type release-please knows; use one of ${TYPES.join(", ")}` };
    }
    return { ok: false, reason: "the title is not in Conventional Commits form, type(scope): subject" };
  }
  const [, type, scope, bang] = match;
  if (!(TYPES as readonly string[]).includes(type!)) {
    return { ok: false, reason: `"${type}" is not a type release-please knows; use one of ${TYPES.join(", ")}` };
  }
  const breaking = bang === "!";
  const bump: Bump = breaking ? "major" : type === "feat" ? "minor" : type === "fix" || type === "perf" || type === "revert" || type === "security" ? "patch" : "none";
  return { ok: true, type: type!, scope: scope?.trim(), breaking, bump };
}

const EXAMPLE = "fix(reader): keep notebook pictures when the code style changes (dom)";

/** One line of output; the scripts here write through process.stdout, not console. */
const say = (line: string) => process.stdout.write(`${line}\n`);

function main(): number {
  const title = process.env.PR_TITLE ?? "";
  const verdict = checkTitle(title);
  if (!verdict.ok) {
    say(
      `::error title=Pull request title::${verdict.reason}. Retitle the pull request, for example: ${EXAMPLE}. A breaking change adds ! after the type or scope (feat(reader)!: ...). See CONTRIBUTING.md#pull-request-titles.`
    );
    return 1;
  }
  const what = verdict.bump === "none" ? "no release on its own" : `a ${verdict.bump} release`;
  say(`"${title.trim()}" is a ${verdict.type}${verdict.breaking ? " with a breaking change" : ""}: release-please counts it as ${what}.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main();
