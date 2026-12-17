<script lang="ts">
  import type { PageData } from "./$types";
  import Context from "@tutors/ui-components/structure/Context.svelte";
  import Playground from "@tutors/ui-components/content/playground/Playground.svelte";

  interface Props {
    data: PageData;
  }
  let { data }: Props = $props();
</script>

<Context lo={data.lo}>
  <Playground lo={data.lo} />
</Context>
