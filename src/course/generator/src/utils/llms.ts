import type { Composite, Course, Lo, Talk, Topic } from "@tutors/tutors-model-lib";
import { compressToZip, removeFirstLine, writeFile } from "./file-utils.ts";
import { filterByType, removeLeadingHashes } from "@tutors/tutors-model-lib";

let header = "";

export function toSnakeCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, "-");
}

function printLo(lo: Lo, level: number) {
  const title = removeLeadingHashes(lo.title);
  const contentMd = removeFirstLine(lo.contentMd);
  return `${"#".repeat(level)} ${lo.type.charAt(0).toUpperCase() + lo.type.slice(1)} : ${title}\n\n ${contentMd}`;
}

function generateLo(lo: Lo, llmsTxt: string[], level: number) {
  if (lo.hide) return;
  llmsTxt.push(printLo(lo, level));
  if (lo.hasOwnProperty("los")) {
    const compositeLo = lo as Composite;
    compositeLo.los?.forEach((childLo: Lo) => {
      generateLo(childLo, llmsTxt, level + 1);
    });
  }
}

function flattenVisibleLos(los: Lo[]): Lo[] {
  return los.flatMap((lo) => {
    if (lo.hide) return [];
    return [lo, ...flattenVisibleLos((lo as Composite).los ?? [])];
  });
}

function generateAll(course: Course) {
  const allTxt = [];
  allTxt.push(header);
  allTxt.push(`# ${course.title}\n\n${course.contentMd}`);
  generateLo(course, allTxt, 1);
  return allTxt;
}

function generatePdfs(pdfs: Talk[], folder: string): Promise<void> {
  let pdfFiles: string[] = [];
  for (const pdf of pdfs) {
    const relativeRoute = pdf.route.substring(
      pdf.route.indexOf("{{COURSEURL}}") + "{{COURSEURL}}".length,
    );
    pdfFiles.push(`./${relativeRoute}/${pdf.pdfFile}`);
  }
  return compressToZip(pdfFiles, folder);
}

async function generateLlmsByTopic(course: Course, folder: string): Promise<void> {
  const topicLos = filterByType(course.los, "topic");
  const visibleLos = new Set(flattenVisibleLos(course.los));
  for (const [index, lo] of topicLos.entries()) {
    if (lo.type === "topic" && visibleLos.has(lo)) {
      const topic = lo as Topic;
      let allTxt: string[] = [];
      header = `<SYSTEM> This is the Tutors course ${course.title} topic ${topic.title} by ${course.properties.credits}</SYSTEM>\n\n`;
      allTxt.push(header);
      generateLo(topic, allTxt, 1);

      const paddedIndex = index.toString().padStart(2, "0");
      const title = `${paddedIndex}-${toSnakeCase(topic.title)}`;

      writeFile(folder, `${title}-llms.txt`, allTxt.join("\n"));

      const allLos = flattenVisibleLos(topic.los);
      const talks = allLos.filter((lo) => lo.type === "talk");
      await generatePdfs(talks as Talk[], `${folder}/${title}-pdfs.zip`);
    }
  }
}

/** Writes the llms text files and PDF zips; it resolves once every zip is written, and rejects if one cannot be. */
export async function generateLlms(course: Course, folder: string): Promise<void> {
  const llm = course.properties?.llm as unknown as number;
  if (llm === 0 || llm === undefined) return;

  const llmFolder = `${folder}/llms`;
  header = `<SYSTEM> This is the Tutors course ${course.title} by ${course.properties.credits}</SYSTEM>\n\n`;

  const allLos = flattenVisibleLos(course.los);
  const pdfs = allLos.filter((lo) => lo.type === "talk");
  const fileName = toSnakeCase(course.title);

  const completeTxt = generateAll(course);
  await generatePdfs(pdfs as Talk[], `${llmFolder}/${fileName}-complete-pdfs.zip`);
  writeFile(llmFolder, `${fileName}-complete-llms.txt`, completeTxt.join("\n"));

  await generateLlmsByTopic(course, `${llmFolder}/topics`);
}
