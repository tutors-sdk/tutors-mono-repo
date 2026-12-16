<script lang="ts">
  /**
   * A playground: an editable workspace with a Run button, running in the browser.
   *
   * Nothing here needs an account. The code executes in a sandboxed frame on the student's
   * own machine, the work is kept in their own browser, and a link can carry a whole
   * workspace to someone else without either of them signing in. Signing in adds one thing
   * — the ability to hand a snapshot to a lecturer — and takes nothing away.
   */
  import { browser } from "$app/env";
  import { onDestroy, onMount } from "svelte";
  import Iconify from "@iconify/svelte";
  import { t } from "@tutors/i18n";
  import type { Playground } from "@tutors/tutors-model-lib";
  import {
    Kernel,
    decodeShareLink,
    encodeShareLink,
    indexedDbStore,
    isReadOnly,
    languageForPath,
    memoryStore,
    mergeWorkspace,
    runtimeFileExtension,
    runtimeLabel,
    type ExecutionPhase,
    type RuntimeEvent,
    type RuntimeFile,
    type WorkspaceStore
  } from "@tutors/code-runtime";
  import CodeEditor from "../code/CodeEditor.svelte";
  import PlaygroundSnapshot from "./PlaygroundSnapshot.svelte";

  interface Props {
    lo: Playground;
  }
  let { lo }: Props = $props();

  const courseId = $derived(lo.parentCourse?.courseId ?? "unknown");
  const loId = $derived(lo.route);
  const authored = $derived(lo.files ?? []);

  let files = $state<RuntimeFile[]>([]);
  let activePath = $state("");
  let output = $state("");
  let hasRun = $state(false);
  let running = $state(false);
  let phase = $state<ExecutionPhase>("idle");
  let statusDetail = $state("");
  let lastOk = $state<boolean | null>(null);
  let saveNotice = $state("");
  let shareNotice = $state("");
  let shared = $state(false);
  let newFileName = $state("");
  let addingFile = $state(false);

  let kernel: Kernel | undefined;
  let store: WorkspaceStore = memoryStore();
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  const activeFile = $derived(files.find((file) => file.path === activePath));
  const activeReadOnly = $derived(shared ? false : isReadOnly(lo, activePath));
  const authoredPaths = $derived(new Set(authored.map((file) => file.path)));

  function handleEvent(event: RuntimeEvent) {
    if (event.type === "status") {
      phase = event.phase;
      statusDetail = event.detail ?? "";
    }
    if (event.type === "stream") output += event.text;
    if (event.type === "result" && event.value) output += `${event.value}\n`;
    if (event.type === "error" && event.message) output += `${event.message}\n`;
  }

  async function run(mode: "script" | "test") {
    if (!kernel || running) return;
    running = true;
    hasRun = true;
    lastOk = null;
    output = "";

    // The test file is appended rather than merged in: it is the lecturer's, it is not in
    // the student's workspace, and the engines take the last file as the one to check.
    const payload = mode === "test" && lo.tests ? [...files, { path: lo.tests.path, content: lo.tests.content }] : files;
    const result = await kernel.execute({ runtime: lo.runtime, mode, files: payload, entry: lo.entry, packages: lo.packages });

    running = false;
    lastOk = result.ok;
  }

  function stop() {
    kernel?.stop();
    running = false;
  }

  function scheduleSave() {
    if (shared) return;
    saveNotice = t("playground.saving");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      await store.save({ courseId, loId, files: $state.snapshot(files) as RuntimeFile[], entry: lo.entry, updatedAt: new Date().toISOString() });
      saveNotice = t("playground.saved");
    }, 800);
  }

  function edit(path: string, content: string) {
    const file = files.find((candidate) => candidate.path === path);
    if (!file || file.content === content) return;
    file.content = content;
    scheduleSave();
  }

  async function reset() {
    if (!confirm(t("playground.resetConfirm"))) return;
    files = authored.map((file) => ({ path: file.path, content: file.content }));
    activePath = files[0]?.path ?? "";
    output = "";
    hasRun = false;
    lastOk = null;
    await store.remove(courseId, loId);
    saveNotice = "";
  }

  async function share() {
    const encoded = await encodeShareLink($state.snapshot(files) as RuntimeFile[], lo.entry);
    // The fragment, so the code never leaves the browser on its way to being shared.
    const url = `${location.origin}${location.pathname}#w=${encoded}`;
    history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url);
      shareNotice = t("playground.shareCopied");
    } catch {
      shareNotice = t("playground.shareReady");
    }
    setTimeout(() => (shareNotice = ""), 4000);
  }

  function addFile() {
    const trimmed = newFileName.trim();
    addingFile = false;
    newFileName = "";
    if (!trimmed || files.some((file) => file.path === trimmed)) return;
    const path = trimmed.includes(".") ? trimmed : `${trimmed}.${runtimeFileExtension(lo.runtime)}`;
    files.push({ path, content: "" });
    activePath = path;
    scheduleSave();
  }

  function deleteFile(path: string) {
    files = files.filter((file) => file.path !== path);
    if (activePath === path) activePath = files[0]?.path ?? "";
    scheduleSave();
  }

  onMount(async () => {
    if (!browser) return;

    // A shared link is a visitor's copy of someone else's work: it is not merged with the
    // exercise, and it is not written over whatever this browser had saved for this page.
    const fragment = location.hash.startsWith("#w=") ? location.hash.slice(3) : "";
    const link = fragment ? await decodeShareLink(fragment) : null;

    if (link) {
      shared = true;
      files = link.files;
    } else {
      store = indexedDbStore();
      files = mergeWorkspace(lo, await store.load(courseId, loId));
    }
    activePath = files.find((file) => file.path === lo.entry)?.path ?? files[0]?.path ?? "";

    kernel = new Kernel({ runtime: lo.runtime, onEvent: handleEvent });
    // Bring the frame up now so the engine is downloading while the exercise is being read.
    void kernel.start();
  });

  onDestroy(() => {
    clearTimeout(saveTimer);
    kernel?.dispose();
  });
