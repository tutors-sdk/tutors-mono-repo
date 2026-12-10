<script lang="ts">
  import GistsTable from "#lib/components/tables/GistsTable.svelte";
  import { page } from "$app/state";
  import { listenForSnippets, realtime } from "@tutors/community";
  import { readSnippets, type SnippetsResult } from "#lib/snippets-source.ts";

  const courseId = $derived((page.params.courseid ?? "").trim());
  let result = $state<SnippetsResult | null>(null);

  async function load(id: string) {
    result = await readSnippets(id);
  }

  // The ping names no one and carries no snippet, so on arrival the page reads the list again.
  $effect(() => {
    const id = courseId;
    if (!id) return;
    void load(id);
    return listenForSnippets(realtime, id, () => void load(id));
  });
</script>

<svelte:head>
  <title>Shared snippets</title>
  <meta name="description" content="Snippets students have shared, deleted after 48 hours" />
</svelte:head>

<section class="p-2 h-[calc(100vh-4rem)]">
  <div class="card p-4 h-full flex flex-col">
    {#if result === null}
      <p class="ui-muted">Loading snippets…</p>
    {:else if result.kind === "rows"}
      <div class="flex flex-col flex-1 min-h-0 overflow-auto">
        <GistsTable rows={result.rows} />
      </div>
    {:else}
      <div class="flex flex-col items-center justify-center flex-1 text-center gap-3">
        <h1 class="text-xl font-bold">Educators only</h1>
        {#if result.kind === "signed-out"}
          <p>Sign in to Tutors to see snippets shared with this course.</p>
          <a href={result.signInUrl} class="ui-button ui-button-primary">Sign in</a>
        {:else if result.kind === "not-educator"}
          <p>Your GitHub account is not listed as an educator of this course.</p>
        {:else}
          <p role="alert">{result.message}</p>
        {/if}
      </div>
    {/if}
  </div>
</section>
