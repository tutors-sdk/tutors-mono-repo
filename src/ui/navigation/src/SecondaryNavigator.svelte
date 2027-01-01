<script lang="ts">
  import { secondScreen } from "@tutors/community";
  import Breadcrumbs from "./buttons/Breadcrumbs.svelte";
  import SecondScreenButton from "./second-screen/SecondScreenButton.svelte";
  let { lo, parentCourse = null, home = null } = $props();
</script>
<!-- A second screen has its own bar in place of the breadcrumbs. -->
{#if !secondScreen.following.value}
  <div class="secondary-navigation"><Breadcrumbs {lo} {parentCourse} {home} />{#if lo}<SecondScreenButton {lo} />{/if}</div>
{/if}
<style>
  .secondary-navigation { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4); padding: var(--space-4) var(--space-10); }
  /* Keep the breadcrumb row compact while aligning it with the page gutters. */
  @media (min-width: 768px) and (max-width: 1023px) { .secondary-navigation { padding-inline: var(--space-6); } }
  @media (max-width: 767px) { .secondary-navigation { padding-inline: var(--space-4); } }
</style>
