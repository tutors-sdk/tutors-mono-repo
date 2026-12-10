import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import Scorm from "../../packages/svelte/ui-components/src/learning-objects/content/Scorm.svelte";
import { scormPlayerUrl } from "../../packages/svelte/ui-components/src/learning-objects/content/scorm-player.ts";

let component: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (component) unmount(component);
  component = undefined;
  document.body.innerHTML = "";
});

function render(scorm: string | undefined) {
  const target = document.createElement("div");
  document.body.append(target);
  component = mount(Scorm, { target, props: { lo: { type: "scorm", title: "Vendor Quiz", scorm, scormFile: "index.html", scormVersion: "1.2" } as never } });
  flushSync();
  return target;
}

describe("the SCORM player in the reader", () => {
  it("frames the player page on the course's own host, never the reader's", () => {
    const frame = render("https://smoke.netlify.app/topic-01/scorm-quiz/package/shared/launch.html").querySelector("iframe")!;
    expect(frame.getAttribute("src")).toBe("https://smoke.netlify.app/topic-01/scorm-quiz/play.html");
    expect(frame.getAttribute("title")).toBe("Vendor Quiz");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-top-navigation");
  });

  it("toggles full screen", () => {
    const target = render("https://smoke.netlify.app/topic-01/scorm-quiz/package/index.html");
    const button = target.querySelector("button")!;
    button.click();
    flushSync();
    expect(target.querySelector(".scorm")!.classList.contains("fullscreen")).toBe(true);
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });

  it("says so when the learning object has no package", () => {
    expect(render(undefined).querySelector("iframe")).toBeNull();
    expect(document.body.textContent).toContain("No SCORM package");
  });
});

describe("the player URL", () => {
  it.each([
    ["https://c.netlify.app/t/s/package/index.html", "https://c.netlify.app/t/s/play.html"],
    ["http://localhost:8080/t/s/package/a/b.html", "http://localhost:8080/t/s/play.html"]
  ])("puts %s's player beside its package", (launch, player) => {
    expect(scormPlayerUrl(launch)).toBe(player);
  });

  it.each([undefined, "", "not a url", "javascript:alert(1)//package/x", "https://c.netlify.app/package/index.html", "https://c.netlify.app/t/s/index.html"])("has no player for %s", (launch) => {
    expect(scormPlayerUrl(launch)).toBeNull();
  });
});
