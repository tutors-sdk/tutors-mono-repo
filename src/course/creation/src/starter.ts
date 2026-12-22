/**
 * The starter course: the simplest shape a new lecturer starts from, as tutors-sdk/tutors-starter has it, and
 * the shape Tutors Studio's starter wizard makes (tutors-studio ADR 0079). A course is a row of topics at the top
 * level (no units, no side unit, no calendar), each topic a few cards of the three things a lecturer starts with:
 * slides as a PDF, a lab sheet as a PDF, and a link. Every card can carry an Iconify icon.
 *
 * Only the structure is made here. A set of slides is a talk folder and a lab sheet a tutorial folder, each
 * waiting for its PDF: course-rules reports that as the V023 warning, never an error, so the course builds and
 * deploys before the PDFs are in. The course's README lists where each PDF goes.
 *
 * Pure, with no file system: the reader's /create page runs it on the server and zips the result.
 */
import { courseRootFiles } from "./generate.ts";
import type { GeneratedFile } from "./pattern-course.ts";
import { defaultSpec, slugify } from "./types.ts";

/** The three things a topic starts with. */
export type StarterKind = "slides" | "lab-sheet" | "link";
export const STARTER_KINDS: readonly StarterKind[] = ["slides", "lab-sheet", "link"];

export interface StarterItem {
  kind: StarterKind;
  title: string;
  /** The line under the title on the card; "" for none. */
  summary: string;
  /** An Iconify name for the card, or "" for the usual icon of its kind. */
  icon: string;
  /** A link's web address; "" for slides and lab sheets. */
  url: string;
}

export interface StarterTopic {
  title: string;
  summary: string;
  icon: string;
  items: StarterItem[];
}

/** Everything the lecturer answers. Words only: no files. */
export interface StarterAnswers {
  courseName: string;
  lecturerName: string;
  /** The course card's Iconify name, or "" for the usual one. */
  icon: string;
  topics: StarterTopic[];
}

export const MAX_TOPICS = 30;
export const MAX_ITEMS = 12;
/** Longest title, summary or web address a card takes. */
export const MAX_TEXT = 300;

/** The words of the /create page's starter steps, kept beside the files they describe. Topics, never weeks. */
export const STARTER_WORDS = {
  title: "Start a course",
  lead: "A few steps to a course students can open: name it, add its topics, then say what's in each topic. You get the course's folders as a .zip and add your PDFs after.",
  steps: ["Your course", "Topics", "What's in each topic", "Check and download"],
  course: { heading: "What is your course called?", name: "Course name", lecturer: "Who teaches it", icon: "The course's icon" },
  topics: {
    heading: "What are the course's topics?",
    line: "A topic is one subject students work through. Teach several side by side, or keep one running all term: Tutors shows them all, as cards, in this order.",
    add: "Add a topic",
    remove: "Remove this topic",
    title: "Topic title",
    summary: "One line on its card"
  },
  items: {
    heading: "What's in each topic?",
    line: "Start with slides and lab sheets, which you add as PDFs once you have the .zip, and links to anything on the web. Each becomes a card students open in the topic.",
    remove: "Remove",
    title: "Title",
    summary: "One line about it",
    url: "Web address",
    pdfLater: "Its PDF goes in after you download."
  },
  icon: { choose: "Choose an icon", usual: "Use the usual icon", search: "Find an icon", none: "No icons match. Try another word, such as book, code or people." },
  check: {
    heading: "Check and download",
    line: "This is how Tutors will show your course. Download it as a .zip, then put your PDFs in the folders listed below.",
    waiting: "Where your PDFs go",
    download: "Download the course",
    downloading: "Making the .zip…",
    downloaded: (file: string) => `Downloaded ${file}. Unzip it, then put one PDF in each folder below.`
  },
  studio: {
    heading: "Finish it in Tutors Studio",
    line: "Tutors Studio opens this .zip as it is: drop in your PDFs, add pictures to cards, and see the course as students will. It is free, for Mac, Windows and Linux.",
    guide: "How to install Studio"
  },
  back: "Back",
  next: "Next",
  failed: "The course couldn't be made. Please try again."
} as const;

/** What each kind is called, what it is, and the kind of Tutors folder it becomes. */
export const KIND_WORDS: Record<StarterKind, { add: string; name: string; about: string; folder: "talk" | "tutorial" | "web" }> = {
  slides: { add: "Slides (PDF)", name: "Slides", about: "A talk: students open your slides in the PDF viewer.", folder: "talk" },
  "lab-sheet": { add: "Lab sheet (PDF)", name: "Lab sheet", about: "A lab or exercise sheet students open in the PDF viewer.", folder: "tutorial" },
  link: { add: "Link", name: "Link", about: "A card that opens a web page.", folder: "web" }
};

