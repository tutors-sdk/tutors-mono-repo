import { posix } from "node:path";
import { stepLabel, stepTitle, type Fault, type LabResult } from "./check.ts";
import { addressOf, detail, headline, howSure, instruction, plural, stepOf, worthTidying, type Report } from "./report.ts";

const { basename } = posix;
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (text: string) => text.replace(/[&<>"]/g, (character) => ESCAPES[character]);

const STYLE = `
:root{color-scheme:light dark;--ink:light-dark(#17211f,#e8eeec);--soft:light-dark(#5a6764,#a3b0ad);--line:light-dark(#d9e0de,#33403d);--page:light-dark(#fff,#121917);--panel:light-dark(#f4f7f6,#1b2422);--brand:light-dark(#0b5a52,#6fd0c2);--bad:light-dark(#b3261e,#ff9b8f);--bad-soft:light-dark(#fdf0ee,#35201d);--good:light-dark(#1c6b45,#7ed6a5);--good-soft:light-dark(#eaf5ef,#16301f)}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:17px/1.55 system-ui,sans-serif}
main{max-width:760px;margin:0 auto;padding:40px 20px 80px}
h1{font-size:32px;line-height:1.2;margin:4px 0 12px;text-wrap:balance}
h2{font-size:22px;margin:0 0 12px}
h3{font-size:18px;line-height:1.35;margin:2px 0 8px}
p{margin:0 0 12px}
a{color:var(--brand)}
ul{padding-left:20px;margin:0 0 12px}
li{margin-bottom:8px}
.soft{color:var(--soft);font-size:15px}
.lab{border-top:1px solid var(--line);padding:32px 0 20px;margin-top:32px}
.steps{list-style:none;display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px;padding:0}
.steps li{margin:0;padding:3px 10px;border-radius:6px;font-size:15px;background:var(--good-soft);color:var(--good)}
.steps .part{background:var(--panel);color:var(--soft)}
.steps .bad{background:var(--bad);color:var(--page);font-weight:600}
.fault{background:var(--panel);border-radius:10px;padding:18px 20px 8px;margin:20px 0}
.where{color:var(--bad);font-weight:600;font-size:15px;margin:0}
.label{font-size:14px;color:var(--soft);margin:14px 0 6px}
.label b,.clear{color:var(--good)}
.stop{color:var(--bad)}
pre{margin:0 0 12px;padding:10px 12px;border-radius:6px;background:var(--page);border:1px solid var(--line);font:14px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.sees{color:var(--bad);background:var(--bad-soft)}
.from{color:var(--soft);text-decoration:line-through}
.to{color:var(--good);background:var(--good-soft);font-weight:600}
@media print{.fault{break-inside:avoid}}
`;

const pre = (kind: string, text?: string) => (text ? `<pre class="${kind}">${esc(text)}</pre>` : "");

function fixHtml(fault: Fault): string {
  if (!fault.fix) {
    const after = fault.tried ? ` after ${plural(fault.tried, "attempt")}` : "";
    return `<p class="label">Fix</p><p>None found${after}. Check this one by hand: it could be the notes, or the check misreading them.</p>`;
  }
  const parts = fault.fix.map(instruction).map(({ say, from, to }) => `<p>${esc(say)}</p>${pre("from", from)}${pre("to", to)}`);
  return `<p class="label">Fix <b>${howSure(fault)}</b></p>${parts.join("")}`;
}

function stepsHtml({ steps, faults, stopped }: LabResult): string {
  const bad = new Set(faults.map((fault) => fault.step));
  const items = steps.map(({ name, title }, i) => {
    const [kind, says] = bad.has(name) ? ["bad", "problem"] : stopped && i === steps.length - 1 ? ["part", "stopped here"] : ["ok", "fine"];
    return `<li class="${kind}" title="${esc(title)}">${esc(/^\d+$/.test(name) ? String(Number(name)) : name)} ${says}</li>`;
  });
  return `<ol class="steps">${items.join("")}</ol>`;
}

export function toHtml(report: Report): string {
  const place = (file: string, line: number) => {
    const text = esc(`${basename(file)}, line ${line}`);
    return report.source ? `<a href="${esc(addressOf(report.source, file, line))}">${text}</a>` : text;
  };

  const faultHtml = (lab: LabResult, fault: Fault) => `<article class="fault">
<p class="where">${esc(stepTitle(stepOf(lab, fault.step)))} <span class="soft">${place(fault.file, fault.line)}</span></p>
<h3>${esc(fault.title)}</h3>
${fault.why ? `<p>${esc(fault.why)}</p>` : ""}
<p class="label">What the student sees${fault.seenStep === fault.step ? "" : `, once they reach ${esc(stepLabel(stepOf(lab, fault.seenStep)))}`}</p>${pre("sees", fault.evidence)}
${fixHtml(fault)}
</article>`;

  const labHtml = (lab: LabResult) => {
    const did = lab.steps.flatMap((step) => step.did);
    const pages = Math.max(0, ...did.map((one) => one.pages ?? 0));
    const facts = [
      `Started from ${lab.startedFrom}`,
      plural(did.filter((one) => /^(?:ran|started|failed)/.test(one.what)).length, "command"),
      plural(did.filter((one) => one.what === "edited").length, "file edit"),
      ...(pages ? [`${plural(pages, "page or form", "pages and forms")} tried`] : [])
    ];
    const clear = lab.partly ? "No problems in what was checked." : "No problems. A student can follow this from start to finish.";
    return `<section class="lab">
<h2>${esc(lab.title)}</h2>
${stepsHtml(lab)}
<p class="soft">${facts.map(esc).join(" · ")}</p>
${lab.partly ? `<p class="stop">Only checked in part: ${esc(lab.partly)}.</p>` : ""}
${lab.faults.length ? lab.faults.map((fault) => faultHtml(lab, fault)).join("\n") : `<p class="clear">${clear}</p>`}
${lab.download ? `<p class="stop">The finished project students can download doesn't run: ${esc(lab.download)}</p>` : ""}
</section>`;
  };

  const tidy = worthTidying(report).map(({ lab, text, file, line }) => `<li>${esc(lab)}: ${esc(text)}${file ? ` ${place(file, line ?? 1)}` : ""}</li>`);
  const missed = report.labs.flatMap((lab) =>
    lab.steps.flatMap((step) => step.did.filter((one) => one.what === "not followed").map((one) => `${esc(lab.title)}, ${place(step.file, one.line)}`))
  );
  const when = new Date(report.checked).toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lab check: ${esc(report.course)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<p class="soft">${esc(report.course)}</p>
<h1>${esc(headline(report))}</h1>
<p>${esc(detail(report))}</p>
<p class="soft">Checked ${when} with Node ${esc(report.node.replace(/^v(\d+).*/, "$1"))}. The check followed each step as written: it ran the commands, wrote the files, started the app and tried its pages and forms.</p>
${report.labs.map(labHtml).join("\n")}
${tidy.length ? `<section class="lab"><h2>Worth tidying</h2><p>These won't stop most students, but they cost time.</p><ul>${tidy.join("")}</ul></section>` : ""}
<section class="lab"><h2>What this can't tell you</h2>
<ul>
<li>It doesn't look at screenshots, read explanations for sense, or do the exercises at the end of a lab.</li>
<li>It follows the Mac and Linux instructions. Steps written only for Windows are skipped.</li>
${missed.length ? `<li>It couldn't follow ${plural(missed.length, "piece")} of code: ${missed.join("; ")}.</li>` : ""}
</ul></section>
</main>
</body>
</html>
`;
}
