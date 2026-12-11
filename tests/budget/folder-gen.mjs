/* Synthetic folders for the folder-index tests: n text files of varied sizes, in realistic words (a few hundred
   common words, names, places, amounts and dates), each with one fact of its own that no other file holds, so a
   question can be checked to find a file from anywhere in the set. Deterministic (seeded). */
const WORDS = ('account action agreement amount annual answer apartment application approval area arrangement article assessment ' +
  'balance bank benefit bill board branch budget building business calendar camera capital card care case cash centre change ' +
  'charge check child claim client coffee college committee community company condition contract cost council country course ' +
  'credit customer date deadline decision delivery department deposit design detail development device director discount ' +
  'document driver education election electricity employee energy engine equipment estimate event evidence exam expense ' +
  'experience facility family farm fee field file finance floor food form fund furniture garden government group guest health ' +
  'heating history holiday home hospital hotel house income industry insurance interest internet invoice item job kitchen ' +
  'land language lease letter library licence light loan location machine maintenance manager market meeting member message ' +
  'method model money month morning network notice number office order owner package page parking partner payment period ' +
  'permit person phone plan policy price problem process product program project property purchase quality quarter receipt ' +
  'record refund region rent repair report request research reservation resident result review road room rule salary sale ' +
  'schedule school season security service session share shipment shop signature site software space staff standard station ' +
  'statement storage store student subscription supplier support system tax teacher team term ticket time total training ' +
  'transfer travel trip unit update vehicle visit warranty water website week window work year').split(' ');
const VERBS = 'includes covers requires shows lists confirms explains describes records notes mentions'.split(' ');
const NAMES = 'Acme Birch Cedar Delta Ember Fjord Granite Harbor Indigo Juniper Kestrel Lumen Maple Nimbus Orchid Pioneer Quartz Raven Summit Tundra'.split(' ');
export function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
/** A made-up word no dictionary has, unique per file: the fact a question asks for. */
export const secret = i => 'zq' + i.toString(36).padStart(3, '0') + 'vex';
export const code = i => 'K' + (7000 + i * 13);
export function folder(n, seed = 42) {
  const r = rng(seed), pick = l => l[Math.floor(r() * l.length)], docs = [];
  for (let i = 0; i < n; i++) {
    /* sizes from a line or two to a few thousand words, most of them small */
    const size = Math.floor(30 + Math.pow(r(), 3) * 3000);
    const units = [];
    let line = [], lines = 0;
    for (let w = 0; w < size; w++) {
      line.push(w % 9 === 0 ? pick(NAMES) : w % 7 === 0 ? pick(VERBS) : w % 23 === 0 ? `$${Math.floor(r() * 5000)}.${Math.floor(r() * 90 + 10)}` : pick(WORDS));
      if (line.length >= 12 + Math.floor(r() * 10)) { units.push({ where: `Line ${++lines}`, text: line.join(' ').replace(/^./, c => c.toUpperCase()) + '.' }); line = []; }
    }
    if (line.length) units.push({ where: `Line ${++lines}`, text: line.join(' ') + '.' });
    /* the file's own fact, somewhere in it */
    const at = Math.floor(r() * units.length);
    units.splice(at, 0, { where: `Line ${at + 1}`, text: `The ${secret(i)} reference number is ${code(i)}.` });
    const name = `${i}-${pick(WORDS)}-${pick(WORDS)}.txt`;
    docs.push({ path: `/folder/${pick(NAMES).toLowerCase()}/${name}`, name, modified: 1700000000000 + i * 1000, units });
  }
  return docs;
}
