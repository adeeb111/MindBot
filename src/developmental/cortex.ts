import { fields, identifier, list } from "./mir.ts";
import type { ResourceDecision } from "./resources.ts";

export type CurriculumItem = {
  id: string;
  topics: string[];
  prerequisites: string[];
  expectedBytes: number;
};

export type CurriculumRecord = { item: CurriculumItem; attempts: number; studied: boolean };

type Result = { reported: number; unresolved: number };
const score = (item: CurriculumItem, priorities: Record<string, number>) =>
  item.topics.reduce((sum, t) => sum + (Object.hasOwn(priorities, t) && Number.isFinite(priorities[t]) ? priorities[t] : 0), 0);

/** Cooperative study queue. The host controls when a turn runs and supplies authorized material. */
export class Cortex {
  private readonly queue = new Map<string, CurriculumItem>();
  private readonly studied = new Set<string>();
  private readonly attempts = new Map<string, number>();
  private busy = false;

  restore(records: CurriculumRecord[]): void {
    if (this.busy || !list(records, 128)) throw new Error("Invalid curriculum snapshot");
    const next = new Cortex();
    for (const record of records) {
      if (!fields(record, "item", "attempts", "studied") || !Number.isSafeInteger(record.attempts) ||
          record.attempts < 0 || record.attempts > 3 || typeof record.studied !== "boolean" ||
          (record.studied && !record.attempts)) throw new Error("Invalid curriculum progress");
      next.enqueue(record.item);
      next.attempts.set(record.item.id, record.attempts);
      if (record.studied) next.studied.add(record.item.id);
    }
    this.queue.clear();
    this.studied.clear();
    this.attempts.clear();
    for (const [id, item] of next.queue) this.queue.set(id, item);
    for (const id of next.studied) this.studied.add(id);
    for (const [id, count] of next.attempts) this.attempts.set(id, count);
  }

  snapshot(): CurriculumRecord[] {
    return [...this.queue.values()].map(item => ({
      item: structuredClone(item), attempts: this.attempts.get(item.id) ?? 0, studied: this.studied.has(item.id)
    }));
  }

  enqueue(item: CurriculumItem): void {
    if (!item || !identifier(item.id) || !list(item.topics, 16) || !item.topics.every(identifier) ||
        !list(item.prerequisites, 16) || !item.prerequisites.every(identifier) ||
        item.prerequisites.includes(item.id) || !Number.isSafeInteger(item.expectedBytes) ||
        item.expectedBytes < 1 || item.expectedBytes > 65536 || this.queue.size >= 128 ||
        this.queue.has(item.id)) throw new Error("Invalid or duplicate curriculum item");
    this.queue.set(item.id, structuredClone(item));
  }

  /** priorities: topic scores (see resources.ts priorities()); higher goes first after the requested topic. */
  next(topic: string | null, maxBytes: number, priorities: Record<string, number> = {}): CurriculumItem | undefined {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 || maxBytes > 65536) {
      throw new Error("Invalid study byte budget");
    }
    const candidate = [...this.queue.values()].filter(item =>
      !this.studied.has(item.id) && (this.attempts.get(item.id) ?? 0) < 3 &&
      item.expectedBytes <= maxBytes && item.prerequisites.every(id => this.studied.has(id))
    ).sort((left, right) =>
      Number(topic !== null && right.topics.includes(topic)) -
      Number(topic !== null && left.topics.includes(topic)) ||
      score(right, priorities) - score(left, priorities) ||
      left.expectedBytes - right.expectedBytes || left.id.localeCompare(right.id)
    )[0];
    return candidate && structuredClone(candidate);
  }

  async studyOne(
    topic: string | null,
    options: { maxBytes: number; foregroundIdle: () => boolean; signal?: AbortSignal;
      /** Device budgets; study waits when this says no. */
      resources?: () => ResourceDecision; onWait?: (reason: string) => void; priorities?: Record<string, number> },
    study: (item: CurriculumItem, signal?: AbortSignal) => Promise<Result>
  ) {
    if (this.busy || options.signal?.aborted || !options.foregroundIdle()) return undefined;
    const decision = options.resources?.();
    if (decision && !decision.ok) { options.onWait?.(decision.reason); return undefined; }
    const item = this.next(topic, options.maxBytes, options.priorities);
    if (!item) return undefined;
    this.busy = true;
    this.attempts.set(item.id, (this.attempts.get(item.id) ?? 0) + 1);
    try {
      const result = await study(item, options.signal);
      if (result.reported > 0) this.studied.add(item.id);
      return { item: item.id, ...result };
    } finally {
      this.busy = false;
    }
  }
}
