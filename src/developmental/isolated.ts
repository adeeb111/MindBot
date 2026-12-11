// Enforced limits for work that may not stop by itself (audit MB-R36). Node only.
//
// Budgets and abort signals elsewhere in MindBot are cooperative: they stop waiting, and well-behaved code stops
// working. Code that ignores its signal (a parser stuck on a hostile file, a third-party adapter) keeps using CPU and
// memory. runIsolated runs such work in a worker thread with a memory cap and kills the thread when time runs out or
// the caller aborts. Killing the thread stops the work itself, not only the wait for it.
import { Worker } from "node:worker_threads";
import { pathToFileURL } from "node:url";

export type IsolatedLimits = {
  /** Wall-clock limit; the worker is terminated when it passes. */
  timeoutMs: number;
  /** Heap cap for the worker (V8 old generation). Going over ends the worker. */
  memoryMB?: number;
  signal?: AbortSignal;
};
export class IsolatedStop extends Error {
  readonly reason: "timeout" | "memory-limit" | "aborted" | "crashed";
  constructor(reason: "timeout" | "memory-limit" | "aborted" | "crashed", detail?: string) {
    super("Isolated work stopped: " + reason + (detail ? " (" + detail + ")" : ""));
    this.reason = reason;
  }
}

const BOOT = `
const { parentPort, workerData } = require("node:worker_threads");
import(workerData.module).then(m => {
  const fn = m[workerData.name];
  if (typeof fn !== "function") throw new Error("No exported function " + workerData.name);
  return fn(...workerData.args);
}).then(value => parentPort.postMessage({ ok: true, value }), error => parentPort.postMessage({ ok: false, error: String(error && error.message || error) }));
`;

/** Run an exported function of a module in its own thread. Arguments and the result must be structured-cloneable.
 *  The module path is resolved by the caller; nothing here takes a path from document content. */
export function runIsolated<T>(modulePath: string | URL, name: string, args: unknown[], limits: IsolatedLimits): Promise<T> {
  if (!Number.isFinite(limits.timeoutMs) || limits.timeoutMs <= 0) return Promise.reject(new Error("Invalid time limit"));
  if (limits.memoryMB !== undefined && (!Number.isFinite(limits.memoryMB) || limits.memoryMB < 8)) return Promise.reject(new Error("Invalid memory limit"));
  if (limits.signal?.aborted) return Promise.reject(new IsolatedStop("aborted"));
  const module = typeof modulePath === "string" ? pathToFileURL(modulePath).href : modulePath.href;
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(BOOT, {
      eval: true, workerData: { module, name, args },
      ...(limits.memoryMB ? { resourceLimits: { maxOldGenerationSizeMb: limits.memoryMB, maxYoungGenerationSizeMb: Math.max(4, Math.floor(limits.memoryMB / 8)) } } : {})
    });
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(watch);
      limits.signal?.removeEventListener("abort", onAbort);
      fn();
      void worker.terminate();
    };
    const timer = setTimeout(() => finish(() => reject(new IsolatedStop("timeout"))), limits.timeoutMs);
    /* V8 does not count large objects (big arrays, buffers) against the old-generation cap promptly: a worker capped
       at 32 MB was seen holding gigabytes before it was stopped. So the heap is also measured, and the worker is
       ended as soon as it holds more than its cap allows. */
    const cap = (limits.memoryMB ?? 0) * 1.25 * 1048576;
    const measure = (worker as Worker & { getHeapStatistics?: () => Promise<{ used_heap_size: number }> }).getHeapStatistics;
    let measuring = false;
    const watch = limits.memoryMB && typeof measure === "function" ? setInterval(() => {
      if (measuring) return;
      measuring = true;
      measure.call(worker).then(s => { if (s.used_heap_size > cap) finish(() => reject(new IsolatedStop("memory-limit", "heap over cap"))); },
        () => undefined).finally(() => { measuring = false; });
    }, 25) : undefined;
    const onAbort = () => finish(() => reject(new IsolatedStop("aborted")));
    limits.signal?.addEventListener("abort", onAbort, { once: true });
    worker.once("message", (m: { ok: boolean; value?: T; error?: string }) =>
      finish(() => m.ok ? resolve(m.value as T) : reject(new Error(m.error))));
    worker.once("error", (e: Error & { code?: string }) =>
      finish(() => reject(new IsolatedStop(e.code === "ERR_WORKER_OUT_OF_MEMORY" ? "memory-limit" : "crashed", e.message))));
    worker.once("exit", code => finish(() => reject(new IsolatedStop("crashed", "exit " + code))));
  });
}
