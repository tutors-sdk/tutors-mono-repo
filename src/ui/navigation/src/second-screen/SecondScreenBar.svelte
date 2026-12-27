<script lang="ts">
  import { currentCourse, currentLo } from "@tutors/runes";
  import { secondScreen } from "@tutors/community";
  import { t } from "@tutors/i18n";
  import Icon from "@tutors/ui-primitives/components/Icon.svelte";
  import SecondScreenList from "./SecondScreenList.svelte";

  let list: HTMLDetailsElement | undefined = $state();
  // The lab being followed, or what is on screen before there is one: its topic has the same list.
  const lab = $derived(currentCourse.value?.loIndex?.get(secondScreen.lab.value) ?? currentLo.value);

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key !== "Escape" || !list?.open) return;
    list.open = false;
    list.querySelector("summary")?.focus();
  }
</script>

<div class="second-screen-bar" role="toolbar" tabindex="-1" aria-label={t("secondScreen.bar")} onkeydown={closeOnEscape}>
  <strong>{currentLo.value?.title ?? ""}</strong>
  <button class="ui-button" aria-pressed={secondScreen.pinned.value} onclick={() => secondScreen.setPinned(!secondScreen.pinned.value)}>
    <Icon icon="lucide:pin" height="18" />{t("secondScreen.pin")}
  </button>
  {#if lab && lab.type !== "course"}
    <details bind:this={list}>
      <summary class="ui-button">{t("secondScreen.choose")}<Icon icon="lucide:chevron-down" height="18" /></summary>
      <div class="choices ui-panel"><SecondScreenList {lab} onchoose={() => { if (list) list.open = false; }} /></div>
    </details>
  {/if}
</div>

<style>
  .second-screen-bar { position: sticky; top: 0; z-index: 20; display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-bottom: var(--space-4); padding: var(--space-2) var(--space-6); background: var(--ui-surface); border-bottom: 1px solid var(--ui-border); }
  strong { flex: 1; min-width: 0; font-weight: var(--weight-semibold); overflow-wrap: anywhere; }
  button[aria-pressed="true"] { color: var(--ui-brand); border-color: var(--ui-brand); background: var(--ui-selected); }
  details { position: relative; }
  summary { cursor: pointer; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  .choices { position: absolute; right: 0; top: calc(100% + var(--space-1)); width: min(24rem, 80vw); max-height: 60vh; overflow-y: auto; padding: var(--space-2); }
</style>
