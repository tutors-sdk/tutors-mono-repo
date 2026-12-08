import { currentCourse } from "@tutors/svelte-state";
import { courseService } from "@tutors/svelte-state/course";
import type { PageLoadEvent } from "./$types";

export const ssr = false;

export const load = async ({ params, fetch }: PageLoadEvent) => {
  const course = await courseService.readCourse(params.courseid, fetch);
  currentCourse.value = course;

  return {
    course,
    lo: course
  };
};
