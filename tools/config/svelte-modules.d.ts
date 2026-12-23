// `tsc` has no Svelte compiler, so an `import X from "./X.svelte"` in a .ts file needs this declaration to resolve.
// Svelte shipped it until 5.57.2. svelte-check never uses it: it reads the real component.
declare module "*.svelte" {
  import type { SvelteComponent } from "svelte";
  import type { LegacyComponentType } from "svelte/legacy";
  const Comp: LegacyComponentType;
  type Comp = SvelteComponent;
  export default Comp;
}
