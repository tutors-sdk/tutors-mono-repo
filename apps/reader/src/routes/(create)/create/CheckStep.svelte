<script lang="ts">
  import type { Finding } from "@tutors/course-rules";
  import Findings from "@tutors/ui-components/validation/Findings.svelte";
  import {
    describeStarter,
    iconOf,
    KIND_WORDS,
    STARTER_WORDS,
    STUDIO_GUIDE,
    STUDIO_INSTALLERS,
    waitingForPdfs,
    type StarterAnswers,
    type StarterProblem
  } from "@tutors/tutors-create/starter";
  import StarterCard from "./StarterCard.svelte";

  type Props = {
    answers: StarterAnswers;
    /** What tutors validate says about the course's files; null while the check runs. */
    findings: Finding[] | null;
    /** What stops the course being made, named where it is. */
    problems: StarterProblem[];
    downloading: boolean;
    /** The .zip's name once it has downloaded. */
    downloaded: string | null;
    failure: string;
    ondownload: () => void;
    onback: () => void;
  };
  const { answers, findings, problems, downloading, downloaded, failure, ondownload, onback }: Props = $props();

  const waiting = $derived(waitingForPdfs(answers));
</script>

<div class="space-y-6">
  <h2 class="ui-section-title">{STARTER_WORDS.check.heading}</h2>
  <p class="ui-muted">{STARTER_WORDS.check.line}</p>

  <section aria-label="The course as Tutors shows it" class="space-y-4">
    <div class="cards">
      <StarterCard icon={iconOf(answers.icon, "course")} title={answers.courseName} summary={answers.lecturerName} kind="Course" />
    </div>
    <p>{answers.courseName.trim()}: {describeStarter(answers)}.</p>
    {#each answers.topics as topic, t (t)}
      <div class="space-y-2">
        <h3 class="ui-label">{topic.title}</h3>
        <div class="cards">
          <StarterCard icon={iconOf(topic.icon, "topic")} title={topic.title} summary={topic.summary} kind="Topic" />
          {#each topic.items as item, i (i)}
            <StarterCard icon={iconOf(item.icon, item.kind)} title={item.title} summary={item.summary} kind={KIND_WORDS[item.kind].name} />
          {/each}
        </div>
      </div>
    {/each}
  </section>

  {#if problems.length > 0}
    <ul role="alert" class="problems">
      {#each problems as problem, p (p)}<li>{problem.message}</li>{/each}
    </ul>
  {:else if findings === null}
    <p class="ui-muted">Checking the course…</p>
  {:else}
    <Findings {findings} />
  {/if}

  {#if waiting.length > 0}
    <section aria-labelledby="waiting-heading" class="space-y-2">
      <h3 id="waiting-heading" class="ui-label">{STARTER_WORDS.check.waiting}</h3>
      <ul class="waiting">
        {#each waiting as place (place.folder)}
          <li><code>{place.folder}/</code>: the {KIND_WORDS[place.kind].name.toLowerCase()} for "{place.title}"</li>
        {/each}
      </ul>
    </section>
  {/if}

  <div class="space-y-2">
    <button class="ui-button ui-button-primary" disabled={problems.length > 0 || downloading} onclick={ondownload}>
      {downloading ? STARTER_WORDS.check.downloading : STARTER_WORDS.check.download}
    </button>
    {#if downloaded !== null}<p role="status">{STARTER_WORDS.check.downloaded(downloaded)}</p>{/if}
    {#if failure !== ""}<p role="alert">{failure}</p>{/if}
  </div>

  <section aria-labelledby="studio-heading" class="ui-panel space-y-2">
    <h3 id="studio-heading" class="ui-label">{STARTER_WORDS.studio.heading}</h3>
    <p>{STARTER_WORDS.studio.line}</p>
    <ul>
      {#each STUDIO_INSTALLERS as installer (installer.url)}
        <li><a class="underline" href={installer.url}>Tutors Studio for {installer.system}</a></li>
      {/each}
    </ul>
    <p><a class="underline" href={STUDIO_GUIDE} target="_blank" rel="noopener noreferrer">{STARTER_WORDS.studio.guide}</a></p>
  </section>

  <div class="flex justify-start">
    <button class="ui-button" onclick={onback}>&larr; {STARTER_WORDS.back}</button>
  </div>
</div>

<style>
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr)); gap: var(--space-2); }
  .waiting, .problems { list-style: disc; padding-left: 1.25rem; }
</style>
