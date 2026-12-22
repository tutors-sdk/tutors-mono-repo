<script lang="ts">
  import { page } from "$app/state";
  import { currentCourse, currentLabStepIndex, currentLo } from "@tutors/runes";
  import Icon from "@tutors/ui-primitives/components/Icon.svelte";
  import { t } from "@tutors/i18n";

  let { labelled = false } = $props();
  let editRoute = $state(currentCourse?.value?.properties.github);

  let currentLabStep = "";

  $effect(() => {
    currentLabStep = String(currentLabStepIndex.value).padStart(2, "0") + ".";
  });

  function insertSubstringAfterLastSlash(originalString: string, substringToInsert: string) {
    const lastSlashIndex = originalString.lastIndexOf("/");
    if (lastSlashIndex !== -1) {
      return originalString.slice(0, lastSlashIndex + 1) + substringToInsert + originalString.slice(lastSlashIndex + 1);
    }
    return originalString + substringToInsert;
  }

  $effect(() => {
    let loRoute = "";
    // This button is shared by routes with and without a `loid` parameter, so the route's own params type may not have it.
    const loid = (page.params as Record<string, string | undefined>).loid;
    if (loid) {
      loRoute = loid;
      if (currentLo?.value?.type == "lab") {
        const lastSegment = loid.substring(loid.lastIndexOf("/") + 1);
        if (!lastSegment.startsWith("book")) {
          loRoute = insertSubstringAfterLastSlash(loid, currentLabStep);
          loRoute = loRoute + ".md?plain=1";
        }
      } else if (currentLo?.value?.type == "note") {
        loRoute = loRoute + "/note.md?plain=1";
      }
    }
    editRoute = `${currentCourse?.value?.properties.github}/${loRoute}`;
  });
</script>

<a data-tour="edit-course" href={editRoute} target="_blank" rel="noopener noreferrer" class="nav-row" aria-label={t("nav.edit.tip")}>
  <Icon type="edit" />{#if labelled}<span>{t("nav.edit.tip")}</span>{/if}<span aria-hidden="true">↗</span>
</a>