</script>

<div class="playground" aria-busy={running}>
  <div class="playground-bar ui-actions">
    <button class="ui-button ui-button-primary" onclick={() => run("script")} disabled={running}>
      <Iconify icon={running ? "svg-spinners:180-ring" : "fluent:play-24-filled"} width="16" />
      {running ? t("playground.running") : t("playground.run")}
    </button>

    {#if running}
      <button class="ui-button" onclick={stop}>
        <Iconify icon="fluent:stop-24-filled" width="16" />
        {t("playground.stop")}
      </button>
    {/if}

    {#if lo.tests}
      <button class="ui-button" onclick={() => run("test")} disabled={running}>
        <Iconify icon="fluent:checkmark-circle-24-regular" width="16" />
        {t("playground.runTests")}
      </button>
    {/if}

    <button class="ui-button" onclick={reset}>{t("playground.reset")}</button>
    <button class="ui-button" onclick={share}>
      <Iconify icon="fluent:share-24-regular" width="16" />
      {t("playground.share")}
    </button>

    <span class="playground-spacer"></span>

    <span class="ui-muted playground-note" aria-live="polite">
      {#if statusDetail && running}
        {statusDetail}
      {:else if shareNotice}
        {shareNotice}
      {:else if shared}
        {t("playground.sharedNotice")}
      {:else}
        {saveNotice}
      {/if}
    </span>
    <span class="ui-label playground-runtime">{runtimeLabel(lo.runtime)}</span>
  </div>

  <div class="playground-tabs" role="tablist" aria-label={t("playground.files")}>
    {#each files as file (file.path)}
      <span class="playground-tab" class:selected={file.path === activePath}>
        <button role="tab" aria-selected={file.path === activePath} onclick={() => (activePath = file.path)}>
          {file.path}
          {#if isReadOnly(lo, file.path)}<Iconify icon="fluent:lock-closed-16-regular" width="12" />{/if}
        </button>
        {#if !authoredPaths.has(file.path)}
          <button class="playground-delete" onclick={() => deleteFile(file.path)} aria-label={t("playground.deleteFile")}>×</button>
        {/if}
      </span>
    {/each}

    {#if addingFile}
      <!-- svelte-ignore a11y_autofocus -->
      <input
        class="playground-new-file"
        bind:value={newFileName}
        aria-label={t("playground.newFile")}
        placeholder={`notes.${runtimeFileExtension(lo.runtime)}`}
        autofocus
        onblur={addFile}
        onkeydown={(event) => {
          if (event.key === "Enter") addFile();
          if (event.key === "Escape") {
            addingFile = false;
            newFileName = "";
          }
        }}
      />
    {:else}
      <button class="playground-add" onclick={() => (addingFile = true)} aria-label={t("playground.newFile")} title={t("playground.newFile")}>+</button>
    {/if}
  </div>

  {#if activeFile}
    {#key activePath}
      <CodeEditor
        value={activeFile.content}
        language={languageForPath(activePath, lo.runtime)}
        readOnly={activeReadOnly}
        minHeight="18rem"
        onChange={(value) => edit(activePath, value)}
        onRun={() => run("script")}
      />
    {/key}
  {/if}

  <div class="playground-output">
    <div class="playground-output-head">
      <span class="ui-eyebrow">{t("playground.output")}</span>
      {#if lastOk !== null && !running}
        <span class:ok={lastOk} class:failed={!lastOk}>{lastOk ? t("playground.ok") : t("playground.failed")}</span>
      {/if}
      <span class="playground-spacer"></span>
      {#if output}
        <button class="ui-button" onclick={() => (output = "")}>{t("playground.clear")}</button>
      {/if}
    </div>
    <pre aria-live="polite">{output || (hasRun && !running ? "" : t("playground.noOutput"))}</pre>
  </div>

  {#if !shared}
    <PlaygroundSnapshot {lo} {files} {output} {lastOk} />
  {/if}
</div>

<style>
  .playground { border: 1px solid var(--ui-border); border-radius: var(--radius-2, 0.5rem); overflow: hidden; background: var(--ui-surface); }
  .playground-bar { flex-wrap: wrap; align-items: center; padding: var(--space-3); border-bottom: 1px solid var(--ui-border); }
  .playground-spacer { flex: 1; }
  .playground-note { font-size: 0.8125rem; }
  .playground-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1, 0.25rem); padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem); border-bottom: 1px solid var(--ui-border); }
  .playground-tab { display: inline-flex; align-items: center; border-radius: 0.375rem; }
  .playground-tab button { min-height: 44px; padding: 0 var(--space-2, 0.5rem); font: inherit; font-size: 0.8125rem; background: none; border: 0; color: var(--ui-ink); cursor: pointer; }
  .playground-tab.selected { background: var(--ui-selected); font-weight: 600; }
  .playground-delete, .playground-add { min-width: 44px; min-height: 44px; background: none; border: 0; color: var(--ui-muted); cursor: pointer; }
  .playground-new-file { min-height: 44px; width: 10rem; padding: 0 var(--space-2, 0.5rem); border: 1px solid var(--ui-control-border, var(--ui-border)); border-radius: 0.375rem; font-size: 0.8125rem; }
  .playground-output { padding: var(--space-3); border-top: 1px solid var(--ui-border); }
  .playground-output-head { display: flex; align-items: center; gap: var(--space-2, 0.5rem); margin-bottom: var(--space-1, 0.25rem); }
  .playground-output pre { max-height: 18rem; overflow: auto; font-family: var(--font-mono, monospace); font-size: 0.875rem; white-space: pre-wrap; margin: 0; }
  .ok { color: var(--ui-success, inherit); font-weight: 600; }
  .failed { color: var(--ui-danger, inherit); font-weight: 600; }
</style>
