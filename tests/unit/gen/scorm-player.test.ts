import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildScormPlayerPage, generateScormPlayers, SCORM_PLAYER_FILE, scormFolder } from "../../../packages/jsr/gen/src/scorm/player.ts";
import { LMS_RUNTIME_FILE } from "../../../packages/jsr/gen/src/scorm/lms-runtime.ts";
import type { Lo, Scorm } from "../../../packages/jsr/model/src/types/learning-objects.ts";

const scorm = (overrides: Partial<Scorm> = {}): Scorm =>
  ({
    type: "scorm",
    id: "scorm-quiz",
    title: "Vendor <Quiz>",
    route: "/scorm/{{COURSEURL}}/topic-01/scorm-quiz",
    scorm: "https://{{COURSEURL}}/topic-01/scorm-quiz/package/shared/launch.html",
    scormFile: "shared/launch.html",
    scormVersion: "1.2",
    masteryScore: 80,
    ...overrides
  }) as Scorm;

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

describe("the folder a package's player goes in", () => {
  it("is the learning object's folder below the course root", () => {
    expect(scormFolder(scorm())).toBe("topic-01/scorm-quiz");
  });

  it.each([undefined, "https://elsewhere.test/topic-01/scorm-quiz/package/a.html", "https://{{COURSEURL}}/topic-01/scorm-quiz/a.html", "https://{{COURSEURL}}/package/a.html", "https://{{COURSEURL}}/topic-01/../x/package/a.html", "https://{{COURSEURL}}//package/a.html"])(
    "is none for %s",
    (launch) => {
      expect(scormFolder(scorm({ scorm: launch as string }))).toBeNull();
    }
  );
});

describe("the player page", () => {
  const page = buildScormPlayerPage(scorm(), 2);

  it("publishes the run-time from the course root before framing the package", () => {
    expect(page.indexOf(`src="../../${LMS_RUNTIME_FILE}"`)).toBeGreaterThan(-1);
    expect(page.indexOf("window.TUTORS_SCORM")).toBeLessThan(page.indexOf(LMS_RUNTIME_FILE));
    expect(page.indexOf(LMS_RUNTIME_FILE)).toBeLessThan(page.indexOf("<iframe"));
    expect(page).toContain('src="./package/shared/launch.html"');
  });

  it("declares the version, the learning object and the mastery score, keyed by the course host", () => {
    expect(page).toContain('version: "1.2"');
    expect(page).toContain("courseId: location.host");
    expect(page).toContain('loId: "/scorm/{{COURSEURL}}/topic-01/scorm-quiz"');
    expect(page).toContain("masteryScore: 80");
  });

  it("escapes the title in markup and keeps script values inside the script", () => {
    expect(page).toContain("<title>Vendor &lt;Quiz&gt;</title>");
    const hostile = buildScormPlayerPage(scorm({ route: "</script><script>alert(1)</script>", masteryScore: undefined }), 1);
    expect(hostile).not.toContain("</script><script>alert(1)");
    expect(hostile).toContain('masteryScore: ""');
    expect(hostile).toContain('src="../tutors-scorm-lms.js"');
  });
});

describe("writing the players for a course", () => {
  function course(los: Lo[]): Lo {
    return { type: "course", los: [{ type: "topic", los } as unknown as Lo] } as unknown as Lo;
  }

  it("writes a player beside every package and the run-time once at the root", () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-scorm-player-"));
    dirs.push(out);
    const written = generateScormPlayers(course([scorm(), scorm({ scorm: "https://{{COURSEURL}}/topic-01/scorm-two/package/index.html", scormFile: "index.html" }), { type: "note" } as Lo]), out);
    expect(written).toEqual(["topic-01/scorm-quiz", "topic-01/scorm-two"]);
    expect(fs.existsSync(path.join(out, "topic-01/scorm-quiz", SCORM_PLAYER_FILE))).toBe(true);
    expect(fs.existsSync(path.join(out, "topic-01/scorm-two", SCORM_PLAYER_FILE))).toBe(true);
    expect(fs.readFileSync(path.join(out, LMS_RUNTIME_FILE), "utf8")).toContain("API");
  });

  it("writes nothing for a course without packages, or a package with no launch file", () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "tutors-scorm-player-"));
    dirs.push(out);
    expect(generateScormPlayers(course([scorm({ scormFile: "" }), scorm({ scorm: undefined as never })]), out)).toEqual([]);
    expect(fs.readdirSync(out)).toEqual([]);
  });
});

describe("the reader's player URL", async () => {
  const { scormPlayerUrl } = await import("../../../packages/svelte/ui-components/src/learning-objects/content/scorm-player.ts");

  it.each([
    ["https://c.netlify.app/t/s/package/index.html", "https://c.netlify.app/t/s/play.html"],
    ["http://localhost:8080/t/s/package/a/b.html", "http://localhost:8080/t/s/play.html"]
  ])("puts %s's player beside its package", (launch, player) => {
    expect(scormPlayerUrl(launch)).toBe(player);
  });

  it.each([undefined, "", "not a url", "javascript:alert(1)//package/x", "ftp://c.test/t/package/x", "https://c.netlify.app/package/index.html", "https://c.netlify.app/t/s/index.html"])("has no player for %s", (launch) => {
    expect(scormPlayerUrl(launch)).toBeNull();
  });
});
