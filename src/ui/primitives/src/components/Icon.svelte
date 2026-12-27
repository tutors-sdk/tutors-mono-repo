<script lang="ts">
  import { themeService } from "@tutors/themes";
  import { t } from "@tutors/i18n";
  import Icon from "@iconify/svelte";
  import { Portal, Tooltip } from "@skeletonlabs/skeleton-svelte";
  import "../_safelist.svelte";
  import type { ComponentProps } from "svelte";

  /** What Skeleton hands the snippet that draws a tooltip's trigger. */
  type TriggerAttributes = Parameters<NonNullable<ComponentProps<typeof Tooltip.Trigger>["element"]>>[0];

  interface Props {
    type?: string;
    icon?: string;
    color?: string;
    link?: string;
    target?: string;
    width?: string;
    height?: string;
    tip?: string;
    text?: string;
    ariaLabel?: string;
  }

  let { type = "", icon = "", color = "", link = "", target = "", width = "", height = "20", tip = "", text = "", ariaLabel = "" }: Props = $props();

  const label = $derived(target === "_blank" ? `${tip} ${t("a11y.newWindow")}` : tip);

  const colorMap: Record<string, string> = {
    primary: "var(--color-primary-500)",
    secondary: "var(--color-secondary-500)",
    tertiary: "var(--color-tertiary-500)",
    info: "var(--color-primary-500)",
    success: "var(--color-success-500)",
    warning: "var(--color-warning-500)",
    error: "var(--color-error-500)",
    surface: "var(--color-surface-500)"
  };

  function legacyIconColour(colourInput: string) {
    return colorMap[colourInput] || "var(--color-primary-500)";
  }
</script>

{#snippet displayIcon()}
  {#if type}
    {#if link}
      <a class="icon-link" {target} href={link} aria-label={ariaLabel || label || undefined} rel={target === "_blank" ? "noopener noreferrer" : undefined}>
        <Icon icon={themeService.getIcon(type).type} color={legacyIconColour(themeService.getIcon(type).color)} {width} {height} aria-hidden="true" />
        {text}
      </a>
    {:else}
      <Icon icon={themeService.getIcon(type).type} color={legacyIconColour(themeService.getIcon(type).color)} {width} {height} />
    {/if}
  {:else if link}
    <a {target} href={link} aria-label={ariaLabel || label || undefined} rel={target === "_blank" ? "noopener noreferrer" : undefined}>
      <Icon {icon} {color} {width} {height} aria-hidden="true" />
    </a>
  {:else}
    <Icon {icon} {color} {width} {height} />
  {/if}
{/snippet}

{#snippet tooltipTrigger(attrs: TriggerAttributes)}
  <!-- Skeleton types these for its default <button>; the trigger here is a <span>, which takes the same attributes at run time. -->
  <span {...attrs as Record<string, unknown>}>
    {@render displayIcon()}
  </span>
{/snippet}

{#if label}
  <Tooltip>
    <Tooltip.Trigger element={tooltipTrigger} />
    <Portal>
      <Tooltip.Positioner>
        <Tooltip.Content class="paper-tooltip">
          {label}
        </Tooltip.Content>
      </Tooltip.Positioner>
    </Portal>
  </Tooltip>
{:else}
  {@render displayIcon()}
{/if}

<style>
  .icon-link { display: inline-flex; align-items: center; gap: var(--space-2); min-height: 44px; padding: var(--space-2); border-radius: var(--radius-control); color: var(--ui-ink); }
  .icon-link:hover { background: var(--ui-selected); }
  :global(.paper-tooltip) { z-index: 9999; max-width: 28rem; padding: var(--space-2) var(--space-3); border: 1px solid var(--ui-border); border-radius: var(--radius-control); background: var(--ui-surface); color: var(--ui-ink); font-size: var(--font-label); box-shadow: 0 12px 32px #0000001a; }
</style>
