<script lang="ts">
  import CourseShell from "@tutors/ui-navigators/TutorsShell.svelte";
  import { onDestroy, type Snippet } from "svelte";
  import { tutorsConnectService } from "@tutors/connect";
  import { presenceService, secondScreen } from "@tutors/community";
  import { page } from "$app/state";
  import { currentCourse, isEducator, contentLocks, locksLoaded, tutorsId } from "@tutors/runes";
  import { rbacService, isLoRouteLocked } from "@tutors/rbac";
  import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
  import SecondScreenBar from "@tutors/ui-navigators/second-screen/SecondScreenBar.svelte";
  import { besideLab } from "@tutors/ui-navigators/second-screen/beside-lab.ts";
  import type { LiveLab } from "@tutors/course/course";
  import { revealMatches } from "@tutors/ui-navigators/search/resource-search";

  type Props = { children: Snippet };
  let { children }: Props = $props();

  secondScreen.start((route) => void goto(route));
  tutorsConnectService.startTimer();
  onDestroy(() => {
    secondScreen.leave();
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

  // Tells the second screen, if there is one, which lab step this window is on. What a student may see beside it
  // depends on the course's locks, so it waits for them.
  $effect(() => {
    const lab = (page.data as { lab?: LiveLab }).lab;
    const step = page.url.pathname;
    if (currentCourse.value?.hasEnrollment && !isEducator.value && !locksLoaded.value) return;
    secondScreen.besideLab(lab && step ? besideLab(lab) : null);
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

  afterNavigate(({ from, to }) => {
    // The effect above runs again whenever any of the course, the learning object or the id resolves.
    // This is the one signal that says the student actually went somewhere, so it is what separates a
    // second visit to a page from the same visit being re-reported. The effect may have run its last
    // time while the navigation was in flight, so the arrival is reported here.
    tutorsConnectService.navigated(from?.url?.pathname, to?.url?.pathname);
    if (to?.url?.pathname) secondScreen.arrived(to.url.pathname);
    tutorsConnectService.learningEvent(page.params);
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

<CourseShell hideNavigator={secondScreen.following.value}>
  {#if secondScreen.following.value}<SecondScreenBar />{/if}
  <span id="content-panel"></span>

  {@render children()}
</CourseShell>
