import yaml from "js-yaml";
import type { Finding } from "./finding.ts";
import { severityOf } from "./finding.ts";
import { messages } from "./messages.ts";
import type { CourseNode, CourseTree } from "./tree.ts";
import { descriptorOf } from "./warnings.ts";

/** The kinds the reader can put on a second screen by themselves; anything with a `videoid` file has its video. */
const SHOWN = new Set(["talk", "paneltalk", "note"]);
const isMap = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const stepName = (name: string) => name.replace(/^\d+\./, "").replace(/\.md$/, "");

function frontMatterOf(text: string): Record<string, unknown> {
  const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text);
  try {
    const value: unknown = yaml.load(match?.[1] ?? "");
    return isMap(value) ? value : {};
  } catch {
    // The generator stops on front matter it cannot read, and says so.
    return {};
  }
}

/** Everything below a topic, or a unit outside any topic, that can go on a second screen. */
function shownBelow(node: CourseNode): CourseNode[] {
  return node.children.flatMap((child) =>
    child.kind === null ? [] : [...(SHOWN.has(child.kind) || child.files.some((file) => file.name === "videoid") ? [child] : []), ...shownBelow(child)]
  );
}

/**
 * V024: what a lab's first step pairs with the lab, or with its steps, for a student's second screen is in the lab's
 * topic. It reads a pairing as the reader does (secondScreenForLab in @tutors/tutors-model-lib): the folder beside the
 * lab wins, and anywhere else in the topic it has to be the only one of that name.
 */
export async function checkSecondScreen(tree: CourseTree, read: (path: string) => Promise<string>): Promise<Finding[]> {
  const findings: Finding[] = [];

  const checkLab = async (lab: CourseNode, parent: CourseNode, neighbours: CourseNode[]) => {
    const page = descriptorOf(lab);
    if (page === undefined) return;
    const report = (message: string) => findings.push({ rule: "V024", severity: severityOf("V024"), path: page, message });

    const checkTarget = (written: unknown) => {
      if (typeof written !== "string") {
        report(messages.secondScreenShape());
        return;
      }
      const [name, slide] = written.trim().split("#");
      const wanted = name
        .split("/")
        .filter((part) => part !== "")
        .join("/");
      const matches = wanted === "" ? [] : neighbours.filter((node) => `/${node.path}`.endsWith(`/${wanted}`));
      if (matches.length === 0) report(messages.secondScreenMissing(written));
      else if (matches.length > 1 && !matches.some((node) => parent.children.includes(node))) report(messages.secondScreenTwice(written));
      if (slide !== undefined && !/^[1-9]\d*$/.test(slide)) report(messages.secondScreenSlide(written));
    };

    const written = frontMatterOf(await read(page)).secondScreen;
    if (written === undefined) return;
    if (!isMap(written)) {
      checkTarget(written);
      return;
    }
    if (written.show !== undefined) checkTarget(written.show);
    if (written.steps === undefined) return;
    if (!isMap(written.steps)) {
      report(messages.secondScreenShape());
      return;
    }
    const steps = new Set(lab.files.filter((file) => file.name.endsWith(".md")).map((file) => stepName(file.name)));
    for (const [step, target] of Object.entries(written.steps)) {
      if (!steps.has(stepName(step))) report(messages.secondScreenStep(step));
      checkTarget(target);
    }
  };

  const visit = async (node: CourseNode, neighbours: CourseNode[]) => {
    for (const child of node.children) {
      if (child.kind === "lab") await checkLab(child, node, neighbours);
      else if (child.kind !== null) await visit(child, child.kind === "topic" || node.kind === "course" ? shownBelow(child) : neighbours);
    }
  };
  await visit(tree, []);
  return findings;
}
