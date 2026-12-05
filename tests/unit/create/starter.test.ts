import { describe, expect, it } from "vitest";
import {
  MAX_ITEMS,
  MAX_TEXT,
  MAX_TOPICS,
  STARTER_ICONS,
  USUAL_ICON,
  cardPage,
  checkStarter,
  describeStarter,
  findIcons,
  iconOf,
  iconWords,
  isIconName,
  isWebAddress,
  newItem,
  newTopic,
  readStarterAnswers,
  starterAnswers,
  starterCourseFiles,
  starterCourseId,
  starterReadme,
  starterWords,
  waitingForPdfs,
  type StarterAnswers,
  type StarterItem
} from "../../../packages/jsr/create/src/starter.ts";

const item = (kind: StarterItem["kind"], title: string, extra: Partial<StarterItem> = {}): StarterItem => ({ ...newItem(kind), title, ...extra });

const course = (): StarterAnswers => ({
  courseName: "Web Development",
  lecturerName: "Ada",
  icon: "",
  topics: [
    {
      title: "Getting started",
      summary: "",
      icon: "",
      items: [item("slides", "Welcome"), item("lab-sheet", "Setting up"), item("link", "The docs", { url: "https://tutors.dev" })]
    },
    { title: "HTML", summary: "Tags", icon: "", items: [item("slides", "Tags"), item("slides", "Forms")] }
  ]
});

describe("starter icons", () => {
  it("takes prefix:name Iconify names only", () => {
    expect(isIconName("fluent-color:book-24")).toBe(true);
    expect(isIconName("mdi:home")).toBe(true);
    for (const bad of ["book", "Fluent:book", "fluent-color:", ":book", "a:b:c", "fluent-color:book-", "-a:b", "a:b c"]) expect(isIconName(bad), bad).toBe(false);
  });

  it("reads an icon's name as words, dropping its size", () => {
    expect(iconWords("fluent-color:book-open-24")).toEqual(["book", "open"]);
    expect(iconWords("book-2x")).toEqual(["book", "2x"]);
  });

  it("finds the icons whose words start with every word searched for", () => {
    expect(findIcons("book open")).toEqual(["fluent-color:book-open-lightbulb-24", "fluent-color:book-open-24"]);
    expect(findIcons("PEOPLE-TEAM")).toEqual(["fluent-color:people-team-24"]);
    expect(findIcons("")).toEqual(STARTER_ICONS);
    expect(findIcons("zebra")).toEqual([]);
    expect(STARTER_ICONS).toHaveLength(70);
    expect(STARTER_ICONS.every(isIconName)).toBe(true);
  });

  it("shows a card's own icon, or the usual one for its kind", () => {
    expect(iconOf("mdi:home", "topic")).toBe("mdi:home");
    expect(iconOf("", "topic")).toBe(USUAL_ICON.topic);
    expect(iconOf("", "link")).toBe("fluent-color:link-24");
  });
});

describe("the wizard's first answers", () => {
  it("starts with three topics, each with a set of slides", () => {
    expect(starterAnswers()).toEqual({
      courseName: "",
      lecturerName: "",
      icon: "",
      topics: [1, 2, 3].map((n) => ({ title: `Topic ${n}`, summary: "", icon: "", items: [{ kind: "slides", title: "Slides", summary: "", icon: "", url: "" }] }))
    });
    expect(newItem("lab-sheet").title).toBe("Lab sheet");
    expect(newItem("link").title).toBe("Link");
    expect(newTopic(7).title).toBe("Topic 7");
  });
});

