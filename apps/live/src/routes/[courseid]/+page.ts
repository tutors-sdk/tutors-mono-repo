import { courseService } from "@tutors/svelte-state/course";
import type { PageLoadEvent } from "./$types";

export const load = async ({ params, fetch }: PageLoadEvent) => {
  const course = await courseService.readCourse(params.courseid, fetch);
  return {
    courseid: params.courseid,
    course: course
  };
};
