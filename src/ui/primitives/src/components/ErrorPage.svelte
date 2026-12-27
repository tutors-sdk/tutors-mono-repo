<script lang="ts">
  import type { Snippet } from "svelte";
  import { t } from "@tutors/i18n";

  interface Props {
    status: number;
    message?: string;
    /** The course page to go back to. It takes the place of the link to report an issue with Tutors itself. */
    courseHref?: string;
    children?: Snippet;
  }
  let { status, message, courseHref, children }: Props = $props();

  // Functions, so the text follows the reader's language.
  const errorInfo: Record<number, () => { heading: string; guidance: string }> = {
    400: () => ({ heading: t("error.badRequest.heading"), guidance: t("error.badRequest.guidance") }),
    403: () => ({ heading: t("error.accessDenied.heading"), guidance: t("error.accessDenied.guidance") }),
    404: () => ({ heading: t("error.notFound.heading"), guidance: t("error.notFound.guidance") }),
    500: () => ({ heading: t("error.serverError.heading"), guidance: t("error.serverError.guidance") }),
    504: () => ({ heading: t("error.courseUnavailable.heading"), guidance: t("error.courseUnavailable.guidance") })
  };

  const info = $derived(errorInfo[status]?.() ?? { heading: t("error.heading"), guidance: message ?? t("error.fallback") });
</script>

<section class="flex min-h-[60vh] flex-col items-center justify-center p-8 text-center" role="alert" aria-live="assertive">
  <h1 class="ui-eyebrow">{status}</h1>
  <h2 class="mt-4 ui-title">{info.heading}</h2>
  <p class="ui-muted error-guidance mt-3 max-w-md">{info.guidance}</p>

  {@render children?.()}

  <nav class="mt-8 flex flex-wrap items-center justify-center gap-4" aria-label={t("error.recoveryOptions")}>
    {#if courseHref}
      <a href={courseHref} class="ui-button ui-button-primary">{t("error.backToCourse")}</a>
      <a href="/" class="ui-button">{t("error.goHome")}</a>
    {:else}
      <a href="/" class="ui-button ui-button-primary">{t("error.goHome")}</a>
      <a
        href="https://github.com/tutors-sdk/tutors/issues/new"
        target="_blank"
        rel="noopener noreferrer"
        class="ui-button"
      >
        {t("error.reportIssue")}
      </a>
    {/if}
  </nav>
</section>

<style>
  .error-guidance { font-size: var(--font-reading); }
</style>