/** The icon a card shows when the lecturer chooses none. */
export const USUAL_ICON: Record<StarterKind | "topic" | "course", string> = {
  course: "fluent-color:book-open-lightbulb-24",
  topic: "fluent-color:library-24",
  slides: "fluent-color:slide-text-sparkle-24",
  "lab-sheet": "fluent-color:clipboard-task-24",
  link: "fluent-color:link-24"
};

/** The icons a starter card's picker offers: Iconify's Fluent Color set, the family a new course's cards use. */
export const STARTER_ICONS: readonly string[] = [
  "book-open-lightbulb", "book", "book-open", "book-star", "library", "notebook", "notebook-question-mark", "document-text",
  "document", "slide-text-sparkle", "board", "lightbulb", "lightbulb-filament", "design-ideas", "code", "code-block", "laptop",
  "phone-laptop", "database", "data-bar-vertical-ascending", "data-line", "data-pie", "chart-multiple", "table", "molecule",
  "planet", "globe", "cloud", "link", "video", "camera", "mic", "headphones", "chat", "chat-bubbles-question",
  "comment-multiple", "people", "people-team", "people-community", "person-feedback", "calendar", "clock", "clipboard",
  "clipboard-task", "checkmark-circle", "checkbox", "trophy", "ribbon-star", "certificate", "star", "flag", "puzzle-piece",
  "toolbox", "wrench-screwdriver", "settings", "shield-checkmark", "lock-closed", "paint-brush", "image", "search-visual",
  "home", "building", "megaphone-loud", "mail", "heart", "sport", "beach", "food", "animal-paw-print", "bot"
].map((name) => `fluent-color:${name}-24`);

/** The Iconify names a card's settings can hold: "fluent-color:book-24". */
export const isIconName = (name: string): boolean => /^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$/.test(name);

/** An icon's name in words: "fluent-color:book-open-24" is "book open". */
export const iconWords = (name: string): string[] =>
  name
    .slice(name.indexOf(":") + 1)
    .split("-")
    .filter((part) => !/^\d+$/.test(part));

/** The picker's icons whose names hold every word searched for. */
export function findIcons(words: string): string[] {
  const wanted = words
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "");
  return STARTER_ICONS.filter((icon) => wanted.every((word) => iconWords(icon).some((part) => part.startsWith(word))));
}

/** The icon a card shows: its own, or the usual one for its kind. */
export const iconOf = (icon: string, kind: StarterKind | "topic" | "course"): string => (icon !== "" ? icon : USUAL_ICON[kind]);

export const newItem = (kind: StarterKind): StarterItem => ({ kind, title: KIND_WORDS[kind].name, summary: "", icon: "", url: "" });
export const newTopic = (n: number): StarterTopic => ({ title: `Topic ${n}`, summary: "", icon: "", items: [newItem("slides")] });
/** What the wizard starts with: three topics, each with a set of slides. */
export const starterAnswers = (): StarterAnswers => ({ courseName: "", lecturerName: "", icon: "", topics: [newTopic(1), newTopic(2), newTopic(3)] });

/** Where a problem is: the course itself, a topic, or an item in a topic (counted from 0). */
export interface StarterProblem {
  topic: number | null;
  item: number | null;
  message: string;
}

export const starterWords = {
  courseName: "Give the course a name with at least one letter or number.",
  noTopics: "Add at least one topic.",
  tooManyTopics: `A starter course holds up to ${MAX_TOPICS} topics. Add more once it is made.`,
  tooManyItems: `A topic holds up to ${MAX_ITEMS} cards here. Add more once the course is made.`,
  tooLong: `Keep each title, line and web address under ${MAX_TEXT} characters.`,
  topicTitle: (n: number) => `Give topic ${n} a title.`,
  itemTitle: (topic: number, kind: StarterKind) => `Give the ${KIND_WORDS[kind].name.toLowerCase()} in topic ${topic} a title.`,
  url: (topic: number) => `Give the link in topic ${topic} a web address starting https:// or http://.`,
  icon: (name: string) => `"${name}" isn't an icon Tutors can show. Choose one from the icons.`
} as const;

/** A link's address as course-rules V005 takes it: http:// or https:// and no spaces (localhost included). */
export const isWebAddress = (url: string): boolean => /^https?:\/\/\S+$/.test(url.trim());

