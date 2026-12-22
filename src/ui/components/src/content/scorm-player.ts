/**
 * Where an imported SCORM package plays: the player page the generator writes beside the package on the course
 * host (src/course/generator/src/scorm/player.ts), worked out from the package's launch URL. Only http(s) URLs with a
 * `/package/` folder qualify; anything else has no player.
 */
export function scormPlayerUrl(launchUrl: string | undefined): string | null {
  if (!launchUrl) return null;
  let url: URL;
  try {
    url = new URL(launchUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const at = url.pathname.indexOf("/package/");
  if (at <= 0) return null;
  return `${url.origin}${url.pathname.slice(0, at)}/play.html`;
}
