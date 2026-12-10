import frontMatterModule from "front-matter";
const frontMatter = frontMatterModule.default || frontMatterModule;

import {
  getArchiveFile,
  getFilesWithType,
  getFileWithName,
  getGitLink,
  getId,
  getImage,
  getImageFile,
  getLabImage,
  getLabImageFile,
  getMarkdown,
  getPdf,
  getPdfFile,
  getPodcastEpisode,
  getRoute,
  getVideo,
  getWebLink,
  readVideoIds,
  removeLeadingHashes,
} from "../utils/lr-utils.ts";
import { type Archive, type Composite, type Course, isCompositeLo, type Lab, type Lo, type Notebook, type NotebookCell, type NotebookOutput, Podcast, preOrder, Properties, type Scorm, type Talk, Tutorial, type Whiteboard } from "@tutors/tutors-model-lib";
import { getFileName, readWholeFile, readYamlFile } from "../utils/file-utils.ts";
import { namesItsKind } from "./resource-builder.ts";
import { readScormPackage, SCORM_CONTENT_FOLDER } from "../scorm/package.ts";
import type { LearningResource } from "../types/types.ts";

let silentGlobal = false;

function buildTalk(lo: Lo, lr: LearningResource) {
  const talk = lo as Talk;
  talk.pdf = getPdf(lr);
  talk.pdfFile = getPdfFile(lr);
  if (!talk.pdf && lo.video) {
    talk.route = lo.video;
  }
  const marpFiles = getFilesWithType(lr, "marp");
  if (marpFiles.length > 0) {
    const contents = frontMatter(readWholeFile(marpFiles[0]));
    lo.contentMd = contents.body;
    lo.frontMatter = {
      ...(contents.attributes as Properties),
      ...lo.frontMatter,
    };
  }
}

function buildTutorial(lo: Lo, lr: LearningResource) {
  const tutorial = lo as Tutorial;
  tutorial.pdf = getPdf(lr);
  tutorial.pdfFile = getPdfFile(lr);
}

function buildArchive(lo: Lo, lr: LearningResource) {
  const archive = lo as Archive;
  archive.archiveFile = getArchiveFile(lr);
}

function buildPanelvideo(lo: Lo) {
  lo.route = lo.video;
}

function buildWeb(lo: Lo, lr: LearningResource) {
  lo.route = getWebLink(lr);
}

function buildPodcast(lo: Lo, lr: LearningResource) {
  const podcast = lo as Podcast;
  podcast.episode = getPodcastEpisode(lr);
}

function buildGithub(lo: Lo, lr: LearningResource) {
  lo.route = getGitLink(lr);
}

function buildLab(lo: Lo, lr: LearningResource): Lo {
  const lab = lo as Lab;
  lab.los = [];
  const mdFiles = getFilesWithType(lr, "md");
  const title = lo.title;
  lo.title = "";
  mdFiles.forEach((chapterName) => {
    const wholeFile = readWholeFile(chapterName);
    const contents = frontMatter(wholeFile);
    let theTitle = contents.body.substring(0, contents.body.indexOf("\n"));
    theTitle = removeLeadingHashes(theTitle).trim();
    // The step id sits between the first and last "." of the file name (01.Setup.md -> Setup).
    // Take them from the file name, not the full path, which may contain dotted directories.
    const fileName = getFileName(chapterName);
    const shortTitle = fileName.substring(
      fileName.indexOf(".") + 1,
      fileName.lastIndexOf("."),
    );
    if (lab.title == "") lab.title = shortTitle;
    const labStep = {
      title: theTitle,
      shortTitle: shortTitle,
      contentMd: contents.body,
      route: `${getRoute(lr)}/${shortTitle}`,
      id: shortTitle,
      type: "step",
    };
    lab.los.push(labStep);
  });
  lab.img = getLabImage(lr);
  lab.imgFile = `img/${getLabImageFile(lr)}`;
  if (!lab.img) {
    lab.img = getImage(lr);
    lab.imgFile = getImageFile(lr);
    lab.title = title;
    lab.pdf = getPdf(lr);
    lab.pdfFile = getPdfFile(lr);
  }
  return lo;
}

