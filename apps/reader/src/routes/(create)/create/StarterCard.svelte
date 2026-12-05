<script lang="ts">
  import Icon from "@iconify/svelte";

  /** One card as Tutors shows it: its icon, its title and the line under it. */
  const { icon, title, summary = "", kind }: { icon: string; title: string; summary?: string; kind: string } = $props();
</script>

<article class="starter-card ui-panel" aria-label="{kind}: {title}">
  <Icon {icon} width="48" height="48" />
  <h3>{title}</h3>
  {#if summary.trim() !== ""}<p class="ui-muted">{summary}</p>{/if}
  <p class="kind">{kind}</p>
</article>

<style>
  .starter-card { display: grid; justify-items: center; gap: var(--space-1); text-align: center; min-height: 9rem; }
  h3 { font-weight: 600; }
  .kind { font-size: .75rem; text-transform: uppercase; letter-spacing: .04em; opacity: .7; }
</style>
