<script lang="ts">
  import { courseService } from "@tutors/course/course";
  import { dataApi } from "@tutors/data-api";
  import { t } from "@tutors/i18n";
  import { tutorsId } from "@tutors/runes";
  import type { Course } from "@tutors/tutors-model-lib";
  import ErrorPage from "@tutors/ui-primitives/components/ErrorPage.svelte";

  interface Props {
    status: number;
    message?: string;
    /** The course the missing page belongs to, when the address said so. */
    courseId?: string;
    /** The address that did not open, and the reader page it was opened from. */
    address: string;
    from: string | null;
  }
  let { status, message, courseId, address, from }: Props = $props();

  // A relative link in a course's text can lead out of the course's own addresses ("/topic-01/x"), where no
  // route names the course. The page that held the link does: /<type>/<course id>/...
  const COURSE_PAGE = /^\/(?:course|topic|note|lab|talk|paneltalk|video|notebook|quiz|tutorial|whiteboard)\/([^/?#]+)/;
  const missingFrom = $derived(status === 404 ? (courseId ?? (COURSE_PAGE.test(address) ? undefined : COURSE_PAGE.exec(from ?? "")?.[1])) : undefined);

  let course = $state<Course | null>(null);
  let report = $state<"ready" | "sending" | "sent" | "failed">("ready");
  let outcome = $state<HTMLElement>();

  $effect(() => {
    const id = missingFrom;
    course = null;
    report = "ready";
    if (!id) return;
    // Already loaded, unless the browser arrived here with a fresh page. A course that cannot be read has nobody to tell.
    courseService.getOrLoadCourse(id, fetch).then(
      (loaded) => {
        if (missingFrom === id) course = loaded;
      },
      () => {}
    );
  });

  const educators = $derived(course?.enrollment?.educators ?? []);
  const login = $derived(tutorsId.value?.login?.toLowerCase());
  const canNotify = $derived(!!login && educators.length > 0 && !educators.some((educator) => educator.toLowerCase() === login));

  async function notifyLecturer() {
    if (!course || report === "sending") return;
    report = "sending";
    const response = await dataApi.reportBrokenPage({ courseId: course.courseId, route: address, from });
    report = response?.ok ? "sent" : "failed";
    // The button goes once it has worked, so keyboard focus moves to what took its place.
    if (report === "sent") requestAnimationFrame(() => outcome?.focus());
  }
</script>

<ErrorPage {status} {message} courseHref={course?.route}>
  {#if canNotify}
    <div class="notify">
      {#if report === "sent"}
        <p bind:this={outcome} tabindex="-1">{t("error.notify.sent")}</p>
      {:else}
        <h3 class="notify-question">{t("error.notify.question")}</h3>
        <p id="notify-explain" class="ui-muted">{t("error.notify.explain")}</p>
        <button class="ui-button" onclick={notifyLecturer} disabled={report === "sending"} aria-describedby="notify-explain">
          {report === "sending" ? t("error.notify.sending") : t("error.notify.send")}
        </button>
        {#if report === "failed"}<p>{t("error.notify.failed")}</p>{/if}
      {/if}
    </div>
  {/if}
</ErrorPage>

<style>
  .notify { display: grid; justify-items: center; gap: var(--space-3); max-width: 28rem; margin-top: var(--space-8); padding: var(--space-5) var(--space-6); border: 1px solid var(--ui-border); border-radius: var(--radius-card); background: var(--ui-surface); font-size: var(--font-label); line-height: var(--leading-ui); }
  .notify-question { font-size: var(--font-reading); font-weight: var(--weight-semibold); }
</style>
