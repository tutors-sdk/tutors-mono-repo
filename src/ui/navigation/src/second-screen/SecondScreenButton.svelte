<script lang="ts">
  import { page } from "$app/state";
  import type { Lo } from "@tutors/tutors-model-lib";
  import type { LiveLab } from "@tutors/course/course";
  import { secondScreen } from "@tutors/community";
  import { t } from "@tutors/i18n";
  import Icon from "@tutors/ui-primitives/components/Icon.svelte";
  import { besideLab } from "./beside-lab";

  let { lo }: { lo: Lo } = $props();
  const lab = $derived((page.data as { lab?: LiveLab }).lab);
  const sendable = $derived(["talk", "paneltalk", "note"].includes(lo.type) || page.url.pathname.startsWith("/video/"));

  function open() {
    if (!lab) {
      secondScreen.open(page.url.pathname + page.url.search);
      return;
    }
    const { besideStep, beside, list } = besideLab(lab);
    secondScreen.open(besideStep ?? beside ?? list);
  }
</script>

{#if lab || sendable}
  <!-- Out of the way where there is no room for a second window: phones and small tablets. -->
  <div class="second-screen">
    <button class="ui-button" onclick={open}><Icon icon="lucide:monitor-up" height="18" />{t("secondScreen.open")}</button>
    {#if secondScreen.blocked.value}
      <p role="alert">{t("secondScreen.blocked")} <a href={secondScreen.blocked.value} target="_blank">{t("secondScreen.openInTab")}</a></p>
    {/if}
  </div>
{/if}

<style>
  .second-screen { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-2) var(--space-4); margin-left: auto; }
  p { font-size: var(--font-label); }
  a { color: var(--ui-brand); text-decoration: underline; }
  @media (max-width: 1023px) { .second-screen { display: none; } }
</style>
