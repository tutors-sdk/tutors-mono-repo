import type { PageLoad } from "./$types";
import { courseService } from "@tutors/course/course";

export const ssr = false;

/** What a student can put beside a lab when nothing goes with it by itself: the lab's address with its kind replaced. */
export const load: PageLoad = async ({ url, params, fetch }) => {
  return { lo: await courseService.readLo(params.courseid, url.pathname.replace(/^\/second-screen\//, "/lab/"), fetch) };
};
