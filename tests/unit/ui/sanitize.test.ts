// @vitest-environment jsdom
import { expect, it } from "vitest";
import { sanitizeHtml, sanitizeMarpSectionHtml } from "../../../src/ui/primitives/src/utils/sanitize.ts";

/** What the page would hold after a course's HTML went through the sanitizer. */
function rendered(html: string, sanitize = sanitizeHtml): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = sanitize(html);
  return root;
}
const embedSrc = (src: string, sanitize = sanitizeHtml) => rendered(`<iframe src="${src}"></iframe>`, sanitize).querySelector("iframe")?.getAttribute("src") ?? null;

it.each([
  "https://www.youtube.com/embed/abc",
  "https://youtube.com/embed/abc",
  "https://media.heanet.ie/player/abc",
  "https://vimp.oth-regensburg.de/media/embed?key=abc",
  "https://player.vimeo.com/video/1",
  "https://setu.cloud.panopto.eu/Panopto/Pages/Embed.aspx?id=1",
  "https://demo.hosted.panopto.com/Panopto/Pages/Embed.aspx?id=1"
])("a lecturer's embed from an allowed video host keeps its address: %s", (src) => {
  expect(embedSrc(src)).toBe(src);
});

// Each of these would load a page of someone else's choosing inside the course.
it.each([
  ["another site", "https://evil.example/embed/abc"],
  ["an allowed host as a subdomain of another site", "https://www.youtube.com.evil.example/embed/abc"],
  ["an allowed host in the path", "https://evil.example/www.youtube.com/embed/abc"],
  ["an allowed host as the user name", "https://www.youtube.com@evil.example/"],
  ["a site whose name only ends like Panopto's", "https://notpanopto.eu/embed"],
  ["Panopto's domain as a subdomain of another site", "https://setu.panopto.eu.evil.example/embed"],
  ["Panopto's .com domain as a subdomain of another site", "https://setu.panopto.com.evil.example/embed"],
  ["a script address", "javascript:alert(1)"],
  ["an address with no host", "/local/page.html"]
])("an embed from %s loses its address", (_name, src) => {
  expect(embedSrc(src)).toBeNull();
});

it("the host list limits embeds only: an image or a video from anywhere keeps its address", () => {
  const root = rendered('<img src="https://pictures.example/a.png"><video controls poster="p.png"><source src="https://videos.example/a.mp4" type="video/mp4"></video><audio controls src="https://sounds.example/a.mp3"></audio>');
  expect(root.querySelector("img")?.getAttribute("src")).toBe("https://pictures.example/a.png");
  expect(root.querySelector("video")?.getAttribute("poster")).toBe("p.png");
  expect(root.querySelector("source")?.getAttribute("src")).toBe("https://videos.example/a.mp4");
  expect(root.querySelector("audio")?.hasAttribute("controls")).toBe(true);
});

it("what an embed or a link needs to work survives", () => {
  const root = rendered('<iframe src="https://www.youtube.com/embed/1" title="Lecture 1" allow="fullscreen" allowfullscreen frameborder="0" width="560" height="315" loading="lazy"></iframe><a href="https://setu.ie" target="_blank">SETU</a>');
  const frame = root.querySelector("iframe")!;
  expect(Object.fromEntries(frame.getAttributeNames().map((name) => [name, frame.getAttribute(name)]))).toEqual({
    src: "https://www.youtube.com/embed/1", title: "Lecture 1", allow: "fullscreen", allowfullscreen: "", frameborder: "0", width: "560", height: "315", loading: "lazy"
  });
  expect(root.querySelector("a")?.getAttribute("target")).toBe("_blank");
});

it.each([
  ["a script", '<p>Notes</p><script>alert(1)</script>'],
  ["an event handler", '<p onclick="alert(1)">Notes</p>'],
  ["a script link", '<p>Notes</p><a href="javascript:alert(1)"></a>'],
  ["a page written into an embed", '<p>Notes</p><iframe srcdoc="<script>alert(1)</script>"></iframe>']
])("%s in course content is removed and the text around it stays", (_name, html) => {
  const root = rendered(html);
  expect(root.textContent).toContain("Notes");
  expect(root.innerHTML).not.toContain("alert");
});

it("a Marp slide keeps its MathJax container, and is held to the same embed hosts", () => {
  const math = '<mjx-container jax="SVG" display="true">x</mjx-container>';
  expect(rendered(math, sanitizeMarpSectionHtml).innerHTML).toBe(math);
  expect(rendered(math).querySelector("mjx-container")).toBeNull();
  expect(embedSrc("https://player.vimeo.com/video/1", sanitizeMarpSectionHtml)).toBe("https://player.vimeo.com/video/1");
  expect(embedSrc("https://evil.example/", sanitizeMarpSectionHtml)).toBeNull();
});
