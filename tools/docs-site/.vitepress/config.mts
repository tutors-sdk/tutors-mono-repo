import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "vitepress";

const sidebar = new URL("./generated/sidebar.json", import.meta.url);
const repository = "https://github.com/tutors-sdk/tutors-mono-repo";

export default defineConfig({
  title: "Tutors API",
  description: "Every package, exported name, component and route in the Tutors repository, generated from the code",
  base: process.env.DOCS_BASE ?? "/",
  srcDir: "content",
  outDir: "dist",
  lang: "en-GB",
  metaChunk: true,
  head: [["link", { rel: "alternate", type: "text/plain", title: "llms.txt", href: `${process.env.DOCS_BASE ?? "/"}llms.txt` }]],
  markdown: {
    config(md) {
      // The pages are text from the source's comments. A `<folder>` or `{{ name }}` in one is words, not markup.
      md.set({ html: false });
      const { escapeHtml } = md.utils;
      md.renderer.rules.text = (tokens, index) => escapeHtml(tokens[index].content).replaceAll("{{", "&#123;&#123;");
      // The two tags the generator writes itself: a property's anchor and a line break in a table.
      md.inline.ruler.before("html_inline", "generated_tags", (state, silent) => {
        const tag = /^(?:<a id="[\w-]+"><\/a>|<br>)/.exec(state.src.slice(state.pos))?.[0];
        if (!tag) return false;
        if (!silent) state.push("html_inline", "", 0).content = tag;
        state.pos += tag.length;
        return true;
      });
    }
  },
  themeConfig: {
    sidebar: existsSync(sidebar) ? JSON.parse(readFileSync(sidebar, "utf8")) : {},
    outline: { level: [2, 3] },
    search: { provider: "local" },
    nav: [
      { text: "Packages", link: "/" },
      { text: "Requirements", link: "/requirements/index.html", target: "_self" },
      { text: "Architecture", link: `${repository}/blob/main/docs/ARCHITECTURE.md` },
      { text: "For AI agents", link: "/llms.txt", target: "_self" }
    ],
    socialLinks: [{ icon: "github", link: repository }]
  }
});
