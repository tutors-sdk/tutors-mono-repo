<script lang="ts">
  import { goto } from "$app/navigation";
  import type { Finding } from "@tutors/course-rules";
  import {
    checkStarter,
    KIND_WORDS,
    MAX_ITEMS,
    MAX_TOPICS,
    newItem,
    newTopic,
    STARTER_KINDS,
    STARTER_WORDS,
    starterAnswers,
    starterCourseFiles,
    USUAL_ICON,
    type StarterProblem
  } from "@tutors/tutors-create/starter";
  import { checkGeneratedFiles } from "./check";
  import { downloadStarterZip } from "./download-starter";
  import CheckStep from "./CheckStep.svelte";
  import IconPicker from "./IconPicker.svelte";
  import StepIndicator from "./StepIndicator.svelte";

  const words = STARTER_WORDS;
  let currentStep = $state(0);
  let answers = $state(starterAnswers());
  let downloading = $state(false);
  let downloaded = $state<string | null>(null);
  let failure = $state("");

  const problems = $derived(checkStarter(answers));
  const problemsAt = (topic: number | null, item: number | null): StarterProblem[] =>
    problems.filter((problem) => problem.topic === topic && problem.item === item);

  // The check step shows what tutors validate says about the very files the .zip will hold.
  // Each check is counted, so one that finishes after a newer one has started never shows its findings.
  let findings = $state<Finding[] | null>(null);
  let checks = 0;
  $effect(() => {
    const check = ++checks;
    if (currentStep !== 3 || problems.length > 0) return;
    const files = starterCourseFiles($state.snapshot(answers));
    findings = null;
    void checkGeneratedFiles(files).then((result) => {
      if (check === checks) findings = result;
    });
  });

  const next = () => currentStep++;
  const back = () => currentStep--;

  async function download() {
    downloading = true;
    failure = "";
    try {
      downloaded = await downloadStarterZip($state.snapshot(answers));
    } catch (error) {
      failure = error instanceof Error && error.message !== "" ? error.message : words.failed;
    } finally {
      downloading = false;
    }
  }
</script>

