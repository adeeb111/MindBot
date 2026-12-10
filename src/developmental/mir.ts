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
  | { kind: "conditional"; premise: Proposition; conclusion: Proposition }
  | { kind: "quantified"; quantifier: "all" | "some"; variable: string; domain: EntityReference; body: Proposition }
  | { kind: "statement"; polarity: "positive" | "negative"; modality: "asserted" | "reported" | "possible" | "hypothetical" | "unknown"; scope: string; content: Proposition };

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
    if (fields(value, "kind", "premise", "conclusion") && value.kind === "conditional") {
      return proposition(value.premise, depth + 1, bindings) && proposition(value.conclusion, depth + 1, bindings);
    }
    if (fields(value, "kind", "quantifier", "variable", "domain", "body") && value.kind === "quantified") {
      return (value.quantifier === "all" || value.quantifier === "some") && identifier(value.variable) &&
        !bindings.has(value.variable) && reference(value.domain, bindings) && value.domain.kind === "class" &&
        proposition(value.body, depth + 1, new Set([...bindings, value.variable]));
    }
    if (fields(value, "kind", "polarity", "modality", "scope", "content") && value.kind === "statement") {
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
