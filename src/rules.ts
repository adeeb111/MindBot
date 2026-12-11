/* Reusable reasoning, apart from any one kind of question (each app brings the facts; these work on any of them):
     path       a chain through a relation that carries over ("manages", "is part of"): A -> B -> C
     reach      the same through links that go both ways ("connects to"): router A ... router C
     total      adding amounts of one unit only, never mixing currencies
   Every result says how sure it is (Truth): said (a fact as given), inferred (worked out through others), false
   (said not to hold), unknown (nothing settles it). */
export type Truth = 'said' | 'inferred' | 'false' | 'unknown' | 'conflicting' | 'outdated';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The chain from `from` to `to` along directed links [a, b] (a -> b), shortest first, or null. */
export function path(links: [string, string][], from: string, to: string): string[] | null {
  const queue: string[][] = [[from]], seen = new Set([from.toLowerCase()]);
  while (queue.length) {
    const p = queue.shift()!, at = p.at(-1)!;
    for (const [a, b] of links) {
      if (!same(a, at) || seen.has(b.toLowerCase())) continue;
      const next = [...p, b];
      if (same(b, to)) return next;
      seen.add(b.toLowerCase());
      queue.push(next);
    }
  }
  return null;
}

/** The same through links that go both ways. */
export const reach = (links: [string, string][], from: string, to: string) => path([...links, ...links.map(([a, b]) => [b, a] as [string, string])], from, to);

/** The total of amounts in one unit; null when they are in different units. */
export function total(xs: { v: number; unit: string }[]): { v: number; unit: string } | null {
  if (!xs.length || new Set(xs.map(x => x.unit)).size > 1) return null;
  return { v: Math.round(xs.reduce((s, x) => s + x.v, 0) * 100) / 100, unit: xs[0].unit };
}
