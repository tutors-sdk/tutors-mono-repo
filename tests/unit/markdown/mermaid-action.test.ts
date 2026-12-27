// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { mermaidify } from "../../../src/services/course/src/markdown/services/mermaid-action.ts";

describe("mermaidify when drawing fails outside a single diagram", () => {
  it("absorbs the failure, on first draw and on update, instead of rejecting unhandled", async () => {
    // A failure before any one diagram is reached (finding the blocks, loading or starting mermaid)
    // used to escape as an unhandled rejection; the per-diagram try/catch never saw it.
    const node = {
      querySelectorAll: vi.fn(() => {
        throw new Error("detached");
      })
    } as unknown as HTMLElement;
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    vi.stubGlobal("requestAnimationFrame", (draw: () => void) => draw());
    try {
      const action = mermaidify(node);
      action.update?.(undefined);
      await new Promise((settle) => setTimeout(settle, 20));
      expect(node.querySelectorAll).toHaveBeenCalledTimes(2);
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
      vi.unstubAllGlobals();
    }
  });
});
