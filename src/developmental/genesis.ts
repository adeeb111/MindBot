// Built-in numerical operations have a closed unit vocabulary and no learned domain facts.
const units = {
  m: { dimension: "length", scale: 1 },
  km: { dimension: "length", scale: 1000 },
  cm: { dimension: "length", scale: 0.01 },
  s: { dimension: "time", scale: 1 },
  ms: { dimension: "time", scale: 0.001 },
  min: { dimension: "time", scale: 60 },
  kg: { dimension: "mass", scale: 1 },
  g: { dimension: "mass", scale: 0.001 },
  "1": { dimension: "scalar", scale: 1 }
} as const;

export type Unit = keyof typeof units;
export type Quantity = { value: number; unit: Unit };

function checkedValue(value: number): number {
  if (!Number.isFinite(value)) throw new Error("Quantity must be finite");
  return value;
}

/* Dimensional analysis (workstream 1). A unit expression such as "km/h", "kg*m/s^2" or "m^2" is reduced to a
   scale and powers of base dimensions, so any two expressions with the same dimensions convert. */
const BASE = ["m", "s", "kg", "A", "K", "mol", "bit"] as const;
type Dims = Record<(typeof BASE)[number], number>;
const none = (): Dims => ({ m: 0, s: 0, kg: 0, A: 0, K: 0, mol: 0, bit: 0 });
const named: Record<string, { scale: number; dims: Partial<Dims> }> = {
  "1": { scale: 1, dims: {} }, m: { scale: 1, dims: { m: 1 } }, km: { scale: 1000, dims: { m: 1 } }, cm: { scale: 0.01, dims: { m: 1 } },
  mm: { scale: 0.001, dims: { m: 1 } }, s: { scale: 1, dims: { s: 1 } }, ms: { scale: 0.001, dims: { s: 1 } }, min: { scale: 60, dims: { s: 1 } },
  h: { scale: 3600, dims: { s: 1 } }, day: { scale: 86400, dims: { s: 1 } }, kg: { scale: 1, dims: { kg: 1 } }, g: { scale: 0.001, dims: { kg: 1 } },
  mg: { scale: 1e-6, dims: { kg: 1 } }, A: { scale: 1, dims: { A: 1 } }, K: { scale: 1, dims: { K: 1 } }, mol: { scale: 1, dims: { mol: 1 } },
  N: { scale: 1, dims: { kg: 1, m: 1, s: -2 } }, J: { scale: 1, dims: { kg: 1, m: 2, s: -2 } }, W: { scale: 1, dims: { kg: 1, m: 2, s: -3 } },
  Hz: { scale: 1, dims: { s: -1 } }, L: { scale: 0.001, dims: { m: 3 } }, V: { scale: 1, dims: { kg: 1, m: 2, s: -3, A: -1 } },
  bit: { scale: 1, dims: { bit: 1 } }, B: { scale: 8, dims: { bit: 1 } }, kB: { scale: 8000, dims: { bit: 1 } }, MB: { scale: 8e6, dims: { bit: 1 } },
  GB: { scale: 8e9, dims: { bit: 1 } }, kbit: { scale: 1000, dims: { bit: 1 } }, Mbit: { scale: 1e6, dims: { bit: 1 } }, Gbit: { scale: 1e9, dims: { bit: 1 } }
};
export type Measure = { value: number; unit: string };
function parseUnit(expr: string): { scale: number; dims: Dims } {
  if (typeof expr !== "string" || !expr.length || expr.length > 64) throw Error("Unknown unit");
  const out = { scale: 1, dims: none() };
  const parts = expr.replace(/\s+/g, "").split(/(?=[*/])/);
  for (const part of parts) {
    const m = /^([*/]?)([A-Za-z1]+)(?:\^(-?\d))?$/.exec(part);
    const unit = m && Object.hasOwn(named, m[2]) ? named[m[2]] : undefined;
    if (!m || !unit) throw Error("Unknown unit");
    const power = (m[3] ? Number(m[3]) : 1) * (m[1] === "/" ? -1 : 1);
    out.scale *= unit.scale ** power;
    for (const [d, n] of Object.entries(unit.dims)) out.dims[d as keyof Dims] += n * power;
  }
  return out;
}
const sameDims = (a: Dims, b: Dims) => BASE.every(d => a[d] === b[d]);

