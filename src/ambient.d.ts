// What the libraries under src/ read from the app that hosts them. Each app declares the same in its own app.d.ts and
// SvelteKit generates $app/env/public per app; this file gives `tsc -p src` the same view.
declare namespace App {
  interface Locals {
    actor: import("./platform/identity/src/index.ts").Actor | null;
  }
}
