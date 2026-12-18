// Paths here are the course author's own: the course folder and the output folder they name to the tutors CLI, which may
// be anywhere on their machine. Scripts in this repository that pass a path from their command line confine it first
// (tools/scripts/lib/confine.mjs).
import * as fs from "node:fs";
import path from "node:path";
import { copyFileToFolder, findLastMatchingString, getFileName, getFileType } from "../utils/file-utils.ts";
import { assetTypes, loTypes } from "@tutors/tutors-model-lib";
import type { LearningResource } from "../types/types.ts";

const loSignatures: string[] = [];
loTypes.forEach((type) => loSignatures.push(`/${type}`));

let root = "";

function getLoType(route: string): string {
  let lotype = findLastMatchingString(loSignatures, route, root);
  if (lotype === "book") {
    lotype = "lab";
  } else if (lotype === "") {
    lotype = "unknown";
  }
  return lotype;
}

/**
 * True when the folder's own name starts with a learning-object kind. getLoType reads the whole route,
 * so a folder of no kind takes the kind of its nearest typed ancestor; inside a composite that would
 * publish it as a learning object.
 */
export function namesItsKind(lr: LearningResource): boolean {
  return findLastMatchingString(loSignatures, lr.id, "") !== "unknown";
}

function build(dir: string): LearningResource {
  const tree: LearningResource = {
    courseRoot: root,
    route: dir,
    type: getLoType(dir),
    lrs: [],
    files: [],
    id: path.basename(dir),
  };
  const files = fs.readdirSync(dir).sort();
  if (files.length > 0) {
    for (const file of files) {
      const filePath = `${dir}/${file}`;
      const stat = fs.statSync(filePath);
      if (
        stat.isDirectory() &&
        !(file.startsWith(".") || file === "json" || file === "html")
      ) {
        tree.lrs.push(build(filePath));
      } else {
        tree.files.push(filePath);
      }
    }
  }
  return tree;
}

export function pruneTree(lr: LearningResource): void {
  lr.lrs = lr.lrs.filter((resource) => resource.type !== "unknown");
  lr.lrs.forEach((resource) => pruneTree(resource));
}

/** A course folder as Tutors reads it, before folders of no known kind are pruned. */
export type CourseTree = LearningResource;

/**
 * Reads a course folder into a tree without pruning: folders with no kind on their path stay in, typed
 * "unknown". A validator reads this tree to name what the generator would silently leave out.
 */
export function buildUnprunedTree(dir: string): CourseTree {
  root = dir;
  const mainLr = build(dir);
  mainLr.type = "course";
  return mainLr;
}

export function buildTree(dir: string): LearningResource {
  const mainLr = buildUnprunedTree(dir);
  pruneTree(mainLr);
  return mainLr;
}

export function copyAssetFiles(lr: LearningResource, dest: string): void {
  lr.files.forEach((file) => {
    if (assetTypes.includes(getFileType(file))) {
      const fileName = getFileName(file);
      const filePath = file.replace(lr.courseRoot, "");
      const destPath = `${dest}${filePath.replace(fileName, "")}`;
      copyFileToFolder(file, destPath);
    }
  });
  lr.lrs.forEach((lr) => copyAssetFiles(lr, dest));
}