export class Genesis {
  static readonly version = 2;
  /** What is built in versus what MindBot must acquire. Built-in means a mechanism, never domain content. */
  static readonly inventory = Object.freeze({
    version: 2,
    innate: [
      "deduction with exceptions and proofs", "circular-proof detection", "induction from positive and negative cases",
      "abduction as hypotheses", "structural analogy as candidates", "counterfactual evaluation without memory change",
      "necessary and sufficient conditions", "part-whole closure", "similarity and prototype classification",
      "causation versus correlation", "observed, inferred and assumed footing", "interval relations and tense",
      "dimensional analysis and unit conversion", "Bayesian update with independent sources",
      "Unicode script detection and segmentation"
    ],
    acquired: ["vocabulary", "grammar beyond packs", "domain facts", "domain rules", "procedures", "language constructions"]
  });
  /** Convert between any two unit expressions with the same dimensions, for example km/h to m/s. */
  static convertMeasure(measure: Measure, target: string): Measure {
    const from = parseUnit(measure?.unit), to = parseUnit(target);
    if (!sameDims(from.dims, to.dims)) throw Error("Incompatible dimensions");
    return { value: checkedValue(checkedValue(measure.value) * from.scale / to.scale), unit: target };
  }
  /** Multiply or divide two measures; the unit of the result is written from both, for example "km*h" or "m/s". */
  static combine(left: Measure, op: "*" | "/", right: Measure): Measure {
    parseUnit(left?.unit); parseUnit(right?.unit);
    if (op !== "*" && op !== "/") throw Error("Unknown operation");
    if (op === "/" && right.value === 0) throw Error("Division by zero");
    const value = op === "*" ? left.value * right.value : left.value / right.value;
    const r = right.unit.includes("/") || right.unit.includes("*") ? "(" + right.unit + ")" : right.unit;
    if (r.startsWith("(")) {
      /* Bracketed units are not parsed; reduce the right side to base units first. */
      const base = parseUnit(right.unit);
      const unit = left.unit + BASE.filter(d => base.dims[d]).map(d => (op === "*" ? (base.dims[d] > 0 ? "*" : "/") : (base.dims[d] > 0 ? "/" : "*")) + d + (Math.abs(base.dims[d]) > 1 ? "^" + Math.abs(base.dims[d]) : "")).join("");
      return { value: checkedValue(value * base.scale ** (op === "*" ? 1 : -1)), unit };
    }
    return { value: checkedValue(value), unit: left.unit + op + r };
  }
  /** The dimensions of a unit expression in base units, for checking that a formula is consistent. */
  static dimensions(unit: string): Dims { return { ...parseUnit(unit).dims }; }
  static readonly primitives = Object.freeze([
    "typed atoms and explicit entity references",
    "explicit negative evidence",
    "equality and bounded single-premise substitution",
    "dimensional unit conversion and addition",
    "ordered time intervals",
    "Unicode normalization, script detection and script-aware word and sentence segmentation (no vocabulary or grammar)",
    "Euclidean distance and axis ordering in a shared spatial frame"
  ]);

  static convert(quantity: Quantity, target: Unit): Quantity {
    if (!quantity || !Object.hasOwn(units, quantity.unit) || !Object.hasOwn(units, target)) {
      throw new Error("Unknown unit");
    }
    const from = units[quantity.unit], to = units[target];
    if (from.dimension !== to.dimension) throw new Error("Incompatible dimensions");
    return { value: checkedValue(checkedValue(quantity.value) * (from.scale / to.scale)), unit: target };
  }

  static add(left: Quantity, right: Quantity): Quantity {
    if (!left) throw new Error("Missing quantity");
    const adjusted = this.convert(right, left.unit);
    return { value: checkedValue(checkedValue(left.value) + adjusted.value), unit: left.unit };
  }

  static spatialRelation(
    left: { frame: string; coordinates: Quantity[] },
    right: { frame: string; coordinates: Quantity[] }
  ) {
    if (!left || !right || typeof left.frame !== "string" || !left.frame.length ||
        left.frame.length > 128 || left.frame !== right.frame ||
        !Array.isArray(left.coordinates) || !Array.isArray(right.coordinates) ||
        left.coordinates.length < 1 || left.coordinates.length > 3 ||
        left.coordinates.length !== right.coordinates.length) throw Error("Invalid spatial frame");
    const offsets: number[] = [];
    for (let axis = 0; axis < left.coordinates.length; axis++) {
      offsets.push(checkedValue(this.convert(right.coordinates[axis], "m").value -
        this.convert(left.coordinates[axis], "m").value));
    }
    return { frame: left.frame, axisOrder: offsets.map(Math.sign), distance: {
      value: checkedValue(Math.hypot(...offsets)), unit: "m" as const
    } };
  }

  static temporalOrder(left: { start: number; end: number }, right: { start: number; end: number }) {
    for (const interval of [left, right]) {
      if (!interval || !Number.isSafeInteger(interval.start) || !Number.isSafeInteger(interval.end) ||
          interval.start > interval.end) throw new Error("Invalid closed interval");
    }
    if (left.end < right.start) return "before";
    if (left.start > right.end) return "after";
    return "overlaps";
  }
}
