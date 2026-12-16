<script lang="ts">
  import Composite from "@tutors/ui-components/structure/Composite.svelte";
  import type { PageData } from "./$types";

  interface Props {
    data: PageData;
  }
  let { data }: Props = $props();
</script>

<Composite composite={data.course} />
