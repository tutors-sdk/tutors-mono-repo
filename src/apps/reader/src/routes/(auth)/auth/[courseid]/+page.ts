import type { PageLoadEvent } from "./$types";

export const load = async ({ params }: PageLoadEvent) => {
  const courseId = params.courseid;
  return {
    courseId
  };
};
