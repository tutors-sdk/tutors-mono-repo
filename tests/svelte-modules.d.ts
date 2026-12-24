// Plain tsc cannot read a .svelte file (svelte-check does that for the apps), so a component a test mounts is typed
// as a component and nothing more.
declare module "*.svelte" {
  import type { Component } from "svelte";
  const component: Component<Record<string, unknown>>;
  export default component;
}
