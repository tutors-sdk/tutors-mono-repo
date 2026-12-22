<script lang="ts">
  /**
   * The part of a playground that involves anyone else.
   *
   * Signed out, this is nothing at all: the exercise still runs, still saves and still
   * shares by link. Signed in, a student can hand their workspace to their lecturer, and
   * can choose, separately and revocably, to let that lecturer read along as they type:
   * while that is ticked, the workspace is handed in again at most every few seconds.
   * A lecturer sees the other side: what has been handed in for this exercise.
   *
   * Everything goes through the reader's own data API. The server takes the student from
   * the session and decides who teaches the course; nothing here can claim either.
   */
  import { browser } from "$app/env";
  import { onDestroy, onMount } from "svelte";
  import Iconify from "@iconify/svelte";
  import { t } from "@tutors/i18n";
  import { isEducator, tutorsId } from "@tutors/runes";
  import { dataApi } from "@tutors/data-api";
  import type { Playground } from "@tutors/tutors-model-lib";
  import type { RuntimeFile } from "@tutors/code-runtime";
  import PlaygroundSubmissions from "./PlaygroundSubmissions.svelte";

  interface Props {
    lo: Playground;
    files: RuntimeFile[];
    output?: string;
    lastOk?: boolean | null;
  }
  let { lo, files, output = "", lastOk = null }: Props = $props();

  /** The quickest a live share hands in again. */
  const LIVE_INTERVAL_MS = 5000;

  const courseId = $derived(lo.parentCourse?.courseId ?? "unknown");
  const signedIn = $derived(browser && !!tutorsId.value?.login);

  let handingIn = $state(false);
  let notice = $state("");
  let sharingLive = $state(false);
  let lastSent = 0;
  let pending: ReturnType<typeof setTimeout> | undefined;

  async function send(live: boolean): Promise<boolean> {
    const response = await dataApi.handInPlayground({
      courseId,
      loRoute: lo.route,
      runtime: lo.runtime,
      entry: lo.entry,
      files: $state.snapshot(files) as RuntimeFile[],
      lastOutput: output,
      lastOk,
      live
    });
    lastSent = Date.now();
    return response?.ok ?? false;
  }

  async function handIn() {
    handingIn = true;
    const ok = await send(sharingLive);
    handingIn = false;
    notice = ok ? `${t("playground.handedIn")} ${new Date().toLocaleTimeString()}` : t("playground.handInFailed");
  }

  function scheduleLive() {
    clearTimeout(pending);
    const wait = Math.max(0, LIVE_INTERVAL_MS - (Date.now() - lastSent));
    pending = setTimeout(() => void send(true), wait);
  }

  async function toggleLive() {
    sharingLive = !sharingLive;
    clearTimeout(pending);
    // Unticking hands in once more with live off, so the lecturer's list stops calling it live.
    const ok = await send(sharingLive);
    notice = ok ? (sharingLive ? t("playground.liveOn") : t("playground.liveOff")) : t("playground.handInFailed");
  }

  // While sharing, each change is handed in, no more often than LIVE_INTERVAL_MS.
  $effect(() => {
    void $state.snapshot(files);
    void output;
    if (sharingLive) scheduleLive();
  });

  onMount(() => {
    if (!signedIn || isEducator.value) return;
    void dataApi.getPlaygroundSnapshot(courseId, lo.route).then((answer) => {
      if (answer?.snapshot) notice = `${t("playground.handedIn")} ${new Date(answer.snapshot.updatedAt).toLocaleString()}`;
      if (answer?.snapshot?.live) sharingLive = true;
    });
  });

  onDestroy(() => {
    clearTimeout(pending);
    if (sharingLive) void send(false);
  });
</script>

{#if signedIn}
  <div class="playground-people">
    {#if isEducator.value}
      <PlaygroundSubmissions {lo} />
    {:else}
      <div class="ui-actions people-row">
        <button class="ui-button" onclick={handIn} disabled={handingIn}>
          <Iconify icon="fluent:send-24-regular" width="16" />
          {t("playground.handIn")}
        </button>

        <label class="people-live">
          <input type="checkbox" checked={sharingLive} onchange={toggleLive} />
          {t("playground.liveShare")}
        </label>

        <span class="people-spacer"></span>

        <span class="ui-muted people-note" role="status">{notice || t("playground.handInHint")}</span>
      </div>
    {/if}
  </div>
{/if}

<style>
  .playground-people { padding: var(--space-3); border-top: 1px solid var(--ui-border); }
  .people-row { flex-wrap: wrap; align-items: center; }
  .people-live { display: inline-flex; align-items: center; gap: var(--space-2, 0.5rem); min-height: 44px; font-size: 0.875rem; }
  .people-spacer { flex: 1; }
  .people-note { font-size: 0.8125rem; }
</style>
