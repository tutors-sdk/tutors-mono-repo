<script lang="ts">
  import CourseShell from "@tutors/ui-navigators/TutorsShell.svelte";
  import { onDestroy, type Snippet } from "svelte";
  import { tutorsConnectService } from "@tutors/connect";
  import { presenceService } from "@tutors/community";
  import { page } from "$app/state";
  import { currentCourse, isEducator, contentLocks, locksLoaded, tutorsId } from "@tutors/runes";
  import { rbacService, isLoRouteLocked } from "@tutors/rbac";
  import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
  import { revealMatches } from "@tutors/ui-navigators/search/resource-search";
  import { stepRef } from "@tutors/feedback";
  import { explanationToast, feedbackService } from "@tutors/feedback/service";
  import { toaster } from "@tutors/ui-primitives/utils/toaster";
  import { t } from "@tutors/i18n";

  type Props = { children: Snippet };
  let { children }: Props = $props();

  tutorsConnectService.startTimer();
  onDestroy(() => {
    presenceService.stopPresenceListener();
    tutorsConnectService.stopTimer();
  });

  let lastCourseId = "";
  let roleLoadedForCourse = "";
  $effect(() => {
    const course = currentCourse.value;
    const courseId = course?.courseId;
    if (!courseId) return;

    if (courseId !== lastCourseId) {
      tutorsConnectService.checkWhiteList();
      tutorsConnectService.courseVisit(course);
      lastCourseId = courseId;
      roleLoadedForCourse = "";
      tutorsConnectService.learningEvent(page.params);
      return;
    }

    tutorsConnectService.learningEvent(page.params);
    const login = tutorsId.value?.login;
    if (course.hasEnrollment && login && roleLoadedForCourse !== courseId) {
      rbacService.loadRole(login, courseId, course);
      rbacService.checkLecturerStatus(course);
      roleLoadedForCourse = courseId;
    }
  });

  // Mid-flight, the destination's learning object is in place before `page.params` is, so the effect above
  // would report the page being left paired with the one being arrived at. Hold reports until it lands.
  // A navigation can still be cancelled after this (the quiz asks before a student leaves it), and a
  // cancelled one never reaches afterNavigate, so its rejection releases the hold.
  beforeNavigate(({ willUnload, from, to, complete }) => {
    if (willUnload) return;
    const attempt = tutorsConnectService.navigating(from?.url?.pathname, to?.url?.pathname);
    complete.catch(() => tutorsConnectService.navigationAbandoned(attempt));
  });

  /**
   * An explanation a lecturer posted for everyone on another step since the last look, toasted with
   * the step's name and a link to it, at most once a minute (Rule 0564).
   */
  function lookForExplanations(pathname: string): void {
    const course = currentCourse.value;
    if (!course?.courseId) return;
    let here = null;
    if (pathname.startsWith("/lab/")) {
      const last = pathname.slice(pathname.lastIndexOf("/") + 1);
      // A lab's own page (/lab/<course>/<lab>/book-…) shows its first step, as the lab loader does.
      const labRoute = last.startsWith("book") ? pathname : pathname.slice(0, pathname.lastIndexOf("/"));
      const first = (course.loIndex?.get(labRoute) as { los?: { shortTitle?: string }[] } | undefined)?.los?.[0]?.shortTitle;
      here = stepRef(course.courseId, labRoute, last.startsWith("book") ? encodeURI(first ?? "") : last);
    }
    void feedbackService.visit(course.courseId, tutorsId.value?.login || null, here, (annotation) => {
      const lo = course.loIndex?.get(annotation.ref.labRoute) as { los?: { shortTitle?: string; title?: string }[] } | undefined;
      const step = lo?.los?.find((s) => encodeURI(s.shortTitle ?? "") === annotation.ref.stepId);
      const toast = explanationToast(annotation, step?.title?.replace(/^#+\s*/, ""));
      toaster.create({ title: toast.title, description: t("feedback.toast"), meta: { actionUrl: toast.actionUrl, actionLabel: t("feedback.open") } });
    });
  }

  afterNavigate(({ from, to }) => {
    // The effect above runs again whenever any of the course, the learning object or the id resolves.
    // This is the one signal that says the student actually went somewhere, so it is what separates a
    // second visit to a page from the same visit being re-reported. The effect may have run its last
    // time while the navigation was in flight, so the arrival is reported here.
    tutorsConnectService.navigated(from?.url?.pathname, to?.url?.pathname);
    tutorsConnectService.learningEvent(page.params);
    if (to?.url?.pathname) lookForExplanations(to.url.pathname);
    if (currentCourse.value?.hasEnrollment && !isEducator.value && locksLoaded.value && to?.url?.pathname) {
      const pathname = to.url.pathname;
      const courseHome = `/course/${currentCourse.value.courseId}`;
      if (pathname === courseHome) return;

      const lo = currentCourse.value.loIndex?.get(pathname);
      const blocked = lo ? rbacService.isLoLocked(lo) : isLoRouteLocked(pathname, contentLocks.value);
      if (blocked) {
        void goto(courseHome, { replace: true });
        return;
      }
    }
    const elemPage = document.querySelector("#content-panel");
    if (elemPage && window.innerWidth >= 600) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      elemPage.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
    // Move keyboard focus to the new page's content, unless the page has already
    // placed it on purpose (an element marked data-autofocus, like the search box).
    // Pages mount before this runs, so without the check focus is taken straight back.
    const main = document.getElementById("main-content");
    const active = document.activeElement;
    const placedByPage = active instanceof HTMLElement && active.hasAttribute("data-autofocus") && !!main?.contains(active);
    if (!placedByPage) main?.focus({ preventScroll: true });
    // Arriving from a search result (?highlight=words): highlight the words and scroll to the first match once
    // the page has rendered (an empty value clears the last page's highlight). Rule 0058.
    const words = page.url.searchParams.get("highlight") ?? "";
    if (main) {
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      requestAnimationFrame(() => revealMatches(main, words, behavior));
    }
  });
</script>

<svelte:head>
  <title>{currentCourse?.value?.title}</title>
</svelte:head>

<CourseShell>
  <span id="content-panel"></span>

  {@render children()}
</CourseShell>