describe("checkStarter", () => {
  it("finds nothing wrong with a complete course", () => {
    expect(checkStarter(course())).toEqual([]);
  });

  it("names each problem where it is", () => {
    const answers = course();
    answers.courseName = " !! ";
    answers.lecturerName = "x".repeat(MAX_TEXT + 1);
    answers.icon = "not an icon";
    answers.topics[0].title = "";
    answers.topics[0].summary = "y".repeat(MAX_TEXT + 1);
    answers.topics[0].icon = "bad";
    answers.topics[0].items[2].url = "tutors.dev";
    answers.topics[0].items[2].icon = "Bad:Icon";
    answers.topics[1].items[1].title = "  ";
    answers.topics[1].items[1].summary = "z".repeat(MAX_TEXT + 1);
    expect(checkStarter(answers)).toEqual([
      { topic: null, item: null, message: starterWords.courseName },
      { topic: null, item: null, message: starterWords.tooLong },
      { topic: null, item: null, message: starterWords.icon("not an icon") },
      { topic: 0, item: null, message: starterWords.topicTitle(1) },
      { topic: 0, item: null, message: starterWords.tooLong },
      { topic: 0, item: null, message: starterWords.icon("bad") },
      { topic: 0, item: 2, message: starterWords.icon("Bad:Icon") },
      { topic: 0, item: 2, message: starterWords.url(1) },
      { topic: 1, item: 1, message: starterWords.itemTitle(2, "slides") },
      { topic: 1, item: 1, message: starterWords.tooLong }
    ]);
  });

  it("takes text exactly as long as allowed", () => {
    const answers = course();
    answers.topics[0].title = "t".repeat(MAX_TEXT);
    expect(checkStarter(answers)).toEqual([]);
  });

  it("asks for a topic, and for no more topics or cards than it makes", () => {
    expect(checkStarter({ ...course(), topics: [] })).toEqual([{ topic: null, item: null, message: starterWords.noTopics }]);
    const many = { ...course(), topics: Array.from({ length: MAX_TOPICS + 1 }, (_, n) => newTopic(n + 1)) };
    expect(checkStarter(many)).toEqual([{ topic: null, item: null, message: starterWords.tooManyTopics }]);
    expect(checkStarter({ ...course(), topics: Array.from({ length: MAX_TOPICS }, (_, n) => newTopic(n + 1)) })).toEqual([]);
    const full = course();
    full.topics[1].items = Array.from({ length: MAX_ITEMS + 1 }, () => newItem("slides"));
    expect(checkStarter(full)).toEqual([{ topic: 1, item: null, message: starterWords.tooManyItems }]);
    full.topics[1].items.pop();
    expect(checkStarter(full)).toEqual([]);
  });

  it("takes any http or https address with no spaces, as V005 does", () => {
    for (const url of ["https://tutors.dev", "http://localhost:5173/docs", " https://a.b/c?d=e "]) expect(isWebAddress(url), url).toBe(true);
    for (const url of ["", "tutors.dev", "ftp://tutors.dev", "https://", "https://a b"]) expect(isWebAddress(url), url).toBe(false);
  });
});

describe("readStarterAnswers", () => {
  it("is null for anything but an object", () => {
    for (const json of [null, "x", 3, undefined]) expect(readStarterAnswers(json)).toBeNull();
  });

  it("reads missing or wrong-typed answers as empty and drops anything extra", () => {
    expect(readStarterAnswers({ courseName: 3, extra: true, topics: [null, { title: "T", items: [{ kind: "video", title: 1, url: "u" }, "x"] }] })).toEqual({
      courseName: "",
      lecturerName: "",
      icon: "",
      topics: [
        { title: "", summary: "", icon: "", items: [] },
        {
          title: "T",
          summary: "",
          icon: "",
          items: [
            { kind: "slides", title: "", summary: "", icon: "", url: "u" },
            { kind: "slides", title: "", summary: "", icon: "", url: "" }
          ]
        }
      ]
    });
    expect(readStarterAnswers({ topics: "no" })?.topics).toEqual([]);
  });

  it("keeps a course as the page sends it", () => {
    expect(readStarterAnswers(JSON.parse(JSON.stringify(course())))).toEqual(course());
  });

  it("reads one past each limit, so checkStarter names it, and no further", () => {
    const topics = Array.from({ length: MAX_TOPICS + 5 }, () => ({ title: "T", items: Array.from({ length: MAX_ITEMS + 5 }, () => ({ kind: "link" })) }));
    const read = readStarterAnswers({ courseName: "C", topics });
    expect(read?.topics).toHaveLength(MAX_TOPICS + 1);
    expect(read?.topics[0].items).toHaveLength(MAX_ITEMS + 1);
    expect(read?.topics[0].items[0].kind).toBe("link");
  });
});

