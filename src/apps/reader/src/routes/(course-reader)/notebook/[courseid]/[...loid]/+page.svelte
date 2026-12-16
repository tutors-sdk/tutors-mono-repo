<script lang="ts">
  import type { PageData } from "./$types";
  import Context from "@tutors/ui-components/structure/Context.svelte";
  import Notebook from "@tutors/ui-components/content/notebook/Notebook.svelte";

  interface Props {
    data: PageData;
  }
  let { data }: Props = $props();
</script>

<Context lo={data.notebook.notebook}>
  {#key data.notebook.url}<Notebook notebook={data.notebook} />{/key}
</Context>