function buildNotebook(lo: Lo, lr: LearningResource) {
  const notebook = lo as Notebook;
  const ipynbFiles = getFilesWithType(lr, "ipynb");
  if (ipynbFiles.length === 0) return;

  const ipynbContent = readWholeFile(ipynbFiles[0]);
  const nb = JSON.parse(ipynbContent);

  notebook.kernelLanguage = nb.metadata?.kernelspec?.language || nb.metadata?.language_info?.name || "python";
  notebook.kernelName = nb.metadata?.kernelspec?.display_name || notebook.kernelLanguage;

  notebook.cells = (nb.cells || []).map((cell: any, index: number): NotebookCell => {
    const source = Array.isArray(cell.source) ? cell.source.join("") : (cell.source || "");
    const outputs: NotebookOutput[] = (cell.outputs || []).map((output: any): NotebookOutput => {
      const result: NotebookOutput = {
        outputType: output.output_type as NotebookOutput["outputType"],
      };
      if (output.name) result.name = output.name;
      if (output.execution_count != null) result.executionCount = output.execution_count;
      if (output.text) {
        result.text = Array.isArray(output.text) ? output.text.join("") : output.text;
      }
      if (output.traceback) {
        result.traceback = output.traceback;
      }
      if (output.data) {
        const data: Record<string, string> = {};
        for (const [mime, content] of Object.entries(output.data)) {
          const value = Array.isArray(content) ? (content as string[]).join("") : (content as string);
          data[mime] = value;
        }
        result.data = data;
      }
      return result;
    });

    return {
      cellType: cell.cell_type as NotebookCell["cellType"],
      source,
      outputs,
      executionCount: cell.execution_count ?? null,
      metadata: cell.metadata || {},
      id: cell.id || `cell-${index}`,
    };
  });

  notebook.img = getLabImage(lr);
  notebook.imgFile = `img/${getLabImageFile(lr)}`;
  if (!notebook.img) {
    notebook.img = getImage(lr);
    notebook.imgFile = getImageFile(lr);
  }
}

function buildWhiteboard(lo: Lo, lr: LearningResource) {
  const whiteboard = lo as Whiteboard;
  const excalidrawFiles = getFilesWithType(lr, "excalidraw");
  if (excalidrawFiles.length > 0) {
    whiteboard.excalidrawFile = excalidrawFiles[0].substring(excalidrawFiles[0].lastIndexOf("/") + 1);
    whiteboard.excalidraw = `https://{{COURSEURL}}${excalidrawFiles[0].replace(lr.courseRoot, "")}`;
  }
}

/**
 * A `scorm-*` folder holds a third-party package rather than Tutors content, so its
 * shape is discovered from its own imsmanifest.xml instead of from naming conventions.
 */
function buildScormLo(lo: Lo, lr: LearningResource) {
  const scorm = lo as Scorm;
  let source;
  try {
    source = readScormPackage(lr.files);
  } catch (error) {
    console.log(`Tutors could not read the SCORM package in ${lr.route}: ${(error as Error).message}`);
    return;
  }
  if (!source) {
    console.log(`No SCORM package found in ${lr.route}. Expected an imsmanifest.xml, or a .zip containing one.`);
    return;
  }
  scorm.scormVersion = source.info.version;
  scorm.scormFile = source.info.launchFile;
  scorm.scorm = `https://{{COURSEURL}}${lr.route.replace(lr.courseRoot, "")}/${SCORM_CONTENT_FOLDER}/${source.info.launchFile}`;
  // Vendor packages usually name themselves; the folder's .md only has to override that.
  if (!scorm.title && source.info.title) {
    scorm.title = source.info.title;
  }
  const masteryScore = Number(lo.frontMatter?.masteryScore);
  if (!isNaN(masteryScore)) {
    scorm.masteryScore = masteryScore;
  }
}