describe("the starter course's files", () => {
  it("writes a card page with its icon in its settings and the line under its title", () => {
    expect(cardPage(" Intro ", "", "")).toBe("# Intro\n");
    expect(cardPage("Intro", " First steps ", "mdi:home")).toBe('---\nicon:\n  type: "mdi:home"\n---\n\n# Intro\n\nFirst steps\n');
  });

  it("lays out topics at the root, each card a numbered folder of its kind", () => {
    const files = starterCourseFiles(course());
    expect(files.map((file) => file.relativePath)).toEqual([
      "course.md",
      "properties.yaml",
      "netlify.toml",
      ".gitignore",
      "README.md",
      "topic-01-getting-started/topic.md",
      "topic-01-getting-started/talk-01-welcome/welcome.md",
      "topic-01-getting-started/tutorial-01-setting-up/setting-up.md",
      "topic-01-getting-started/web-01-the-docs/the-docs.md",
      "topic-01-getting-started/web-01-the-docs/weburl",
      "topic-02-html/topic.md",
      "topic-02-html/talk-01-tags/tags.md",
      "topic-02-html/talk-02-forms/forms.md"
    ]);
    const at = (path: string) => files.find((file) => file.relativePath === path)?.content;
    expect(at("topic-01-getting-started/web-01-the-docs/weburl")).toBe("https://tutors.dev\n");
    expect(at("topic-02-html/topic.md")).toBe("# HTML\n\nTags\n");
    expect(at("course.md")).toContain("Web Development");
    expect(at("properties.yaml")).toContain(`type: "${USUAL_ICON.course}"`);
  });

  it("names a folder by number alone when its title has no words, and shortens long titles", () => {
    const answers = course();
    answers.topics[0].title = "!!!";
    answers.topics[0].items = [item("slides", "???"), item("lab-sheet", "a".repeat(31) + " bcd")];
    const paths = starterCourseFiles(answers).map((file) => file.relativePath);
    expect(paths).toContain("topic-01/topic.md");
    expect(paths).toContain("topic-01/talk-01/talk.md");
    expect(paths).toContain(`topic-01/tutorial-01-${"a".repeat(31)}/${"a".repeat(31)}-bcd.md`);
  });

  it("puts the course's own icon in properties.yaml", () => {
    const files = starterCourseFiles({ ...course(), icon: "fluent-color:code-24" });
    const properties = files.find((file) => file.relativePath === "properties.yaml")?.content ?? "";
    expect(properties).toContain('type: "fluent-color:code-24"');
    expect(properties).not.toContain(USUAL_ICON.course);
  });

  it("lists every folder waiting for its PDF, in course order", () => {
    expect(waitingForPdfs(course())).toEqual([
      { folder: "topic-01-getting-started/talk-01-welcome", kind: "slides", title: "Welcome", topic: "Getting started" },
      { folder: "topic-01-getting-started/tutorial-01-setting-up", kind: "lab-sheet", title: "Setting up", topic: "Getting started" },
      { folder: "topic-02-html/talk-01-tags", kind: "slides", title: "Tags", topic: "HTML" },
      { folder: "topic-02-html/talk-02-forms", kind: "slides", title: "Forms", topic: "HTML" }
    ]);
  });

  it("writes a README naming where each PDF goes and the Studio installers", () => {
    const readme = starterReadme(course());
    expect(readme.startsWith("# Web Development\n")).toBe(true);
    expect(readme).toContain('- [ ] `topic-01-getting-started/tutorial-01-setting-up/`: the lab sheet for "Setting up" (Getting started)\n');
    expect(readme).toContain("- Windows 10 or 11: https://github.com/tutors-sdk/tutors-studio/releases/latest/download/Tutors-Studio-Windows-setup.exe");
    const links = { ...course(), topics: [{ title: "T", summary: "", icon: "", items: [item("link", "L", { url: "https://a.b" })] }] };
    expect(starterReadme(links)).toContain("Every card is ready: there are no PDFs to add.\n");
  });
});

describe("naming and describing the course", () => {
  it("names the course's folder from its name", () => {
    expect(starterCourseId(course())).toBe("web-development");
    expect(starterCourseId({ ...course(), courseName: "!!" })).toBe("my-new-course");
  });

  it("counts topics and each kind of card", () => {
    expect(describeStarter(course())).toBe("2 topics, with 3 sets of slides, 1 lab sheet and 1 link");
    expect(describeStarter({ ...course(), topics: [newTopic(1)] })).toBe("1 topic, with 1 set of slides");
    expect(describeStarter({ ...course(), topics: [{ ...newTopic(1), items: [newItem("lab-sheet"), newItem("lab-sheet"), newItem("link"), newItem("link")] }] })).toBe(
      "1 topic, with 2 lab sheets and 2 links"
    );
    expect(describeStarter({ ...course(), topics: [{ ...newTopic(1), items: [] }] })).toBe("1 topic");
  });
});
