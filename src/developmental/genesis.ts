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

export class Genesis {
  static readonly version = 1;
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
