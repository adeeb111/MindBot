import { identifier, list } from "./mir.ts";

export type CurriculumItem = {
  id: string;
  topics: string[];
  prerequisites: string[];
  expectedBytes: number;
};

type Result = { reported: number; unresolved: number };

/** Cooperative study queue. The host controls when a turn runs and supplies authorized material. */
export class Cortex {
  private readonly queue = new Map<string, CurriculumItem>();
  private readonly studied = new Set<string>();
  private readonly attempts = new Map<string, number>();
  private busy = false;

  enqueue(item: CurriculumItem): void {
    if (!item || !identifier(item.id) || !list(item.topics, 16) || !item.topics.every(identifier) ||
        !list(item.prerequisites, 16) || !item.prerequisites.every(identifier) ||
        item.prerequisites.includes(item.id) || !Number.isSafeInteger(item.expectedBytes) ||
        item.expectedBytes < 1 || item.expectedBytes > 65536 || this.queue.size >= 128 ||
        this.queue.has(item.id)) throw new Error("Invalid or duplicate curriculum item");
    this.queue.set(item.id, structuredClone(item));
  }

  next(topic: string | null, maxBytes: number): CurriculumItem | undefined {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 || maxBytes > 65536) {
      throw new Error("Invalid study byte budget");
    }
    const candidate = [...this.queue.values()].filter(item =>
      !this.studied.has(item.id) && (this.attempts.get(item.id) ?? 0) < 3 &&
      item.expectedBytes <= maxBytes && item.prerequisites.every(id => this.studied.has(id))
    ).sort((left, right) =>
      Number(topic !== null && right.topics.includes(topic)) -
      Number(topic !== null && left.topics.includes(topic)) ||
      left.expectedBytes - right.expectedBytes || left.id.localeCompare(right.id)
    )[0];
    return candidate && structuredClone(candidate);
  }

  async studyOne(
    topic: string | null,
    options: { maxBytes: number; foregroundIdle: () => boolean; signal?: AbortSignal },
    study: (item: CurriculumItem, signal?: AbortSignal) => Promise<Result>
  ) {
    if (this.busy || options.signal?.aborted || !options.foregroundIdle()) return undefined;
    const item = this.next(topic, options.maxBytes);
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