<div class="ui-page max-w-4xl">
  <div class="ui-panel space-y-6">
    <h1 class="ui-title">{words.title}</h1>
    <p class="ui-muted">{words.lead}</p>
    <p class="ui-muted">Already have a course folder? <a class="underline" href="/create/check">Check it for problems</a>.</p>

    <StepIndicator steps={[...words.steps]} current={currentStep} onjump={(i) => (currentStep = i)} />

    <div class="mt-6">
      {#if currentStep === 0}
        <form class="space-y-6" onsubmit={(e) => { e.preventDefault(); next(); }}>
          <h2 class="ui-section-title">{words.course.heading}</h2>
          <div>
            <label class="ui-label" for="courseName">{words.course.name}</label>
            <input id="courseName" class="input w-full" type="text" required bind:value={answers.courseName} />
          </div>
          <div>
            <label class="ui-label" for="lecturerName">{words.course.lecturer}</label>
            <input id="lecturerName" class="input w-full" type="text" bind:value={answers.lecturerName} />
          </div>
          <IconPicker bind:icon={answers.icon} usual={USUAL_ICON.course} label={words.course.icon} />
          <div class="flex justify-between">
            <button class="ui-button" type="button" onclick={() => goto("/")}>Exit</button>
            <button class="ui-button ui-button-primary" type="submit" disabled={answers.courseName.trim() === ""}>{words.next} &rarr;</button>
          </div>
        </form>
      {:else if currentStep === 1}
        <div class="space-y-6">
          <h2 class="ui-section-title">{words.topics.heading}</h2>
          <p class="ui-muted">{words.topics.line}</p>
          {#each answers.topics as topic, t (t)}
            <fieldset class="ui-panel space-y-2">
              <legend class="ui-label">Topic {t + 1}</legend>
              <label class="ui-label" for="topic-title-{t}">{words.topics.title}</label>
              <input id="topic-title-{t}" class="input w-full" type="text" bind:value={topic.title} />
              <label class="ui-label" for="topic-summary-{t}">{words.topics.summary}</label>
              <input id="topic-summary-{t}" class="input w-full" type="text" bind:value={topic.summary} />
              <IconPicker bind:icon={topic.icon} usual={USUAL_ICON.topic} label="Topic {t + 1} icon" />
              {#each problemsAt(t, null) as problem (problem.message)}<p role="alert">{problem.message}</p>{/each}
              <button class="ui-button" type="button" onclick={() => answers.topics.splice(t, 1)}>{words.topics.remove}</button>
            </fieldset>
          {/each}
          <button class="ui-button" type="button" disabled={answers.topics.length >= MAX_TOPICS} onclick={() => answers.topics.push(newTopic(answers.topics.length + 1))}>{words.topics.add}</button>
          <div class="flex justify-between">
            <button class="ui-button" type="button" onclick={back}>&larr; {words.back}</button>
            <button class="ui-button ui-button-primary" type="button" disabled={answers.topics.length === 0} onclick={next}>{words.next} &rarr;</button>
          </div>
        </div>
      {:else if currentStep === 2}
        <div class="space-y-6">
          <h2 class="ui-section-title">{words.items.heading}</h2>
          <p class="ui-muted">{words.items.line}</p>
          {#each answers.topics as topic, t (t)}
            <fieldset class="ui-panel space-y-4">
              <legend class="ui-label">{topic.title}</legend>
              {#each topic.items as item, i (i)}
                <div class="space-y-2 item">
                  <p class="ui-label">{KIND_WORDS[item.kind].name}: <span class="ui-muted">{KIND_WORDS[item.kind].about}</span></p>
                  <label class="ui-label" for="item-title-{t}-{i}">{words.items.title}</label>
                  <input id="item-title-{t}-{i}" class="input w-full" type="text" bind:value={item.title} />
                  <label class="ui-label" for="item-summary-{t}-{i}">{words.items.summary}</label>
                  <input id="item-summary-{t}-{i}" class="input w-full" type="text" bind:value={item.summary} />
                  {#if item.kind === "link"}
                    <label class="ui-label" for="item-url-{t}-{i}">{words.items.url}</label>
                    <input id="item-url-{t}-{i}" class="input w-full" type="url" placeholder="https://" bind:value={item.url} />
                  {:else}
                    <p class="ui-muted">{words.items.pdfLater}</p>
                  {/if}
                  <IconPicker bind:icon={item.icon} usual={USUAL_ICON[item.kind]} label="{topic.title}, {item.title} icon" />
                  {#each problemsAt(t, i) as problem (problem.message)}<p role="alert">{problem.message}</p>{/each}
                  <button class="ui-button" type="button" onclick={() => topic.items.splice(i, 1)}>{words.items.remove} {item.title}</button>
                </div>
              {/each}
              <div class="flex flex-wrap gap-2">
                {#each STARTER_KINDS as kind (kind)}
                  <button class="ui-button" type="button" disabled={topic.items.length >= MAX_ITEMS} onclick={() => topic.items.push(newItem(kind))}>+ {KIND_WORDS[kind].add}</button>
                {/each}
              </div>
            </fieldset>
          {/each}
          <div class="flex justify-between">
            <button class="ui-button" type="button" onclick={back}>&larr; {words.back}</button>
            <button class="ui-button ui-button-primary" type="button" onclick={next}>{words.next} &rarr;</button>
          </div>
        </div>
      {:else}
        <CheckStep {answers} {findings} {problems} {downloading} {downloaded} {failure} ondownload={download} onback={back} />
      {/if}
    </div>
  </div>
</div>

<style>
  .item + .item { border-top: 1px solid var(--ui-border, currentColor); padding-top: var(--space-4); }
</style>
