import { posix } from "node:path";
import { stepTitle, type Fault, type LabResult, type StepName, type Unclear } from "./check.ts";

export interface Report {
  course: string;
  /** When the check ran, as an ISO date and time. */
  checked: string;
  /** The Node version the labs ran on: "v22.11.0". */
  node: string;
  /** Where the notes are on the web, up to a file's path, so a problem can link to its line. */
  source: string | null;
  /** How many labs the course has, checked or not. */
  total: number;
  labs: LabResult[];
}

export interface Tidy {
  lab: string;
  text: string;
  file?: string;
  line?: number;
}

export const plural = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The step of a lab a problem names. */
export const stepOf = ({ steps }: LabResult, name: string): StepName => steps.find((step) => step.name === name) ?? { name, title: name };

export function counts({ labs }: Report) {
  const faults = labs.flatMap((lab) => lab.faults);
  const having = (verdict: LabResult["verdict"]) => labs.filter((lab) => lab.verdict === verdict).length;
  const fixed = faults.filter((fault) => fault.fix).length;
  return {
    labs: labs.length,
    downloads: labs.filter((lab) => lab.download).length,
    faults: faults.length,
    fixed,
    open: faults.length - fixed,
    stuck: having("stuck"),
    look: having("look"),
    partly: having("partly"),
    fine: having("fine")
  };
}

function ofLabs(n: number, all: number): string {
  if (n < all) return `${n} of ${all} labs`;
  if (all === 1) return "this lab";
  return all === 2 ? "both labs" : `all ${all} labs`;
}

export function headline(report: Report): string {
  const { labs, stuck, look, fine } = counts(report);
  if (stuck) return `Students will get stuck in ${ofLabs(stuck, labs)}.`;
  if (look) return `Something needs a look in ${ofLabs(look, labs)}.`;
  if (fine) return `A student can follow ${ofLabs(fine, labs)} from start to finish.`;
  return labs === 1 ? "This lab couldn't be checked all the way through." : "None of these labs could be checked all the way through.";
}

/** What was found, and how sure it is. */
export function detail(report: Report): string {
  const { labs, fixed, open, partly, downloads } = counts(report);
  const out: string[] = [];
  if (fixed) out.push(`${plural(fixed, "problem has", "problems have")} a fix that was tried in a clean copy of the project.`);
  if (open) out.push(`${plural(open, fixed ? "more needs" : "problem needs", fixed ? "more need" : "problems need")} checking by hand, because no fix was found.`);
  if (downloads) out.push(`The finished project students can download doesn't run in ${plural(downloads, "lab")}.`);
  if (partly) out.push(`${capital(ofLabs(partly, labs))} could only be checked in part.`);
  if (report.total > labs) out.push(`${labs === 1 ? "This is" : "These are"} ${labs} of the ${report.total} labs in this course.`);
  return out.join(" ") || "Every step was carried out in a clean project.";
}

/** A fix in the words of someone about to make it, with what to change and what to change it to. */
export function instruction({ kind, text, before, after, file }: NonNullable<Fault["fix"]>[number]): { say: string; from?: string; to?: string } {
  if (kind === "command") return { say: "Add this command to the notes:", to: text };
  if (kind === "version") return { say: "In the notes, change the command to:", to: text };
  if (!file || (!before && !after)) return { say: text };
  const name = posix.basename(file);
  if (before && after) return { say: `In ${name}, change this line:`, from: before, to: after };
  return after ? { say: `In ${name}, add:`, to: after } : { say: `In ${name}, take out:`, from: before };
}

export const howSure = (fault: Fault) => (fault.solved ? "Tried, and it works" : "Tried, and it gets past this");

const SAYS: Record<Exclude<Unclear["kind"], "folder">, (unclear: Unclear) => string> = {
  name: ({ name, instead }) => `The notes call a file ${name}, but the project has it as ${instead}.`,
  loose: ({ name }) => `A line of code for ${posix.basename(name)} is outside the code block, so it shows as ordinary text.`,
  missing: ({ name }) => `The page points to ${name}, which isn't in the course folder.`,
  setting: ({ name, instead, file }) => `.env sets ${name} but ${file} reads ${instead}.`
};

/** What costs students time without stopping them. */
export function worthTidying({ labs }: Report): Tidy[] {
  return labs.flatMap(({ title: lab, unclear }) => {
    const out: Tidy[] = [];
    const folders = unclear.filter((one) => one.kind === "folder");
    const names = [...new Set(folders.map((one) => one.name))];
    if (names.length) {
      const rest = names.length > 4 ? ` and ${names.length - 4} more` : "";
      const which = names.length === 1 ? "it goes" : "they go";
      out.push({
        lab,
        file: folders[0].file,
        line: folders[0].line,
        text: `${plural(names.length, "new file is", "new files are")} named without saying which folder ${which} in: ${names.slice(0, 4).join(", ")}${rest}.`
      });
    }
    const said = new Set<string>();
    for (const one of unclear) {
      if (one.kind === "folder") continue;
      const text = SAYS[one.kind](one);
      if (one.kind === "name" && said.has(text)) continue;
      said.add(text);
      out.push({ lab, text, ...(one.kind === "setting" ? {} : { file: one.file, line: one.line }) });
    }
    return out;
  });
}

export const addressOf = (source: string, file: string, line: number) => `${source}${encodeURI(file)}?plain=1#L${line}`;

export function toMarkdown(report: Report): string {
  const where = (file: string, line: number) => (report.source ? `[${file}, line ${line}](${addressOf(report.source, file, line)})` : `${file}, line ${line}`);
  const out = [`# Lab check: ${report.course}`, `**${headline(report)}**`, detail(report)];
  for (const lab of report.labs) {
    const { title, faults, download } = lab;
    if (faults.length || download) out.push(`## ${title}`);
    for (const fault of faults) {
      out.push(`### ${fault.title}`, `**${stepTitle(stepOf(lab, fault.step))}**, ${where(fault.file, fault.line)}`);
      if (fault.why) out.push(fault.why);
      out.push("What the student sees:", `~~~text\n${fault.evidence}\n~~~`);
      if (fault.fix) out.push(`**Fix (${howSure(fault).toLowerCase()}):** ${fault.fix.map((fix) => `\`${fix.text}\``).join(" and ")}`);
      else out.push("**No fix found.** Check this by hand: it could be the notes, or the check misreading them.");
    }
    if (download) out.push("The finished project students can download doesn't run:", `~~~text\n${download}\n~~~`);
  }
  const clear = report.labs.filter((lab) => !lab.faults.length && !lab.download);
  if (clear.length) out.push("## No problems found", clear.map((lab) => `- ${lab.title}${lab.partly ? ` (only checked in part: ${lab.partly})` : ""}`).join("\n"));
  const tidy = worthTidying(report);
  if (tidy.length) out.push("## Worth tidying", tidy.map(({ lab, text, file, line }) => `- ${lab}: ${text}${file ? ` ${where(file, line ?? 1)}` : ""}`).join("\n"));
  return `${out.join("\n\n")}\n`;
}
