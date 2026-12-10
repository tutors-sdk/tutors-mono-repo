<script lang="ts">
  import type { Scorm } from "@tutors/tutors-model-lib";
  import { scormPlayerUrl } from "./scorm-player";

  interface Props {
    lo: Scorm;
  }
  let { lo }: Props = $props();

  // The package plays on the course's own host, in the player page the generator writes beside it, never on the
  // reader's origin: it is a course author's script, and here it would run as the signed-in student. Progress is
  // kept in the learner's browser on that host.
  const player = $derived(scormPlayerUrl(lo.scorm));
  let fullscreen = $state(false);
</script>

{#if !player}
  <p class="ui-empty" role="status">No SCORM package is published with this learning object.</p>
{:else}
  <div class="scorm" class:fullscreen>
    <div class="scorm-bar">
      <span class="ui-eyebrow">SCORM {lo.scormVersion}</span>
      <span class="ui-muted">Progress is kept in this browser.</span>
      <button class="ui-button" onclick={() => (fullscreen = !fullscreen)} aria-pressed={fullscreen}>{fullscreen ? "Minimise" : "Full screen"}</button>
    </div>
    <iframe src={player} title={lo.title} sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads" allowfullscreen></iframe>
  </div>
{/if}

<style>
  .scorm { display: flex; flex-direction: column; border: 1px solid var(--ui-border); border-radius: var(--radius-card); overflow: hidden; }
  .scorm.fullscreen { position: fixed; inset: 0; z-index: 50; border-radius: 0; background: var(--ui-canvas); }
  .scorm-bar { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--ui-border); }
  .scorm-bar button { margin-left: auto; }
  iframe { width: 100%; height: 80vh; border: 0; }
  .scorm.fullscreen iframe { flex: 1; height: auto; }
</style>
