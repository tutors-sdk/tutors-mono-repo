import { redirect } from "@sveltejs/kit";
import type { PageLoadEvent } from "./$types";

export function load({ params, url }: PageLoadEvent) {
  throw redirect(302, `/${params.courseid}/calendar/byweek${url.search}`);
}
