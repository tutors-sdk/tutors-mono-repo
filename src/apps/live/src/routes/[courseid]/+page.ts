import { courseService } from "@tutors/course/course";
import type { PageLoadEvent } from "./$types";

export const load = async ({ params, fetch }: PageLoadEvent) => {
  const course = await courseService.readCourse(params.courseid, fetch);
  return {
    courseid: params.courseid,
    course: course
  };
};
