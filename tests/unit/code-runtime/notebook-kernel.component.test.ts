// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeHost, inertFrames } from "../../support/runtime-kernel-harness.ts";
import { createNotebookKernel, runtimeForKernelLanguage } from "../../../packages/svelte/ui-components/src/learning-objects/content/notebook/notebook-kernel.svelte.ts";

/** One kernel per notebook, shared by its cells: Run all, Restart kernel and the status line. */

beforeEach(() => inertFrames());
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("which engine runs a notebook", () => {
  it("maps Jupyter kernel languages to the engines Tutors has, and the rest to none", () => {
    expect(runtimeForKernelLanguage("Python 3")).toBe("python");
    expect(runtimeForKernelLanguage("typescript")).toBe("typescript");
    expect(runtimeForKernelLanguage("JavaScript (Node)")).toBe("javascript");
    expect(runtimeForKernelLanguage("node")).toBe("javascript");
    expect(runtimeForKernelLanguage("deno")).toBe("javascript");
    expect(runtimeForKernelLanguage("R")).toBeNull();
    expect(runtimeForKernelLanguage(undefined)).toBeNull();
  });
});

describe("the notebook kernel", () => {
  it("downloads nothing for a language it cannot run", () => {
    const kernel = createNotebookKernel("julia");
    expect(kernel.runtime).toBeNull();
    expect(kernel.handle()).toBeNull();
  });

  it("starts one kernel on first use, reuses it, and reports its status", async () => {
    const kernel = createNotebookKernel("python");
    expect(kernel.phase).toBe("idle");
    const first = kernel.handle();
    expect(first).not.toBeNull();
    expect(kernel.handle()).toBe(first);
    expect(document.querySelectorAll("iframe")).toHaveLength(1);

    const host = fakeHost(document.body);
    host.reply({ type: "status", phase: "loading", detail: "Loading Python" });
    await vi.waitFor(() => expect(kernel.phase).toBe("loading"));
    expect(kernel.detail).toBe("Loading Python");
    host.reply({ type: "status", phase: "idle" });
    await vi.waitFor(() => expect(kernel.detail).toBe(""));

    kernel.restart();
    expect(host.restarted()).toBe(true);
    expect(kernel.phase).toBe("idle");
    kernel.dispose();
    expect(document.querySelectorAll("iframe")).toHaveLength(0);
  });

  it("numbers executions, and starts again after a restart", () => {
    const kernel = createNotebookKernel("python");
    expect(kernel.nextExecutionCount()).toBe(1);
    expect(kernel.nextExecutionCount()).toBe(2);
    kernel.restart();
    expect(kernel.nextExecutionCount()).toBe(1);
  });

  it("runs every registered cell in order, one at a time, and ignores a second Run all meanwhile", async () => {
    const kernel = createNotebookKernel("python");
    const order: string[] = [];
    let release: () => void = () => {};
    const slow = () => new Promise<void>((resolve) => (release = () => (order.push("a"), resolve())));
    kernel.register(slow);
    const unregister = kernel.register(async () => void order.push("gone"));
    kernel.register(async () => void order.push("b"));
    unregister();
    unregister();

    const running = kernel.runAll();
    expect(kernel.busy).toBe(true);
    await kernel.runAll();
    release();
    await running;
    expect(order).toEqual(["a", "b"]);
    expect(kernel.busy).toBe(false);
  });
});
