<script lang="ts">
  import { dataApi, type BrokenPage } from "@tutors/data-api";
  import { locale, t } from "@tutors/i18n";
  import type { Course } from "@tutors/tutors-model-lib";

  interface Props {
    course: Course;
    /** Null while the list is not known. */
    pages: BrokenPage[] | null;
  }
  let { course, pages = $bindable() }: Props = $props();

  let removing = $state("");
  let failed = $state("");

  const titleOf = (route: string) => course.loIndex?.get(route)?.title ?? route;
  const when = (at: string) => new Date(at).toLocaleString(locale.value, { dateStyle: "medium", timeStyle: "short" });

  async function markFixed(route: string) {
    if (removing) return;
    removing = route;
    failed = "";
    const response = await dataApi.removeBrokenPage(course.courseId, route);
    removing = "";
    if (response?.ok) pages = pages?.filter((page) => page.route !== route) ?? null;
    else failed = route;
  }
</script>

<div class="broken-pages">
  <p class="ui-muted">{t("lecturer.broken.help")}</p>
  {#if !pages}
    <p role="status">{t("lecturer.broken.unavailable")}</p>
  {:else if pages.length === 0}
    <p role="status">{t("lecturer.broken.empty")}</p>
  {:else}
    <ul>
      {#each pages as broken (broken.route)}
        <li>
          <a class="address" href={broken.route}>{broken.route}</a>
          <dl>
            <div>
              <dt>{t("lecturer.broken.from")}</dt>
              <dd>{#if broken.from}<a href={broken.from}>{titleOf(broken.from)}</a>{:else}{t("lecturer.broken.fromUnknown")}{/if}</dd>
            </div>
            <div><dt>{t("lecturer.broken.times")}</dt><dd>{broken.reports}</dd></div>
            <div><dt>{t("lecturer.broken.last")}</dt><dd><time datetime={broken.lastReportedAt}>{when(broken.lastReportedAt)}</time></dd></div>
          </dl>
          <button class="ui-button" onclick={() => markFixed(broken.route)} disabled={removing === broken.route}>{t("lecturer.broken.markFixed")}</button>
          {#if failed === broken.route}<p role="alert">{t("lecturer.broken.removeFailed")}</p>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .broken-pages { display: grid; gap: var(--space-4); padding: var(--space-2); font-size: var(--font-label); line-height: var(--leading-ui); }
  ul { display: grid; gap: var(--space-3); }
  li { display: grid; justify-items: start; gap: var(--space-3); padding: var(--space-4); border: 1px solid var(--ui-border); border-radius: var(--radius-card); background: var(--ui-canvas); }
  .address { font-weight: var(--weight-medium); overflow-wrap: anywhere; }
  dl { display: grid; gap: var(--space-1); }
  dl div { display: flex; flex-wrap: wrap; gap: 0 var(--space-2); }
  dt { color: var(--ui-muted); }
  dd { overflow-wrap: anywhere; }
</style>
