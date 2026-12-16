import config from "../package.json" with { type: "json" };

/** The line tutors-scorm prints after a build, naming the version in this package's own manifest. */
export const versionLine = `tutors-scorm: ${config.version}`;