const tooLong = (...texts: string[]) => texts.some((text) => text.length > MAX_TEXT);
const iconProblem = (icon: string) => (icon !== "" && !isIconName(icon) ? starterWords.icon(icon) : null);

/** Every problem that stops the course being made, each naming where it is. */
export function checkStarter(answers: StarterAnswers): StarterProblem[] {
  const problems: StarterProblem[] = [];
  const at = (topic: number | null, item: number | null, message: string | null) => void (message !== null && problems.push({ topic, item, message }));
  if (slugify(answers.courseName) === "") at(null, null, starterWords.courseName);
  if (tooLong(answers.courseName, answers.lecturerName)) at(null, null, starterWords.tooLong);
  at(null, null, iconProblem(answers.icon));
  if (answers.topics.length === 0) at(null, null, starterWords.noTopics);
  if (answers.topics.length > MAX_TOPICS) at(null, null, starterWords.tooManyTopics);
  answers.topics.forEach((topic, t) => {
    if (slugify(topic.title) === "") at(t, null, starterWords.topicTitle(t + 1));
    if (tooLong(topic.title, topic.summary)) at(t, null, starterWords.tooLong);
    at(t, null, iconProblem(topic.icon));
    if (topic.items.length > MAX_ITEMS) at(t, null, starterWords.tooManyItems);
    topic.items.forEach((item, i) => {
      if (slugify(item.title) === "") at(t, i, starterWords.itemTitle(t + 1, item.kind));
      if (tooLong(item.title, item.summary, item.url)) at(t, i, starterWords.tooLong);
      at(t, i, iconProblem(item.icon));
      if (item.kind === "link" && !isWebAddress(item.url)) at(t, i, starterWords.url(t + 1));
    });
  });
  return problems;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * The answers read from untrusted JSON (the /create page's request): anything missing or of the wrong type
 * reads as empty, so `checkStarter` names it, and anything extra is dropped. Null when it isn't an object.
 */
export function readStarterAnswers(json: unknown): StarterAnswers | null {
  if (typeof json !== "object" || json === null) return null;
  const root = json as Record<string, unknown>;
  const list = (value: unknown, limit: number): Record<string, unknown>[] =>
    Array.isArray(value)
      ? value.slice(0, limit + 1).map((entry) => (typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : {}))
      : [];
  return {
    courseName: text(root.courseName),
    lecturerName: text(root.lecturerName),
    icon: text(root.icon),
    topics: list(root.topics, MAX_TOPICS).map((topic) => ({
      title: text(topic.title),
      summary: text(topic.summary),
      icon: text(topic.icon),
      items: list(topic.items, MAX_ITEMS).map((item) => ({
        kind: STARTER_KINDS.includes(item.kind as StarterKind) ? (item.kind as StarterKind) : "slides",
        title: text(item.title),
        summary: text(item.summary),
        icon: text(item.icon),
        url: text(item.url)
      }))
    }))
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
/** A folder's name: its kind, its number and a few words of its title ("topic-02-arrays"), as tutors-starter names them. */
const folderName = (kind: string, n: number, title: string) => {
  const words = slugify(title).slice(0, 32).replace(/(?<!-)-+$/, "");
  return words === "" ? `${kind}-${pad(n)}` : `${kind}-${pad(n)}-${words}`;
};

/** A card's page: its icon in its settings when it has one, its title, and the line under it. */
export function cardPage(title: string, summary: string, icon: string): string {
  const settings = icon !== "" ? `---\nicon:\n  type: "${icon}"\n---\n\n` : "";
  return `${settings}# ${title.trim()}\n${summary.trim() === "" ? "" : `\n${summary.trim()}\n`}`;
}

/** A folder that waits for the lecturer's PDF. */
export interface WaitingForPdf {
  /** The folder, relative to the course root. */
  folder: string;
  kind: "slides" | "lab-sheet";
  title: string;
  topic: string;
}

interface Laid {
  files: GeneratedFile[];
  waiting: WaitingForPdf[];
}

function layTopics(answers: StarterAnswers): Laid {
  const laid: Laid = { files: [], waiting: [] };
  answers.topics.forEach((topic, t) => {
    const folder = folderName("topic", t + 1, topic.title);
    laid.files.push({ relativePath: `${folder}/topic.md`, content: cardPage(topic.title, topic.summary, topic.icon) });
    const counts: Partial<Record<StarterKind, number>> = {};
    for (const item of topic.items) {
      const n = (counts[item.kind] = (counts[item.kind] ?? 0) + 1);
      const kind = KIND_WORDS[item.kind].folder;
      const at = `${folder}/${folderName(kind, n, item.title)}`;
      const page = slugify(item.title) || kind;
      laid.files.push({ relativePath: `${at}/${page}.md`, content: cardPage(item.title, item.summary, item.icon) });
      if (item.kind === "link") laid.files.push({ relativePath: `${at}/weburl`, content: `${item.url.trim()}\n` });
      else laid.waiting.push({ folder: at, kind: item.kind, title: item.title.trim(), topic: topic.title.trim() });
    }
  });
  return laid;
}

/** Every folder of the course that waits for its PDF, in course order. */
export const waitingForPdfs = (answers: StarterAnswers): WaitingForPdf[] => layTopics(answers).waiting;

export const STUDIO_INSTALLERS = [
  { system: "Mac (macOS 11 Big Sur or later)", url: "https://github.com/tutors-sdk/tutors-studio/releases/latest/download/Tutors-Studio-macOS.dmg" },
  { system: "Windows 10 or 11", url: "https://github.com/tutors-sdk/tutors-studio/releases/latest/download/Tutors-Studio-Windows-setup.exe" },
  { system: "Ubuntu, Debian or Mint", url: "https://github.com/tutors-sdk/tutors-studio/releases/latest/download/Tutors-Studio-Linux.deb" }
] as const;
export const STUDIO_GUIDE = "https://github.com/tutors-sdk/tutors-studio#readme";

/** The course's README: where each PDF goes, and the two ways to finish the course. */
export function starterReadme(answers: StarterAnswers): string {
  const waiting = waitingForPdfs(answers);
  const list =
    waiting.length === 0
      ? "Every card is ready: there are no PDFs to add.\n"
      : waiting.map((place) => `- [ ] \`${place.folder}/\`: the ${KIND_WORDS[place.kind].name.toLowerCase()} for "${place.title}" (${place.topic})`).join("\n") + "\n";
  return `# ${answers.courseName.trim()}

A Tutors course made with the Start a course page (/create). Each topic is a folder; each card in it is a folder of its own.

## Where your PDFs go

Put one PDF in each of these folders. Any file name ending in .pdf works. Until a folder has its PDF, students see its card with nothing behind it, and \`tutors validate\` warns about it (V023), but the course still builds and publishes.

${list}
## Finish it in Tutors Studio

Tutors Studio opens this folder, or this .zip, as it is: drop in your PDFs, add pictures to cards, and see the course as students will.

${STUDIO_INSTALLERS.map((installer) => `- ${installer.system}: ${installer.url}`).join("\n")}

How to install it: ${STUDIO_GUIDE}

## Or publish it yourself

Put this folder in a GitHub repository and connect it to Netlify: the netlify.toml here builds it with Tutors.
`;
}

/**
 * Every file of the starter course: tutors-create's course root (course.md, properties.yaml with the course's
 * icon, netlify.toml, .gitignore), the README, then each topic folder with its card and its items' folders.
 */
export function starterCourseFiles(answers: StarterAnswers): GeneratedFile[] {
  const spec = { ...defaultSpec, courseName: answers.courseName.trim(), lecturerName: answers.lecturerName.trim(), courseId: slugify(answers.courseName) };
  const root = courseRootFiles(spec).map((file) =>
    file.relativePath === "properties.yaml" && answers.icon !== ""
      ? { ...file, content: file.content.replace(`type: "${USUAL_ICON.course}"`, `type: "${answers.icon}"`) }
      : file
  );
  return [...root, { relativePath: "README.md", content: starterReadme(answers) }, ...layTopics(answers).files];
}

/** The course's folder name, and its .zip's: the course name in lower case and hyphens. */
export const starterCourseId = (answers: StarterAnswers): string => slugify(answers.courseName) || "my-new-course";

const counted = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "3 topics, with 2 sets of slides, 1 lab sheet and 1 link". */
export function describeStarter(answers: StarterAnswers): string {
  const items = answers.topics.flatMap((topic) => topic.items);
  const of = (kind: StarterKind) => items.filter((item) => item.kind === kind).length;
  const parts = [
    of("slides") > 0 ? counted(of("slides"), "set of slides", "sets of slides") : "",
    of("lab-sheet") > 0 ? counted(of("lab-sheet"), "lab sheet", "lab sheets") : "",
    of("link") > 0 ? counted(of("link"), "link", "links") : ""
  ].filter((part) => part !== "");
  const holding = parts.length === 0 ? "" : `, with ${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`}`;
  return `${counted(answers.topics.length, "topic", "topics")}${holding}`;
}
