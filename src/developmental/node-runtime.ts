import type { SemanticMemory } from "./semantic.ts";
import { openResourceReader } from "./resource-reader.ts";
import { connectTeacher, type TeacherEndpoint } from "./teacher-endpoint.ts";
import { openQualification, type ReleasePolicy } from "./qualification.ts";
import { Cortex } from "./cortex.ts";
import { createHash } from "node:crypto";
import { MindBotV2 } from "./v2.ts";
import { studyDocument, studyTaxonomy, type Document, type Extraction } from "./study.ts";
import { SQLiteStore } from "./sqlite-store.ts";

export type { Document, Extraction } from "./study.ts";

export type RuntimeOptions = {
  host?: string;
  teacherOrigins?: readonly string[];
  releases?: ReleasePolicy;
  database: string;
  namespace: string;
};

/** Explicit-input SDK entry point for the Node research runtime. */
export async function openResearchRuntime(options: RuntimeOptions) {
  const store = new SQLiteStore(options.database, options.namespace);
  const engine = new MindBotV2(store);
  try {
    await engine.open();
  } catch (error) {
    store.close();
    throw error;
  }
  const digest = (text: string) => createHash("sha256").update(text).digest("hex");
  const namespace = options.namespace;
  const host = options.host ?? options.namespace;
  const teacherOrigins = [...(options.teacherOrigins ?? [])];
  const runtime = {
    connectLocalResources(resources: Parameters<typeof openResourceReader>[0], localTransport: Parameters<typeof openResourceReader>[1]) {
      const reader = openResourceReader(resources,localTransport);
      return { disable: reader.disable, async study(source: string, revision: string, curriculum: string, signal?: AbortSignal) {
        const document = await reader.read(source,revision,signal);
        return studyTaxonomy(engine,document,curriculum,digest);
      }};
    },
    connectTeacher: (endpoint: TeacherEndpoint) => connectTeacher(engine, host, teacherOrigins, endpoint),
    engine,
    dependents: (source: string, revision: string, evidence: string) => store.dependents(source, revision, evidence),
    qualifiedQuery: options.releases ? openQualification(engine, namespace, options.releases) : undefined,
    cortex: new Cortex(),
    importSemanticSource(memory: SemanticMemory, source: string, revision: string) {
      const records = memory.exportSource(source,revision);
      const meanings = records.map(record => ({...record,source,revision}));
      return engine.replaceSource({source,revision,digest:digest(JSON.stringify(records))},[],meanings);
    },
    ingest: (document: Document, extract: (text: string) => readonly Extraction[]) =>
      studyDocument(engine, document, digest, extract),
    studyTaxonomy: (document: Document, curriculum: string) =>
      studyTaxonomy(engine, document, curriculum, digest),
    async studyNext(options: {
      topic: string | null; maxBytes: number; curriculum: string;
      idle: () => boolean; load: (source: string, signal?: AbortSignal) => Promise<Document>; signal?: AbortSignal;
    }) {
      if (!options.idle() || options.signal?.aborted) return null;
      const item = engine.nextStudy(options.topic, options.maxBytes);
      if (!item) return null;
      try {
        const document = await options.load(item.id, options.signal);
        if (!options.idle() || options.signal?.aborted) return null;
        if (document.source !== item.id || typeof document.text !== "string" ||
            Buffer.byteLength(document.text) > options.maxBytes) throw Error("Document outside study budget");
        return await studyTaxonomy(engine, { ...document, curriculumItem: item.id }, options.curriculum, digest,
          () => options.idle() && !options.signal?.aborted);
      } catch (error) {
        if (options.idle() && !options.signal?.aborted) await engine.recordFailedStudy(item.id);
        throw error;
      }
    },
    close() {
      engine.setMentor();
      store.close();
    }
  };
  type StudyOptions = Parameters<typeof runtime.studyNext>[0];
  type Mode = "awake" | "study" | "practice" | "reflect" | "sleep" | "examine";
  let active = false;
  return {
    ...runtime,
    async tick(mode: Mode, options: StudyOptions & {
      maxMillis: number; maxHeapBytes: number; maxCpuMicros: number;
    }) {
      if (!Number.isSafeInteger(options.maxMillis) || options.maxMillis < 1 || options.maxMillis > 30000 ||
          !Number.isSafeInteger(options.maxHeapBytes) || options.maxHeapBytes < 1 ||
          !Number.isSafeInteger(options.maxCpuMicros) || options.maxCpuMicros < 1) throw Error("Invalid turn budget");
      if (active || !options.idle() || options.signal?.aborted) return null;
      const start = performance.now(), cpu = process.cpuUsage();
      const idle = () => {
        const usage = process.cpuUsage(cpu);
        return options.idle() && !options.signal?.aborted && performance.now() - start < options.maxMillis &&
          usage.user + usage.system < options.maxCpuMicros && process.memoryUsage().heapUsed <= options.maxHeapBytes;
      };
      if (!idle()) return null;
      active = true;
      try {
        switch (mode) {
          case "awake": return { gap: engine.nextGap() };
          case "study": {
            const deadline = AbortSignal.timeout(options.maxMillis);
            const signal = options.signal ? AbortSignal.any([options.signal,deadline]) : deadline;
            return await runtime.studyNext({ ...options, idle, signal });
          }
          case "practice": return engine.nextExercise();
          case "reflect": {
            const snapshot = engine.exportSnapshot();
            const negative = new Set(snapshot.facts.filter(f => f.negative).map(f => JSON.stringify([f.atom.relation, f.atom.args])));
            const conflicts = new Map();
            for (const fact of snapshot.facts) {
              if (!idle()) break;
              const id = JSON.stringify([fact.atom.relation, fact.atom.args]);
              if (!fact.negative && negative.has(id)) conflicts.set(id, fact.atom);
            }
            return { conflicts: [...conflicts.values()], gap: engine.nextGap(),
              repeatedFailures: snapshot.curriculum?.filter(record => record.attempts >= 3 && !record.studied).map(record => record.item.id) ?? [] };
          }
          case "sleep": {
            const gaps = await engine.consolidate();
            const topic = options.topic ?? gaps[0]?.question.relation ?? null;
            return { gaps, review: engine.nextExercise(), nextStudy: engine.nextStudy(topic, options.maxBytes) };
          }
          case "examine": return { candidates: engine.candidates(), namespace };
          default: throw Error("Unknown cognitive mode");
        }
      } finally { active = false; }
    }
  };

}
