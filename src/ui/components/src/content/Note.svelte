<script lang="ts">
  import { currentCodeTheme } from "@tutors/course/markdown";
  import { mermaidify } from "@tutors/course/markdown";
  import { copyCode } from "@tutors/course/markdown";
  import type { Lo } from "@tutors/tutors-model-lib";
  import { sanitizeHtml } from "@tutors/ui-primitives/utils/sanitize";
  import WidthToggle from "./WidthToggle.svelte";
  import { t } from "@tutors/i18n";

  interface Props {
    lo: Lo;
  }
  let { lo }: Props = $props();
  // A function, not $derived: a change of code style converts the note again in place, and the
  // keyed block below must read the new HTML when it re-renders.
  const content = () => (lo.contentHtml ?? "").replace(/<div class="table-of-contents">([\s\S]*?)<\/div>/g, (_, toc) => `<details class="table-of-contents ui-disclosure"><summary>${t("content.onThisPage")}</summary>${toc}</details>`);
</script>

<div class="reading-panel"><div class="reading-tools"><WidthToggle /></div><article class="prose dark:prose-invert max-w-none overflow-x-auto" use:mermaidify use:copyCode>
  {#key currentCodeTheme.value}
    {@html sanitizeHtml(content())}
  {/key}
</article></div>

<svelte:head>
  <link
    rel="stylesheet"
    href="https://cdn.jsdelivr.net/npm/katex@0.18.1/dist/katex.min.css"
  />
</svelte:head>

<style>
  .reading-tools { display: flex; justify-content: flex-end; }
</style>
