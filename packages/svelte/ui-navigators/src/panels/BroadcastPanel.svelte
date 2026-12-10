<script lang="ts">
  import { currentCourse } from "@tutors/runes";
  import { t } from "@tutors/i18n";
  import { siteUrls } from "@tutors/ui-primitives/utils/site-urls";

  /** Sends a notice through the reader's server (POST /api/courses/:id/notices); the browser publishes nothing. */
  let { send = (url: string, init: RequestInit) => fetch(url, init) }: { send?: (url: string, init: RequestInit) => Promise<Response> } = $props();

  const course = $derived(currentCourse.value);
  let title = $state("");
  let description = $state("");
  let actionUrl = $state("");
  let actionLabel = $state("");
  let sending = $state(false);
  let feedback = $state<{ kind: "sent" | "limited" | "error"; message: string } | null>(null);

  async function onSubmit(event: Event) {
    event.preventDefault();
    const courseId = course?.courseId;
    if (!courseId || sending) return;
    sending = true;
    try {
      const response = await send(`/api/courses/${encodeURIComponent(courseId)}/notices`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: title.trim(), description: description.trim(), actionUrl: actionUrl.trim() || undefined, actionLabel: actionLabel.trim() || undefined })
      });
      if (response.status === 429) feedback = { kind: "limited", message: t("broadcast.limitedHint") };
      else if (!response.ok) feedback = { kind: "error", message: t("broadcast.error") };
      else {
        feedback = { kind: "sent", message: t("broadcast.sentMessage") };
        title = description = actionUrl = actionLabel = "";
      }
    } catch {
      feedback = { kind: "error", message: t("broadcast.error") };
    } finally {
      sending = false;
    }
  }
</script>

<form class="space-y-2" onsubmit={onSubmit}>
  <p class="ui-muted info-text">{t("broadcast.subtitle")}</p>
  <label class="info-text block">
    {t("broadcast.fieldTitle")}
    <input class="input w-full" type="text" placeholder={t("broadcast.fieldTitlePlaceholder")} maxlength={80} bind:value={title} required />
  </label>
  <label class="info-text block">
    {t("broadcast.fieldDescription")}
    <textarea class="input w-full" rows="2" placeholder={t("broadcast.fieldDescriptionPlaceholder")} maxlength={280} bind:value={description} required></textarea>
  </label>
  <details>
    <summary class="info-text">{t("broadcast.fieldActionUrl")}</summary>
    <div class="space-y-2">
      <input class="input w-full" type="text" aria-label={t("broadcast.fieldActionUrl")} placeholder={t("broadcast.fieldActionUrlPlaceholder")} bind:value={actionUrl} />
      <input class="input w-full" type="text" aria-label={t("broadcast.fieldActionLabel")} placeholder={t("broadcast.fieldActionLabelPlaceholder")} maxlength={24} bind:value={actionLabel} />
      <p class="ui-muted info-text">{t("broadcast.fieldActionUrlHint")}</p>
    </div>
  </details>
  <button class="ui-button ui-button-primary" type="submit" disabled={sending || !title.trim() || !description.trim()}>{t("broadcast.send")}</button>
  {#if feedback}<p role={feedback.kind === "sent" ? "status" : "alert"} class="info-text">{feedback.message}</p>{/if}
  {#if course?.courseId}
    <p class="info-text"><a href={`${siteUrls.time}/${encodeURIComponent(course.courseId)}/gists`} target="_blank" rel="noopener noreferrer">{t("lecturer.snippets.title")}</a> <span class="ui-muted">({t("lecturer.snippets.hint")})</span></p>
  {/if}
</form>

<style>
  .info-text { font-size: var(--font-label); }
</style>
