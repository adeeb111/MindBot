/* Guards on the education data itself (education/*.json), across all packages: slugs, relation names and argument
   order, no fact both true and false, functional relations with one answer, and logic equivalences that hold. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EducationPackage } from "../src/developmental/package";

const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8")) as { packages: { file: string }[] };
const packages = manifest.packages.map(r => JSON.parse(readFileSync(new URL("../education/" + r.file, import.meta.url), "utf8")) as EducationPackage);
type Row = { pkg: string; id: string; rel: string; args: string[]; negative: boolean };
const rows: Row[] = packages.flatMap(p => p.facts.map(f => ({ pkg: p.id, id: f.id, rel: f.atom.relation, args: f.atom.args, negative: !!f.negative })));
const pos = (rel: string) => rows.filter(r => r.rel === rel && !r.negative);
const has = (rel: string, ...args: string[]) => rows.some(r => r.rel === rel && !r.negative && r.args.join("\u0001") === args.join("\u0001"));
const key = (r: Row) => r.rel + "\u0001" + r.args.join("\u0001");

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;
/* Arguments that are values written as they are, not slugs: by relation and position. */
const VALUE: Record<string, (a: string, i: number) => boolean> = {
  "chemical-symbol": (a, i) => i === 1 && /^[A-Z][a-z]?$/.test(a),
  "roman-numeral-value": (a, i) => i === 0 && /^[IVXLCDM]$/.test(a),
  "ascii-code": (a, i) => i === 0 && /^[A-Za-z0-9]$/.test(a),
  "symbol-of": (a, i) => i === 1 && a.length === 1,
  "decimal-of-fraction": (a, i) => i === 0 && /^\d+\/\d+$/.test(a),
  "percent-of-fraction": (a, i) => i === 0 && /^\d+\/\d+$/.test(a),
  "same-time": (a, i) => i === 1 && /^\d\d:\d\d$/.test(a),
  "twenty-four-hour-time": (a, i) => i === 1 && /^\d\d:\d\d$/.test(a),
  "loopback-address": (a, i) => i === 1 && /^[0-9a-f.:]+$/.test(a),
  member: a => /^\d+\.\d+\.\d+\.\d+\/\d+$/.test(a),
  "form-pattern": (a, i) => i === 1 && a.split(";").every(part => SLUG.test(part)),
};

describe("education data: slugs and relations", () => {
  it("writes every relation name in lower case with hyphens", () => {
    expect([...new Set(rows.map(r => r.rel))].filter(r => !SLUG.test(r))).toEqual([]);
  });

  it("writes every argument as a slug, a number or a value its relation allows", () => {
    const bad = rows.flatMap(r => r.args.map((a, i) => ({ a, i, r })))
      .filter(({ a, i, r }) => !SLUG.test(a) && !NUMBER.test(a) && !VALUE[r.rel]?.(a, i)).map(({ a, r }) => r.id + ": " + a);
    expect(bad).toEqual([]);
  });

  it("never spells one thing two ways (new-zealand and newzealand, or new_zealand)", () => {
    const seen = new Map<string, Set<string>>();
    for (const r of rows) for (const a of r.args) {
      if (NUMBER.test(a)) continue;
      const k = a.toLowerCase().replace(/[-_\s]/g, "");
      (seen.get(k) ?? seen.set(k, new Set()).get(k)!).add(a);
    }
    /* Element symbols and roman numerals differ from words only by case (He, he); those are values, not slugs. */
    const clash = [...seen.values()].filter(s => [...s].filter(a => SLUG.test(a)).length > 1).map(s => [...s].join(" / "));
    expect(clash).toEqual([]);
  });

  it("gives each relation one number of arguments in every package", () => {
    const arity = new Map<string, Set<number>>();
    for (const r of rows) (arity.get(r.rel) ?? arity.set(r.rel, new Set()).get(r.rel)!).add(r.args.length);
    expect([...arity].filter(([, s]) => s.size > 1).map(([rel]) => rel)).toEqual([]);
  });

  it("has no fact twice and no fact both true and false, across packages", () => {
    const where = new Map<string, Row[]>();
    for (const r of rows) (where.get(key(r)) ?? where.set(key(r), []).get(key(r))!).push(r);
    expect([...where.values()].filter(l => l.length > 1).map(l => l.map(r => r.pkg + ":" + r.id).join(" & "))).toEqual([]);
  });
});

