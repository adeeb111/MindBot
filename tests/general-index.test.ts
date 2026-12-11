// The slim general-knowledge index (src/general-index.json) that Ask reads instead of installing the education
// packages into a V2 mind: it must be exactly what installing the pinned packages gives, fact for fact and report for
// report, and it is used only while its digests match education/manifest.json.
import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { MindBotV2 } from '../src/developmental/v2';
import { installAll, type EducationPackage } from '../src/developmental/package';
import { indexOf, pinnedRows, readIndex, type GeneralIndex } from '../src/general';

const committed = JSON.parse(readFileSync(new URL('../src/general-index.json', import.meta.url), 'utf8')) as GeneralIndex;

async function installed() {
  const rows = await pinnedRows();
  const manifest = JSON.parse(readFileSync(new URL('../education/manifest.json', import.meta.url), 'utf8')) as { packages: { id: string; file: string }[] };
  const pkgs = rows.map(r => ({ package: JSON.parse(readFileSync(new URL('../education/' + manifest.packages.find(p => p.id === r.id)!.file, import.meta.url), 'utf8')) as EducationPackage }));
  const mind = new MindBotV2({ load: async () => null, save: async () => undefined });
  await mind.open();
  await installAll(mind, pkgs, p => ({ pinnedDigest: rows.find(r => r.id === p.id)!.digest }));
  return { mind, pkgs, rows };
}

it('is current: what installing the pinned packages gives (else run node scripts/general-index.ts)', async () => {
  const { mind, pkgs, rows } = await installed();
  expect(committed).toEqual(indexOf(mind, pkgs, Object.fromEntries(rows.map(r => [r.id, r.digest]))));
});

it('holds every fact of the V2 mind, in order, and gives the same report for each', async () => {
  const { mind } = await installed();
  const want = mind.exportSnapshot().facts.filter(f => !f.atom.relation.startsWith('package-'));
  const got = readIndex(committed);
  expect(got.map(f => [f.id, f.source, f.negative, f.atom])).toEqual(want.map(f => [f.id, f.source, f.negative, f.atom]));
  const key = (a: { relation: string; args: string[] }) => JSON.stringify([a.relation, a.args]);
  const by = new Map<string, typeof got>();
  for (const f of got) by.set(key(f.atom), [...(by.get(key(f.atom)) ?? []), f]);
  for (const [, same] of by) {
    const r = mind.inspectReport(same[0].atom);
    const p = same.some(f => !f.negative), n = same.some(f => f.negative);
    expect(p && n ? 'conflicting' : p ? 'positive-support' : 'negative-support').toBe(r.state);
    expect(same[0].id).toBe(r.evidence[0].id);
  }
});

it('names the digests it was made from, the ones pinned in the manifest', async () => {
  const rows = await pinnedRows();
  expect(committed.digests).toEqual(Object.fromEntries(rows.map(r => [r.id, r.digest])));
});
