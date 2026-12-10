<script lang="ts">
  /**
   * What a lecturer sees on a playground: the work handed in for it.
   *
   * Read-only by design. A lecturer can look at a student's workspace and run nothing: the
   * point is to see what the student wrote and what it printed when they ran it. Watching
   * refreshes the list every few seconds, so students sharing live show up as they type.
   * The reader's server answers only the course's educators (403 for anyone else).
   */
  import { browser } from "$app/env";
  import { onDestroy, onMount } from "svelte";
  import Iconify from "@iconify/svelte";
  import { t } from "@tutors/i18n";
  import { dataApi, type PlaygroundSnapshot } from "@tutors/data-api";
  import type { Playground } from "@tutors/tutors-model-lib";
  import { languageForPath } from "@tutors/code-runtime";
  import CodeEditor from "../code/CodeEditor.svelte";

  interface Props {
    lo: Playground;
  }
  let { lo }: Props = $props();

  const WATCH_INTERVAL_MS = 5000;

  const courseId = $derived(lo.parentCourse?.courseId ?? "unknown");

  let snapshots = $state<PlaygroundSnapshot[]>([]);
  let loading = $state(true);
  let failed = $state(false);
  let openStudent = $state("");
  let openPath = $state("");
  let watching = $state(false);
  let timer: ReturnType<typeof setInterval> | undefined;

  const opened = $derived(snapshots.find((snapshot) => snapshot.studentId === openStudent) ?? null);

  function open(snapshot: PlaygroundSnapshot) {
    openStudent = openStudent === snapshot.studentId ? "" : snapshot.studentId;
    openPath = snapshot.entry;
  }

  async function refresh() {
    const answer = await dataApi.listPlaygroundSnapshots(courseId, lo.route);
    failed = answer === null;
    snapshots = answer?.snapshots ?? [];
    loading = false;
  }

  function toggleWatch() {
    watching = !watching;
    clearInterval(timer);
    if (watching) timer = setInterval(() => void refresh(), WATCH_INTERVAL_MS);
  }

  onMount(() => {
    if (browser) void refresh();
  });

  onDestroy(() => clearInterval(timer));
</script>

<div class="ui-actions submissions-row">
  <span class="ui-section-title">{t("playground.submissions")}</span>
  <button class="ui-button" onclick={refresh}>{t("playground.refresh")}</button>
  <label class="submissions-watch">
    <input type="checkbox" checked={watching} onchange={toggleWatch} />
    {t("playground.watchLive")}
  </label>
  <span class="submissions-spacer"></span>
  <span class="ui-muted" role="status">{loading ? "…" : snapshots.length}</span>
</div>

{#if failed}
  <p class="ui-muted">{t("playground.submissionsUnavailable")}</p>
{:else if !loading && snapshots.length === 0}
  <p class="ui-muted">{t("playground.noSubmissions")}</p>
{/if}

<ul class="submissions">
  {#each snapshots as snapshot (snapshot.studentId)}
    <li>
      <button class="submission" aria-expanded={openStudent === snapshot.studentId} onclick={() => open(snapshot)}>
        {#if snapshot.live}
          <Iconify icon="fluent:record-24-filled" width="14" />
        {:else}
          <Iconify icon={snapshot.lastOk === null ? "fluent:document-24-regular" : snapshot.lastOk ? "fluent:checkmark-circle-24-filled" : "fluent:dismiss-circle-24-filled"} width="14" />
        {/if}
        <strong>{snapshot.studentName}</strong>
        <span class="ui-muted">{snapshot.live ? t("playground.liveNow") : new Date(snapshot.updatedAt).toLocaleString()}</span>
      </button>
    </li>
  {/each}
</ul>

{#if opened}
  <div class="submission-open">
    <div class="submission-files">
      <strong>{opened.studentName}</strong>
      {#each opened.files as file (file.path)}
        <button class="ui-button" aria-pressed={file.path === openPath} onclick={() => (openPath = file.path)}>{file.path}</button>
      {/each}
    </div>
    {#key `${openStudent}:${openPath}:${opened.updatedAt}`}
      <CodeEditor value={opened.files.find((file) => file.path === openPath)?.content ?? ""} language={languageForPath(openPath, lo.runtime)} readOnly minHeight="12rem" />
    {/key}
    {#if opened.lastOutput}
      <pre>{opened.lastOutput}</pre>
    {/if}
  </div>
{/if}

<style>
  .submissions-row { flex-wrap: wrap; align-items: center; }
  .submissions-watch { display: inline-flex; align-items: center; gap: var(--space-2, 0.5rem); min-height: 44px; font-size: 0.875rem; }
  .submissions-spacer { flex: 1; }
  .submissions { list-style: none; margin: var(--space-2, 0.5rem) 0 0; padding: 0; }
  .submission { display: flex; width: 100%; align-items: center; gap: var(--space-2, 0.5rem); min-height: 44px; padding: 0 var(--space-2, 0.5rem); background: none; border: 0; border-radius: 0.375rem; color: var(--ui-ink); font: inherit; text-align: left; cursor: pointer; }
  .submission:hover { background: var(--ui-selected); }
  .submission-open { margin-top: var(--space-2, 0.5rem); border: 1px solid var(--ui-border); border-radius: 0.375rem; overflow: hidden; }
  .submission-files { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1, 0.25rem); padding: var(--space-2, 0.5rem); border-bottom: 1px solid var(--ui-border); }
  .submission-open pre { max-height: 10rem; overflow: auto; margin: 0; padding: var(--space-2, 0.5rem) var(--space-3); border-top: 1px solid var(--ui-border); font-family: var(--font-mono, monospace); font-size: 0.8125rem; white-space: pre-wrap; }
</style>
