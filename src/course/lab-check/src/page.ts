/** The links and forms of a page, read without a browser. */

export interface Field {
  name: string;
  type: string;
  value: string;
}
interface Form {
  action: string;
  method: string;
  fields: Field[];
}
export interface Page {
  links: string[];
  forms: Form[];
}

const HIDDEN = /<!--[\s\S]*?-->|<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi;
const TAG = /<(\/?)(a|form|input|select|textarea)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;
const ENTITIES: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&#39;": "'", "&#x27;": "'", "&lt;": "<", "&gt;": ">", "&#x2F;": "/" };

const decoded = (text: string) => text.replace(/&(?:amp|quot|lt|gt|#39|#x27|#x2F);/gi, (entity) => ENTITIES[entity] ?? entity);

function attributes(text: string): Map<string, string> {
  return new Map([...text.matchAll(ATTRIBUTE)].map(([, name, double, single, bare]) => [name.toLowerCase(), decoded(double ?? single ?? bare ?? "")]));
}

export function readPage(html: string): Page {
  const page: Page = { links: [], forms: [] };
  let form: Form | null = null;
  for (const [, closing, tag, rest] of html.replace(HIDDEN, "").matchAll(TAG)) {
    const name = tag.toLowerCase();
    if (closing) {
      if (name === "form") form = null;
      continue;
    }
    const given = attributes(rest);
    if (name === "a") {
      const href = given.get("href")?.trim();
      if (href) page.links.push(href);
    } else if (name === "form") {
      form = { action: given.get("action") ?? "", method: (given.get("method") ?? "GET").toUpperCase(), fields: [] };
      page.forms.push(form);
    } else if (form) {
      form.fields.push({ name: given.get("name") ?? "", type: (given.get("type") ?? "text").toLowerCase(), value: given.get("value") ?? "" });
    }
  }
  return page;
}
