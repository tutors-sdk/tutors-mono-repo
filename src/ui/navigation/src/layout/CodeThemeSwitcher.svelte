<script lang="ts">
  import { themeService } from "@tutors/themes";
  import { courseService } from "@tutors/course/course";
  import { currentCodeTheme, markdownService } from "@tutors/course/markdown";
  import { currentCourse } from "@tutors/runes";
  import { t } from "@tutors/i18n";
  async function changeTheme(value: string) {
    await markdownService.setCodeTheme(value, () => {
      if (currentCourse.value) courseService.refreshAllLabs(themeService.currentTheme.value);
    });
  }
  const byType = (type: string) => markdownService.codeThemes.filter((theme: { type: string }) => theme.type === type);
</script>
<select class="select w-full" aria-label={t("nav.layout.codeStyle")} value={currentCodeTheme.value} onchange={(event) => changeTheme(event.currentTarget.value)}>
  {#each byType("auto") as theme}<option value={theme.name}>{t("nav.layout.codeStyleAuto")}</option>{/each}
  <optgroup label={t("nav.layout.codeStyleLight")}>
    {#each byType("light") as theme}<option value={theme.name}>{theme.displayName}</option>{/each}
  </optgroup>
  <optgroup label={t("nav.layout.codeStyleDark")}>
    {#each byType("dark") as theme}<option value={theme.name}>{theme.displayName}</option>{/each}
  </optgroup>
</select>
