/**
 * Bundles what static/excalidraw-editor.html and static/excalidraw-viewer.html import (Excalidraw, React and the
 * Supabase client) into static/whiteboard-lib, so a whiteboard runs no script from another site. The reader's `dev`
 * and `build` scripts run it first; the folder is not committed. It does nothing when the folder is up to date.
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "src");
const packages = ["@excalidraw/excalidraw", "react", "react-dom", "@supabase/supabase-js"];

const reader = dirname(here);
const outDir = join(reader, "static/whiteboard-lib");
const stamp = join(outDir, "built-from.txt");

const hash = createHash("sha256").update(readFileSync(join(here, "build.js")));
for (const name of packages) hash.update(readFileSync(join(reader, "node_modules", name, "package.json")));
for (const file of readdirSync(source).sort()) hash.update(readFileSync(join(source, file)));
const current = hash.digest("hex");

if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== current) {
  await build({
    configFile: false,
    root: source,
    base: "/whiteboard-lib/",
    publicDir: false,
    logLevel: "error",
    define: { "process.env.NODE_ENV": '"production"', "process.env.IS_PREACT": '"false"' },
    build: {
      outDir,
      emptyOutDir: true,
      assetsInlineLimit: 0,
      modulePreload: false,
      rolldownOptions: {
        input: { editor: join(source, "editor.js"), viewer: join(source, "viewer.js") },
        preserveEntrySignatures: "strict",
        output: {
          entryFileNames: "[name].js",
          chunkFileNames: "chunks/[name]-[hash].js",
          assetFileNames: (asset) => (asset.names.some((name) => name.endsWith(".css")) ? "editor.css" : "assets/[name]-[hash][extname]")
        }
      }
    }
  });
  cpSync(join(reader, "node_modules/@excalidraw/excalidraw/dist/prod/fonts"), join(outDir, "fonts"), { recursive: true });
  writeFileSync(stamp, current);
}
