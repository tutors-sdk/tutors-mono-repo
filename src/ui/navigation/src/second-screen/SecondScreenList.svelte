<script lang="ts">
  import { page } from "$app/state";
  import type { Lo } from "@tutors/tutors-model-lib";
  import { secondScreen } from "@tutors/community";
  import { t } from "@tutors/i18n";
  import Icon from "@tutors/ui-primitives/components/Icon.svelte";
  import { itemsBeside } from "./beside-lab";

  let { lab, onchoose }: { lab: Lo; onchoose?: () => void } = $props();
  const items = $derived(itemsBeside(lab));
  const here = $derived(page.url.pathname + page.url.search);

  function choose(route: string) {
    secondScreen.choose(route);
    onchoose?.();
  }
</script>

{#if items.length > 0}
  <ul>
    {#each items as item (item.route)}
      <li><a href={item.route} aria-current={here === item.route ? "page" : undefined} onclick={() => choose(item.route)}><Icon type={item.type} height="20" /><span>{item.title}</span></a></li>
    {/each}
  </ul>
{:else}
  <p class="ui-empty">{t("secondScreen.empty")}</p>
{/if}

<style>
  ul { display: grid; gap: var(--space-1); }
  a { display: flex; align-items: center; gap: var(--space-3); min-height: 44px; padding: var(--space-3); border-radius: var(--radius-control); color: var(--ui-ink); text-decoration: none; overflow-wrap: anywhere; }
  a:hover, a[aria-current] { background: var(--ui-selected); }
  a[aria-current] { box-shadow: inset 3px 0 var(--ui-brand); font-weight: var(--weight-semibold); }
  span { min-width: 0; }
</style>
