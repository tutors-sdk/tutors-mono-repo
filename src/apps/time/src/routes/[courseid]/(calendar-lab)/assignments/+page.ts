import { redirect } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

// Keep old bookmarks out of the dynamic student route.
export const load: PageLoad = ({ params, url }) => {
  redirect(302, `/${encodeURIComponent(params.courseid)}/medians${url.search}`);
};
