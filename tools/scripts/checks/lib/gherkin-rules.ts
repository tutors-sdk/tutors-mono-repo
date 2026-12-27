/**
 * A line-based reader for the parts of a Gherkin file the EARS tooling needs:
 * the Feature, its Rule blocks, and the scenarios beneath each Rule, with tags
 * and line numbers. It does not parse steps, tables or doc strings; it only
 * skips them. Bindings and steps are checked by vitest-cucumber when
 * `pnpm test:bdd` runs.
 */

export interface GherkinScenario {
  title: string;
  line: number;
  tags: string[];
  outline: boolean;
}

export interface GherkinRule {
  /** The text after `Rule:`. */
  title: string;
  line: number;
  /** Tags written directly above the `Rule:` line. */
  tags: string[];
  scenarios: GherkinScenario[];
  /** First line of the Rule block: its first tag line, or the `Rule:` line. */
  startLine: number;
  /** Last line of the Rule block: the line before the next Rule's tags, or the last line of the file. */
  endLine: number;
}

export interface GherkinDocument {
  featureName: string | undefined;
  featureLine: number;
  featureTags: string[];
  rules: GherkinRule[];
  /** Scenarios that sit outside any Rule. */
  looseScenarios: GherkinScenario[];
}

const TAGS = /^\s*(@\S+(?:\s+@\S+)*)/;
const AFTER_TAGS = /^\s*(?:#.*)?$/;
const FEATURE = /^\s*Feature:([\s\S]*)$/;
const RULE = /^\s*Rule:([\s\S]*)$/;
const SCENARIO = /^\s*(Scenario Outline|Scenario Template|Scenario|Example):([\s\S]*)$/;
const LINE_BREAK = /[\n\r\u2028\u2029]/;

/**
 * The tags of a tag line ("@a @b # comment"), or undefined. As the pattern `^\s*(@\S+(\s+@\S+)*)\s*(#.*)?$` did, a line
 * with more after its tags still counts when a "#" inside a tag (after its first character) can start the comment.
 */
function tagsOf(raw: string): string | undefined {
  const tags = TAGS.exec(raw);
  if (!tags) return undefined;
  const end = tags[0].length;
  if (AFTER_TAGS.test(raw.slice(end))) return tags[1];
  const start = end - tags[1].length;
  const lastBreak = Math.max(...["\n", "\r", "\u2028", "\u2029"].map((b) => raw.lastIndexOf(b)));
  for (let at = end - 1; at > Math.max(start, lastBreak); at--) {
    const tagStart = raw[at - 1] === "@" && (at - 1 === start || /\s/.test(raw[at - 2]));
    if (raw[at] === "#" && /\S/.test(raw[at - 1]) && !tagStart) return raw.slice(start, at);
  }
  return undefined;
}

/** `pattern`'s groups with the last, the title after the colon, trimmed; null when a line break would sit inside the title. */
function heading(raw: string, pattern: RegExp): string[] | null {
  const match = pattern.exec(raw);
  if (!match) return null;
  const title = match[match.length - 1].trim();
  return LINE_BREAK.test(title) ? null : [...match.slice(0, -1), title];
}
const DOC_STRING = /^\s*("""|```)/;

export function parseGherkin(text: string): GherkinDocument {
  const doc: GherkinDocument = { featureName: undefined, featureLine: 0, featureTags: [], rules: [], looseScenarios: [] };
  let pendingTags: string[] = [];
  let pendingFrom = 0;
  let currentRule: GherkinRule | undefined;
  let inDocString = false;

  const allLines = text.split(/\r?\n/);
  allLines.forEach((raw, index) => {
    const line = index + 1;
    if (DOC_STRING.test(raw)) {
      inDocString = !inDocString;
      return;
    }
    if (inDocString || raw.trim() === "" || raw.trim().startsWith("#")) return;

    const tags = tagsOf(raw);
    if (tags !== undefined) {
      if (pendingTags.length === 0) pendingFrom = line;
      pendingTags.push(...tags.split(/\s+/));
      return;
    }

    const feature = heading(raw, FEATURE);
    if (feature && doc.featureName === undefined) {
      doc.featureName = feature[1];
      doc.featureLine = line;
      doc.featureTags = pendingTags;
      pendingTags = [];
      return;
    }

    const rule = heading(raw, RULE);
    if (rule) {
      currentRule = { title: rule[1], line, tags: pendingTags, scenarios: [], startLine: pendingTags.length > 0 ? pendingFrom : line, endLine: line };
      doc.rules.push(currentRule);
      pendingTags = [];
      return;
    }

    const scenario = heading(raw, SCENARIO);
    if (scenario) {
      const node: GherkinScenario = { title: scenario[2], line, tags: pendingTags, outline: /Outline|Template/.test(scenario[1]) };
      (currentRule ? currentRule.scenarios : doc.looseScenarios).push(node);
      pendingTags = [];
      return;
    }

    // Background, steps, tables, examples and descriptions carry no tags of their own.
    pendingTags = [];
  });
  doc.rules.forEach((rule, i) => {
    rule.endLine = i + 1 < doc.rules.length ? doc.rules[i + 1].startLine - 1 : allLines.length;
  });
  return doc;
}

/** The lines of a Rule block with whitespace and comments dropped, for comparing one version of a Rule with another. */
export function ruleBlock(text: string, rule: Pick<GherkinRule, "startLine" | "endLine">): string[] {
  return text
    .split(/\r?\n/)
    .slice(rule.startLine - 1, rule.endLine)
    .map((line) => line.trim().replace(/\s+/g, " "))
    .filter((line) => line !== "" && !line.startsWith("#"));
}

/** The four-digit id of a Rule, `undefined` when it has none, and every tag that looks like an id when it has several or a malformed one. */
export const RULE_ID_TAG = /^@rule-(\d{4})$/;

export function ruleIdTags(rule: Pick<GherkinRule, "tags">): string[] {
  return rule.tags.filter((tag) => /^@rule-/i.test(tag));
}

/** The id (`"0031"`) of a Rule with exactly one well-formed id tag, otherwise `undefined`. */
export function ruleId(rule: Pick<GherkinRule, "tags">): string | undefined {
  const tags = ruleIdTags(rule);
  return tags.length === 1 ? tags[0].match(RULE_ID_TAG)?.[1] : undefined;
}
