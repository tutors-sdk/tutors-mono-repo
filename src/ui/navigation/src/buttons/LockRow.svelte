<script lang="ts">
  import { tick } from "svelte";
  import { contentLocks } from "@tutors/runes";
  import { rbacService } from "@tutors/rbac";
  import Icon from "@tutors/ui-primitives/components/Icon.svelte";
  import { t, locale } from "@tutors/i18n";
  import { Switch } from "@skeletonlabs/skeleton-svelte";
  import type { Lo } from "@tutors/tutors-model-lib";
  import { reportLockChange } from "./lock-change";
  import { inUtc, inZone, ownTimeZone, releaseField, releaseInstant, suggestedRelease } from "./release-time";

  // One resource in Educator Control's Content Locks: its lock switch and its scheduled release (Rules 0963-0965).
  const { lo }: { lo: Lo } = $props();

  const id = $props.id();
  const zone = ownTimeZone();
  const releaseAt = $derived(rbacService.releaseTime(lo.route));
  const pending = $derived(rbacService.isLockPending(lo.route));

  let editing = $state(false);
  let entered = $state("");
  let problem = $state("");
  let field = $state<HTMLInputElement>();
  let opener = $state<HTMLButtonElement>();
  const instant = $derived(releaseInstant(entered));

  async function edit() {
    entered = releaseField(releaseAt ?? suggestedRelease(rbacService.scheduledReleases(), Date.now()));
    problem = "";
    editing = true;
    await tick();
    field?.focus();
  }

  async function close() {
    editing = false;
    await tick();
    opener?.focus();
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!instant || Date.parse(instant) <= Date.now()) {
      problem = instant ? t("lecturer.release.past") : t("lecturer.release.incomplete");
      field?.focus();
      return;
    }
    // A change that is not saved keeps the form open, with what was entered still in it.
    if ((await reportLockChange(rbacService.scheduleRelease(lo.route, instant))) !== "unsaved") await close();
  }

  async function removeSchedule() {
    await reportLockChange(rbacService.toggleContentLock(lo.route, true));
    await tick();
    opener?.focus();
  }
</script>

<div class="info-row">
  <div class="lock-line">
    <span class="lock-name">
      <Icon type={lo.type} height="20" />
      <span class="lock-title">{lo.title}</span>
    </span>
    <button
      bind:this={opener}
      type="button"
      class="ui-button"
      aria-expanded={editing}
      aria-label={`${releaseAt ? t("lecturer.release.change") : t("lecturer.release.schedule")}: ${lo.title}`}
      disabled={pending}
      onclick={() => (editing ? close() : edit())}
    >
      <Icon icon="lucide:clock" height="16" />
      {releaseAt ? t("lecturer.release.change") : t("lecturer.release.schedule")}
    </button>
    <Switch
      aria-label={`Lock ${lo.title}`}
      name="lock-{lo.route}"
      checked={contentLocks.value.get(lo.route) ?? false}
      disabled={pending}
      onCheckedChange={(details) => reportLockChange(rbacService.toggleContentLock(lo.route, details.checked))}
    >
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
      <Switch.HiddenInput />
    </Switch>
  </div>

  {#if releaseAt && !editing}
    <div class="release">
      <p class="release-times">
        <span><strong>{t("lecturer.release.opens")}:</strong> <time datetime={releaseAt}>{inUtc(releaseAt, locale.value)}</time></span>
        <span class="ui-muted">{t("lecturer.release.yourTime")} ({zone}): {inZone(releaseAt, locale.value, zone)}</span>
      </p>
      <button type="button" class="ui-button" aria-label={`${t("lecturer.release.remove")}: ${lo.title}`} disabled={pending} onclick={removeSchedule}>
        {t("lecturer.release.remove")}
      </button>
    </div>
  {/if}

  {#if editing}
    <form class="release-form" novalidate onsubmit={save}>
      <label for="{id}-release">{t("lecturer.release.field")}</label>
      <input
        bind:this={field}
        bind:value={entered}
        id="{id}-release"
        class="input"
        type="datetime-local"
        aria-describedby="{id}-help {id}-zone {id}-problem"
        aria-invalid={problem ? "true" : undefined}
        oninput={() => (problem = "")}
      />
      <p id="{id}-zone" class="release-zone" aria-live="polite">
        {#if instant}<strong>{t("lecturer.release.yourTime")} ({zone}):</strong> {inZone(instant, locale.value, zone)}{/if}
      </p>
      <p id="{id}-help" class="ui-muted">{t("lecturer.release.help")}</p>
      <p id="{id}-problem" class="release-problem" role="alert">{problem}</p>
      <div class="release-actions">
        <button type="submit" class="ui-button ui-button-primary" disabled={pending}>{t("lecturer.release.save")}</button>
        <button type="button" class="ui-button" onclick={close}>{t("lecturer.release.cancel")}</button>
      </div>
    </form>
  {/if}
</div>

<style>
  .info-row { padding: var(--space-2); border-radius: var(--radius-control); font-size: var(--font-label); }
  .lock-line { display: flex; align-items: center; gap: var(--space-3); }
  .lock-name { display: flex; flex: 1; align-items: center; gap: var(--space-2); min-width: 0; }
  .lock-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .release { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4); padding: var(--space-2) 0 var(--space-2) var(--space-7); }
  .release-times { display: grid; gap: var(--space-1); min-width: 0; }
  .release-form { display: grid; gap: var(--space-2); margin: var(--space-2) 0; padding: var(--space-4); border: 1px solid var(--ui-border); border-radius: var(--radius-card); background: var(--ui-canvas); }
  .release-form label { font-weight: var(--weight-medium); }
  .release-form .input { min-height: 44px; max-width: 100%; }
  .release-problem { color: var(--ui-danger); }
  .release-problem:empty, .release-zone:empty { display: none; }
  .release-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
</style>
