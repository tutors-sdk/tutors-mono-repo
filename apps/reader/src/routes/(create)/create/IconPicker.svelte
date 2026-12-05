<script lang="ts">
  import Icon from "@iconify/svelte";
  import { findIcons, iconWords, STARTER_WORDS } from "@tutors/tutors-create/starter";

  /** The chosen Iconify name, or "" for the usual icon of the card's kind. */
  let { icon = $bindable(), usual, label }: { icon: string; usual: string; label: string } = $props();

  let open = $state(false);
  let words = $state("");
  const found = $derived(findIcons(words));
  const choose = (name: string) => {
    icon = name;
    open = false;
  };
</script>

<div class="icon-picker">
  <button type="button" class="ui-button" aria-expanded={open} aria-label="{label}: {iconWords(icon || usual).join(' ')}" onclick={() => (open = !open)}>
    <Icon icon={icon || usual} width="24" height="24" />
    <span>{STARTER_WORDS.icon.choose}</span>
  </button>
  {#if open}
    <div class="ui-panel icon-panel">
      <label class="ui-label" for="icon-search-{label}">{STARTER_WORDS.icon.search}</label>
      <input id="icon-search-{label}" class="input w-full" type="search" bind:value={words} />
      {#if found.length === 0}
        <p class="ui-muted">{STARTER_WORDS.icon.none}</p>
      {:else}
        <div class="icon-grid" role="listbox" aria-label={label}>
          {#each found as name (name)}
            <button type="button" role="option" aria-selected={name === icon} title={iconWords(name).join(" ")} onclick={() => choose(name)}>
              <Icon icon={name} width="28" height="28" />
            </button>
          {/each}
        </div>
      {/if}
      {#if icon !== ""}
        <button type="button" class="ui-button" onclick={() => choose("")}>{STARTER_WORDS.icon.usual}</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .icon-picker { display: grid; gap: var(--space-2); justify-items: start; }
  .icon-panel { display: grid; gap: var(--space-2); width: 100%; }
  .icon-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(2.75rem, 1fr)); gap: var(--space-1); max-height: 14rem; overflow: auto; }
  .icon-grid button { display: grid; place-items: center; padding: var(--space-1); border: 1px solid transparent; border-radius: var(--radius-2, .375rem); }
  .icon-grid button[aria-selected="true"] { border-color: var(--ui-brand); background: var(--ui-selected); }
</style>
