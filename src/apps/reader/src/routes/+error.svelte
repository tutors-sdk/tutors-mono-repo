<script lang="ts">
  import { page } from "$app/state";
  import { afterNavigate } from "$app/navigation";
  import ErrorView from "../lib/ErrorView.svelte";

  let from = $state<string | null>(null);

  /** The reader page this browser tab arrived from, when it was a full page load; null from anywhere else. */
  function referringPage(): string | null {
    if (!document.referrer) return null;
    const referrer = new URL(document.referrer);
    return referrer.origin === location.origin ? referrer.pathname : null;
  }

  afterNavigate((navigation) => {
    from = navigation.type === "enter" ? referringPage() : (navigation.from?.url?.pathname ?? null);
  });
</script>

<ErrorView status={page.status} message={page.error?.message} courseId={page.error?.courseId} address={page.url.pathname} {from} />
