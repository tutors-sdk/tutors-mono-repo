<script lang="ts">
  import Iconify from "@iconify/svelte";
  import type { IconType } from "@tutors/tutors-model-lib";
  import { themeService } from "@tutors/themes";
  import { t } from "@tutors/i18n";
  import Icon from "./Icon.svelte";
  import { siteUrls } from "../utils/site-urls";
  /** What the card shows of a student's activity. Community's `LoEvent` has this shape; a primitive takes it as a prop and never imports community. */
  type StudentActivity = {
    courseTitle: string;
    title: string;
    loRoute: string;
    type: string;
    img?: string;
    icon?: IconType;
    user?: { fullName: string; avatar: string; id: string; sentiment: string };
  };
  let { lo, showCourseTitle = false }: { lo: StudentActivity; showCourseTitle?: boolean } = $props();
  const student = $derived(lo.user!);
  const route = $derived(lo.type === "web" && lo.loRoute.startsWith("http") ? lo.loRoute : `${siteUrls.reader}${lo.loRoute}`);
  const sentiment = $derived(student.sentiment ?? "neutral");
</script>

<article style:--resource-accent={`var(--color-${themeService.getIcon(lo.type).color}-500, var(--ui-brand))`} class="activity-card ui-lift">
  <header>
    <img src={student.avatar} alt="" class="avatar" />
    {#if student.id}<a href="https://github.com/{student.id}" target="_blank" rel="noopener noreferrer">{student.fullName ?? student.id}</a>
    {:else}<span>{student.fullName}</span>{/if}
    <Icon type={sentiment} tip={`${t("content.sentimentLabel")} — ${sentiment}.`} height="24" />
  </header>
  <a class="activity-resource" href={route} target={lo.type === 'web' ? '_blank' : undefined} rel={lo.type === 'web' ? 'noopener noreferrer' : undefined}>
    <div class="activity-heading min-w-0">
      <span class="resource-type"><Icon type={lo.type} height="18" />{lo.type}</span>
      <h3>{showCourseTitle ? lo.courseTitle : lo.title}</h3>
      {#if showCourseTitle}<p>{lo.title}</p>{/if}
    </div>
    {#if lo.img}<img src={lo.img} alt="" class="resource-art" />
    {:else if lo.icon}<Iconify icon={lo.icon.type} color={lo.icon.color} height="96" />{/if}
  </a>
</article>
<style>
  /* Fills its slot rather than sizing to content, so in a card grid it is the same box as a resource card
     (--card-width x --card-height); in the time app's plain grids it still stretches to the row. The
     column layout hands the slack to .activity-resource, which centres the artwork in it. */
  .activity-card { display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; overflow: hidden; border: 1px solid var(--resource-accent); border-radius: var(--radius-card); background: color-mix(in srgb, var(--resource-accent) 7%, var(--ui-surface)); }
  header { display: flex; flex-shrink: 0; align-items: center; gap: var(--space-3); padding: var(--space-4); border-bottom: 1px solid var(--ui-border); }
  header > a, header > span { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: var(--font-label); font-weight: var(--weight-medium); }
  .avatar { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; }
  .activity-resource { display: flex; flex: 1; min-height: 0; flex-direction: column-reverse; align-items: center; justify-content: center; gap: var(--space-3); padding: var(--space-4); border-radius: 0 0 var(--radius-card) var(--radius-card); color: var(--ui-ink); text-decoration: none; }
  .activity-resource:hover { background: var(--ui-selected); }
  .activity-heading { width: 100%; }
  .resource-type { display: flex; align-items: center; gap: var(--space-2); font-size: var(--font-small); color: var(--ui-muted); }
  /* The card is a fixed height, so long titles clamp rather than push the artwork out of the box. */
  h3, p { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
  h3 { font-weight: var(--weight-semibold); margin-top: var(--space-2); overflow-wrap: anywhere; }
  p { margin-top: var(--space-2); color: var(--ui-muted); font-size: var(--font-label); overflow-wrap: anywhere; }
  .resource-art { flex-shrink: 0; width: 96px; height: 96px; object-fit: contain; }
</style>