describe("education data: argument order", () => {
  const countries = new Set(pos("member").filter(r => r.args[1] === "country").map(r => r.args[0]));
  const continents = new Set(pos("member").filter(r => r.args[1] === "continent").map(r => r.args[0]));

  it("writes capital-of(capital, country), one capital for each country", () => {
    const caps = pos("capital-of");
    expect(caps.length).toBeGreaterThan(100);
    expect(caps.filter(r => !countries.has(r.args[1])).map(r => r.id)).toEqual([]);
    expect(caps.filter(r => countries.has(r.args[0]) && r.args[0] !== r.args[1]).map(r => r.id)).toEqual([]);
    const per = new Map<string, number>();
    for (const r of caps) per.set(r.args[1], (per.get(r.args[1]) ?? 0) + 1);
    expect([...per].filter(([, n]) => n > 1)).toEqual([]);
    expect([...countries].filter(c => !per.has(c))).toEqual([]);
  });

  it("writes located-in(thing, place), and puts each country on one continent", () => {
    const placed = pos("located-in").filter(r => countries.has(r.args[0]));
    expect(placed.filter(r => !continents.has(r.args[1])).map(r => r.id)).toEqual([]);
    expect(pos("located-in").filter(r => continents.has(r.args[0])).map(r => r.id)).toEqual([]);
    const per = new Map<string, number>();
    for (const r of placed) per.set(r.args[0], (per.get(r.args[0]) ?? 0) + 1);
    expect([...per].filter(([, n]) => n !== 1)).toEqual([]);
  });

  it("writes unit-size(unit, smaller unit, how many), with a positive number and no pair written both ways", () => {
    for (const r of pos("unit-size")) {
      expect(NUMBER.test(r.args[2]) && Number(r.args[2]) > 0, r.id).toBe(true);
      expect(r.args[0], r.id).not.toBe(r.args[1]);
      expect(rows.some(o => o.rel === "unit-size" && o.args[0] === r.args[1] && o.args[1] === r.args[0]), r.id).toBe(false);
    }
  });

  it("writes stands-for(short form, long form)", () => {
    for (const r of pos("stands-for")) {
      expect(/^[a-z0-9]+$/.test(r.args[0]), r.id).toBe(true);
      expect(r.args[1].length > r.args[0].length && r.args[1].includes("-"), r.id).toBe(true);
    }
  });

  it("keeps next and previous days and months the inverse of each other", () => {
    for (const [next, prev] of [["next-day", "previous-day"], ["next-month", "previous-month"]]) {
      const n = pos(next), p = pos(prev);
      expect(n.length).toBe(p.length);
      for (const r of n) expect(has(prev, r.args[1], r.args[0]), r.id).toBe(true);
    }
  });

  it("never writes part-of, subclass, bigger-than or comes-before both ways round", () => {
    for (const rel of ["part-of", "subclass", "bigger-than", "comes-before", "evaluated-before", "grows-into", "young-of", "capital-of", "located-in"])
      expect(pos(rel).filter(r => r.args[0] !== r.args[1] && has(rel, r.args[1], r.args[0])).map(r => r.id), rel).toEqual([]);
  });

  it("has no loop in subclass", () => {
    const up = new Map<string, string[]>();
    for (const r of pos("subclass")) (up.get(r.args[0]) ?? up.set(r.args[0], []).get(r.args[0])!).push(r.args[1]);
    const loops: string[] = [];
    for (const start of up.keys()) {
      const seen = new Set<string>(), stack = [...(up.get(start) ?? [])];
      while (stack.length) {
        const c = stack.pop()!;
        if (c === start) { loops.push(start); break; }
        if (seen.has(c)) continue;
        seen.add(c); stack.push(...(up.get(c) ?? []));
      }
    }
    expect(loops).toEqual([]);
  });

  it("gives functional relations one answer each", () => {
    for (const rel of ["chemical-symbol", "atomic-number", "days-in-month", "month-number", "iso-weekday-number", "orbit-order-from-sun",
                       "default-port", "number-base", "osi-layer-number", "binary-of", "hexadecimal-of", "squared", "cubed", "sides", "moon-count"]) {
      const per = new Map<string, Set<string>>();
      for (const r of pos(rel)) (per.get(r.args[0]) ?? per.set(r.args[0], new Set()).get(r.args[0])!).add(r.args.slice(1).join(" "));
      expect([...per].filter(([, s]) => s.size > 1).map(([k]) => rel + " " + k)).toEqual([]);
    }
  });
});

