// MIR v1 uses explicit references, units and modalities. Validation does not infer truth.
export type EntityReference =
  | { kind: "entity" | "class"; id: string }
  | { kind: "unresolved"; label: string }
  | { kind: "variable"; name: string };

export type Value = EntityReference
  | { kind: "quantity"; value: number; unit: string }
  | { kind: "interval"; start: number; end: number }
  | Proposition;

export type Proposition =
  | { kind: "relation" | "event" | "action"; name: string; roles: { name: string; value: Value }[] }
  | { kind: "conditional"; premise: Proposition; conclusion: Proposition; unless?: Proposition[] }
  /** Someone's belief, knowledge, intention, wish or doubt about a proposition. The content is not asserted. */
  | { kind: "attitude"; attitude: "believes" | "knows" | "intends" | "wants" | "doubts"; holder: EntityReference; content: Proposition }
  | { kind: "quantified"; quantifier: "all" | "some"; variable: string; domain: EntityReference; body: Proposition }
  | { kind: "statement"; polarity: "positive" | "negative"; modality: "asserted" | "reported" | "possible" | "hypothetical" | "unknown"; scope: string; content: Proposition; time?: TimeRef };

/** When a statement holds: a tense relative to when it was said, or an interval in seconds since the epoch. */
export type TimeRef = { kind: "tense"; tense: "past" | "present" | "future" } | { kind: "interval"; start: number; end: number };

export type Meaning = { version: 1; proposition: Proposition };

export const identifier = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 128 && !value.startsWith("$");

export function fields(value: unknown, ...keys: string[]): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return (prototype === Object.prototype || prototype === null) &&
    Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
}

export function list(value: unknown, max: number): value is unknown[] {
  return Array.isArray(value) && value.length <= max &&
    Object.keys(value).length === value.length &&
    Array.from({ length: value.length }, (_, index) => Object.hasOwn(value, index)).every(Boolean);
}

function reference(value: unknown, bindings: ReadonlySet<string>): value is EntityReference {
  return (fields(value, "kind", "id") && (value.kind === "entity" || value.kind === "class") && identifier(value.id)) ||
    (fields(value, "kind", "label") && value.kind === "unresolved" && identifier(value.label)) ||
    (fields(value, "kind", "name") && value.kind === "variable" && identifier(value.name) && bindings.has(value.name));
}

function time(value: unknown): boolean {
  return (fields(value, "kind", "tense") && value.kind === "tense" && ["past", "present", "future"].includes(value.tense as string)) ||
    (fields(value, "kind", "start", "end") && value.kind === "interval" && Number.isSafeInteger(value.start) &&
      Number.isSafeInteger(value.end) && (value.start as number) <= (value.end as number));
}

export function validateMeaning(input: unknown): input is Meaning {
  let remaining = 256;

  function proposition(value: unknown, depth: number, bindings: ReadonlySet<string>): boolean {
    if (depth > 12 || --remaining < 0) return false;
    if (fields(value, "kind", "name", "roles") &&
        (value.kind === "relation" || value.kind === "event" || value.kind === "action")) {
      if (!identifier(value.name) || !list(value.roles, 16) || value.roles.length === 0) return false;
      const names = new Set<string>();
      for (const role of value.roles) {
        if (!fields(role, "name", "value") || !identifier(role.name) || names.has(role.name) ||
            !argument(role.value, depth + 1, bindings)) return false;
        names.add(role.name);
      }
      return true;
    }
    if ((fields(value, "kind", "premise", "conclusion") || fields(value, "kind", "premise", "conclusion", "unless")) && value.kind === "conditional") {
      if (Object.hasOwn(value, "unless") && (!list(value.unless, 8) || !value.unless.length ||
          !value.unless.every(u => proposition(u, depth + 1, bindings)))) return false;
      return proposition(value.premise, depth + 1, bindings) && proposition(value.conclusion, depth + 1, bindings);
    }
    if (fields(value, "kind", "attitude", "holder", "content") && value.kind === "attitude") {
      return ["believes", "knows", "intends", "wants", "doubts"].includes(value.attitude as string) &&
        reference(value.holder, bindings) && value.holder.kind !== "class" && proposition(value.content, depth + 1, bindings);
    }
    if (fields(value, "kind", "quantifier", "variable", "domain", "body") && value.kind === "quantified") {
      return (value.quantifier === "all" || value.quantifier === "some") && identifier(value.variable) &&
        !bindings.has(value.variable) && reference(value.domain, bindings) && value.domain.kind === "class" &&
        proposition(value.body, depth + 1, new Set([...bindings, value.variable]));
    }
    if ((fields(value, "kind", "polarity", "modality", "scope", "content") || fields(value, "kind", "polarity", "modality", "scope", "content", "time")) && value.kind === "statement") {
      if (Object.hasOwn(value, "time") && !time(value.time)) return false;
      return (value.polarity === "positive" || value.polarity === "negative") && identifier(value.scope) &&
        ["asserted", "reported", "possible", "hypothetical", "unknown"].some(item => item === value.modality) &&
        proposition(value.content, depth + 1, bindings);
    }
    return false;
  }

  function argument(value: unknown, depth: number, bindings: ReadonlySet<string>): boolean {
    if (reference(value, bindings)) return true;
    if (fields(value, "kind", "value", "unit") && value.kind === "quantity") {
      return typeof value.value === "number" && Number.isFinite(value.value) && identifier(value.unit);
    }
    if (fields(value, "kind", "start", "end") && value.kind === "interval") {
      return typeof value.start === "number" && typeof value.end === "number" &&
        Number.isSafeInteger(value.start) && Number.isSafeInteger(value.end) && value.start <= value.end;
    }
    return proposition(value, depth, bindings);
  }

  return fields(input, "version", "proposition") && input.version === 1 &&
    proposition(input.proposition, 0, new Set());
}

export type Atom = { relation: string; args: string[] };

export function validateAtom(value: unknown): asserts value is Atom {
  if (!fields(value, "relation", "args") || !identifier(value.relation) ||
      !list(value.args, 4) || value.args.length === 0 || !value.args.every(identifier)) {
    throw new Error("Invalid atom");
  }
}
