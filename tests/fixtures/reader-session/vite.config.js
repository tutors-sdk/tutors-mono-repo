import { fileURLToPath } from "node:url";
import { createViteConfig } from "../../../src/platform/app-config/src/vite.js";

export default createViteConfig(import.meta.url, {}, {
  env: { dir: fileURLToPath(new URL("../../../", import.meta.url)) },
  files: {
    hooks: { server: fileURLToPath(new URL("../../../src/apps/reader/src/hooks.server", import.meta.url)) }
  }
});