describe("education data: logic", () => {
  /* What each formula slug in an equivalence means, so every equivalent pair is checked on all four rows. A new slug
     in an equivalence must be added here with its meaning. */
  const F: Record<string, (p: boolean, q: boolean) => boolean> = {
    "not-not-p": p => !!p, p: p => p,
    "not-both-p-and-q": (p, q) => !(p && q), "not-p-or-not-q": (p, q) => !p || !q,
    "not-either-p-or-q": (p, q) => !(p || q), "not-p-and-not-q": (p, q) => !p && !q,
    "if-p-then-q": (p, q) => !p || q, "if-not-q-then-not-p": (p, q) => q || !p, "not-p-or-q": (p, q) => !p || q,
    "if-q-then-p": (p, q) => !q || p, "if-not-p-then-not-q": (p, q) => p || !q,
    "p-if-and-only-if-q": (p, q) => p === q, "if-p-then-q-and-if-q-then-p": (p, q) => (!p || q) && (!q || p),
    "p-and-q": (p, q) => p && q, "q-and-p": (p, q) => q && p, "p-or-q": (p, q) => p || q, "q-or-p": (p, q) => q || p,
  };
  const rowsTF: [boolean, boolean][] = [[true, true], [true, false], [false, true], [false, false]];
  const same = (a: string, b: string) => rowsTF.every(([p, q]) => F[a](p, q) === F[b](p, q));

  it("knows the meaning of every slug in an equivalence", () => {
    const slugs = rows.filter(r => r.rel === "equivalent").flatMap(r => r.args);
    expect(slugs.filter(s => !F[s])).toEqual([]);
  });

  it("lists as equivalent only formulas that agree on every row, and as not equivalent only those that differ", () => {
    for (const r of rows.filter(r => r.rel === "equivalent")) expect(same(r.args[0], r.args[1]), r.id).toBe(!r.negative);
  });

  it("uses each formula slug for one formula, so no false equivalence follows by chaining", () => {
    const eq = rows.filter(r => r.rel === "equivalent" && !r.negative);
    const parent = new Map<string, string>();
    const find = (x: string): string => { while (parent.get(x) && parent.get(x) !== x) x = parent.get(x)!; return x; };
    for (const r of eq) { for (const a of r.args) if (!parent.has(a)) parent.set(a, a); parent.set(find(r.args[0]), find(r.args[1])); }
    const groups = new Map<string, string[]>();
    for (const s of parent.keys()) (groups.get(find(s)) ?? groups.set(find(s), []).get(find(s))!).push(s);
    for (const g of groups.values()) for (const a of g) expect(same(a, g[0]), g.join(", ")).toBe(true);
  });

  it("gives truth tables that match the connective", () => {
    const fn: Record<string, (p: boolean, q: boolean) => boolean> = {
      and: (p, q) => p && q, or: (p, q) => p || q, xor: (p, q) => p !== q, "if-then": (p, q) => !p || q,
      "if-and-only-if": (p, q) => p === q, nand: (p, q) => !(p && q), nor: (p, q) => !(p || q) };
    for (const r of pos("truth-table")) {
      const [op, x, y, out] = r.args;
      expect(fn[op](x === "true", y === "true") ? "true" : "false", r.id).toBe(out);
    }
  });
});
