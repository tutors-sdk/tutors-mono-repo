import type { BesideLab } from "@tutors/community";
import type { LiveLab } from "@tutors/course/course";
import { rbacService } from "@tutors/rbac";
import { secondScreenForLab, secondScreenForStep, secondScreenItems, type Lo, type SecondScreenItem } from "@tutors/tutors-model-lib";

const visible = (lo: Lo) => rbacService.isLoVisibleToStudent(lo);

/** The step a lab page is on and what goes beside it, as the second screen is told. */
export function besideLab({ lab, currentChapterShortTitle }: Pick<LiveLab, "lab" | "currentChapterShortTitle">): BesideLab {
  const step = decodeURI(currentChapterShortTitle);
  return {
    lab: lab.route,
    step,
    beside: secondScreenForLab(lab, visible),
    besideStep: secondScreenForStep(lab, step, visible),
    list: lab.route.replace(/^\/lab\//, "/second-screen/")
  };
}

/** What this student can put on the second screen from a lab's topic. */
export const itemsBeside = (lab: Lo): SecondScreenItem[] => secondScreenItems(lab, visible);