function buildSimpleLo(lo: Lo, lr: LearningResource): Lo {
  switch (lo.type) {
    case "scorm":
      buildScormLo(lo, lr);
      break;
    case "lab":
      buildLab(lo, lr);
      break;
    case "notebook":
      buildNotebook(lo, lr);
      break;
    case "whiteboard":
      buildWhiteboard(lo, lr);
      break;
    case "talk":
      buildTalk(lo, lr);
      break;
    case "tutorial":
      buildTutorial(lo, lr);
      break;
    case "paneltalk":
      buildTalk(lo, lr);
      break;
    case "panelvideo":
      buildPanelvideo(lo);
      break;
    case "web":
      buildWeb(lo, lr);
      break;
    case "podcast":
      buildPodcast(lo, lr);
      break;
    case "github":
      buildGithub(lo, lr);
      break;
    case "archive":
      buildArchive(lo, lr);
      break;
    default:
  }
  return lo;
}

function buildUnit(lo: Lo) {
  lo.route = lo.route.substring(0, lo.route.lastIndexOf("/")) + "/";
  lo.route = lo.route.replace("/unit", "/topic");
}

function buildSide(lo: Lo) {
  lo.route = lo.route.substring(0, lo.route.lastIndexOf("/")) + "/";
  lo.route = lo.route.replace("/side", "/topic");
}

function buildCompositeLo(lo: Lo, lr: LearningResource, level: number): Lo {
  const compositeLo = lo as Composite;
  compositeLo.los = [];
  switch (compositeLo.type) {
    case "unit":
      buildUnit(compositeLo);
      break;
    case "side":
      buildSide(compositeLo);
      break;
    default:
  }
  // A folder of no kind inside a topic or unit is not content (Rule 0268). It stays in the resource
  // tree so its files are still copied as assets.
  lr.lrs.filter(namesItsKind).forEach((lr) => {
    const subLo = buildLo(lr, level + 1);
    if (subLo.type !== "unknown") compositeLo.los.push(subLo);
  });
  compositeLo.los.sort((a: Lo, b: Lo) => {
    const aOrder = preOrder.get(a.type) ?? Number.MAX_SAFE_INTEGER;
    const bOrder = preOrder.get(b.type) ?? Number.MAX_SAFE_INTEGER;
    return aOrder - bOrder;
  });
  return lo;
}

function buildDefaultLo(lr: LearningResource, keyFileName: string = ""): Lo {
  const [title, summary, contentMd, frontMatter] = getMarkdown(lr, keyFileName);
  const videoids = readVideoIds(lr);
  const lo: Lo = {
    route: getRoute(lr),
    type: lr.type,
    title: title,
    summary: summary,
    contentMd: contentMd,
    frontMatter: frontMatter,
    id: getId(lr),
    img: getImage(lr),
    imgFile: getImageFile(lr),
    video: getVideo(lr, videoids.videoid),
    videoids: videoids,
    hide: false,
    authLevel: 0,
  };
  return lo;
}

function buildLo(
  lr: LearningResource,
  level: number,
  keyFileName: string = "",
): Lo {
  let lo = buildDefaultLo(lr, keyFileName);
  if (!silentGlobal) process.stdout.write(`${"-".repeat(level * 2)}: ${lo.id} : ${lo.title}\n`);
  if (isCompositeLo(lo)) {
    lo = buildCompositeLo(lo, lr, level);
  } else {
    lo = buildSimpleLo(lo, lr);
  }
  return lo;
}

export function buildCourse(lr: LearningResource, silent: boolean = false): Course {
  silentGlobal = silent;
  const course = buildLo(lr, 0, "course.md") as Course;
  course.type = "course";
  course.route = "/";
  const propertiesFile = getFileWithName(lr, "properties.yaml");
  if (propertiesFile) {
    course.properties = readYamlFile(propertiesFile);
    const ignoreList = course.properties?.ignore;
    if (ignoreList) {
      const los = course.los.filter((lo) => ignoreList.indexOf(lo.id) >= 0);
      los.forEach((lo) => {
        if ("type" in lo) lo.hide = true;
      });
    }
  }
  const calendarFile = getFileWithName(lr, "calendar.yaml");
  if (calendarFile) {
    course.calendar = readYamlFile(calendarFile);
  }

  const enrollmentFile = getFileWithName(lr, "enrollment.yaml");
  if (enrollmentFile) {
    course.enrollment = readYamlFile(enrollmentFile);
  }

  return course;
}
