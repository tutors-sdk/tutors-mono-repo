<script lang="ts">
  import type { PageData } from "./$types";
  import { t } from "@tutors/i18n";
  import SecondScreenList from "@tutors/ui-navigators/second-screen/SecondScreenList.svelte";

  let { data }: { data: PageData } = $props();
</script>

<div class="reader-content">
  <section class="ui-panel">
    <h1 class="ui-section-title mb-4">{t("secondScreen.listTitle")}</h1>
    <SecondScreenList lab={data.lo} />
  </section>
</div>
