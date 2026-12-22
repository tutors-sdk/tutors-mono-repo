<script lang="ts">
  import { currentCourse } from "@tutors/runes";
  import { listenForNotices, realtime, type CourseNotice } from "@tutors/community";
  import { toaster, BROADCAST_TOAST_DURATION } from "@tutors/ui-primitives/utils/toaster";
  import { t } from "@tutors/i18n";

  function show(notice: CourseNotice) {
    toaster.create({
      type: "info",
      title: notice.senderName ? `${notice.senderName}: ${t("broadcast.receivedToast")}` : t("broadcast.receivedToast"),
      description: `${notice.title} — ${notice.description}`,
      duration: BROADCAST_TOAST_DURATION,
      meta: notice.actionUrl ? { actionUrl: notice.actionUrl, actionLabel: notice.actionLabel ?? t("broadcast.actionDefault") } : {}
    });
  }

  // Every reader of a course listens for its educators' notices; the reader's server publishes them.
  $effect(() => {
    const courseId = currentCourse.value?.courseId;
    if (!courseId) return;
    return listenForNotices(realtime, courseId, show);
  });
</script>
