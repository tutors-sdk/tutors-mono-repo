<script lang="ts">
  import type { PageData } from "./$types";
  import Context from "@tutors/ui-components/structure/Context.svelte";
  import Video from "@tutors/ui-components/content/Video.svelte";

  interface Props {
    data: PageData;
  }
  let { data }: Props = $props();
</script>

<Context lo={data.lo}>
  <Video lo={data.lo} />
</Context>
