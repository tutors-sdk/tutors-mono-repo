import { currentCourse } from "@tutors/runes";
import { courseService } from "@tutors/course/course";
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
