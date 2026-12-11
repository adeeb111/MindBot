/* The MindBot V2 SDK: one stable, versioned surface for apps.
   Apps import from here, not from the files behind it, so those files can change without breaking an app. The
   surface follows semantic versioning: SDK_VERSION's major number changes when anything here is removed or changes
   shape; tests/sdk-surface.test.ts holds the list of names and fails when it changes without a version change.
   Everything here runs in a browser and in Node. Calls that may take a while take an AbortSignal. */
import { MindBotV2, type Snapshot } from "../developmental/v2.ts";
import { installAll, installPackage, installedPackages, rollbackPackage, uninstallPackage, validatePackage, packageDigest } from "../developmental/package.ts";
import { Perception, unitsToObservations } from "./perception.ts";
import { formatOf, readFormat, slideUnits, tableUnits } from "./formats.ts";
import { abduce, analogy, bayes, causalStatus, classify, combineReports, compare, conditionKind, counterfactual, deduce, induce, intervalRelation, isCircular, partOf, tenseOf } from "../developmental/reasoning.ts";
import { assess } from "../developmental/truth.ts";
import { applyRule, checkRule, compileRules } from "../developmental/compiler.ts";
import { Library, readProse } from "../developmental/paragraphs.ts";
import { due, level, newCard, retention, review } from "../developmental/spaced.ts";
import { mayStudy, priorities, DEFAULT_POLICY } from "../developmental/resources.ts";
import { Cortex } from "../developmental/cortex.ts";
import { sleep } from "../developmental/sleep.ts";
import { direction, findIdioms, languageRuns, learnAffixes, segmentWord } from "../developmental/langtools.ts";
import { Conversation } from "../developmental/conversation.ts";
import { execute, plan, validateProcedure } from "../developmental/plan.ts";
import { MentorDesk } from "../developmental/mentor.ts";
import { Genesis } from "../developmental/genesis.ts";

export const SDK_VERSION = "2.0.0";

export type Store = { load(): Promise<Snapshot | null>; save(snapshot: Snapshot): Promise<void> };

/** Opens a mind on the app's own store. Each app keeps its own store; nothing is shared between apps. */
async function open(store: Store, options: { signal?: AbortSignal } = {}): Promise<MindBotV2> {
  options.signal?.throwIfAborted();
  const mind = new MindBotV2(store);
  await mind.open();
  return mind;
}

/** A store that keeps everything in memory, for tests and short sessions. */
function memoryStore(): Store {
  let saved: Snapshot | null = null;
  return { load: async () => (saved ? structuredClone(saved) : null), save: async s => { saved = structuredClone(s); } };
}

export const MindBot = Object.freeze({
  version: SDK_VERSION,
  open,
  memoryStore,
  packages: Object.freeze({ install: installPackage, installAll, rollback: rollbackPackage, uninstall: uninstallPackage, installed: installedPackages, validate: validatePackage, digest: packageDigest }),
  perception: Object.freeze({ Perception, readFormat, formatOf, tableUnits, slideUnits, toObservations: unitsToObservations }),
  reasoning: Object.freeze({ deduce, induce, abduce, analogy, counterfactual, conditionKind, partOf, compare, classify, causalStatus, isCircular, intervalRelation, tenseOf, bayes, combineReports }),
  units: Object.freeze({ convert: Genesis.convertMeasure, combine: Genesis.combine, dimensions: Genesis.dimensions }),
  truth: Object.freeze({ assess }),
  compiler: Object.freeze({ compile: compileRules, apply: applyRule, check: checkRule }),
  scholar: Object.freeze({ Library, read: readProse }),
  academy: Object.freeze({ newCard, review, due, retention, level }),
  study: Object.freeze({ Cortex, mayStudy, priorities, defaultPolicy: DEFAULT_POLICY, sleep }),
  language: Object.freeze({ direction, runs: languageRuns, learnAffixes, segmentWord, findIdioms }),
  conversation: Object.freeze({ Conversation }),
  procedures: Object.freeze({ plan, execute, validate: validateProcedure }),
  mentor: Object.freeze({ MentorDesk }),
});

export type { MindBotV2, Snapshot };
export type { EducationPackage, SignedPackage, InstallOptions } from "../developmental/package.ts";
export type { Unit, Grant, Budget, SourceInput, OcrAdapter } from "./perception.ts";
export type { FormatInput, StructuredUnit } from "./formats.ts";
export type { Procedure, Step, Hooks } from "../developmental/plan.ts";
export type { Teacher, DeskPolicy, Verdict } from "../developmental/mentor.ts";
export type { Lexicon, Turn } from "../developmental/conversation.ts";
