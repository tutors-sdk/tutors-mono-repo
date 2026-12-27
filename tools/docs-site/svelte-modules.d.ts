// TypeDoc reads the TypeScript only; tools/scripts/docs-site/components.ts documents the .svelte files.
declare module "*.svelte" {
  import type { Component } from "svelte";
  const component: Component;
  export default component;
}
