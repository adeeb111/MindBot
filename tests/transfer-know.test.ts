// @vitest-environment happy-dom
// Transfer knowledge (transfer-know.ts): getting a file, checking it, moving it, and rolling software out to devices.
// Networking words stay with net-know.ts, and other apps' words (PDF signatures, image masks) are left to them.
import { it, expect, beforeEach } from 'vitest';
import { transferAnswer, termOf, TERMS, TOPICS } from '../src/transfer-know';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const ask = async (q: string) => ((await respond(q, { docs: async () => [], attached: [], model: false } as never)) as { text?: string }).text ?? '';

it('the words, by their usual names', () => {
  expect(termOf('SHA256')).toBe('sha-256');
  expect(termOf('the checksums file')).toBe('sha256sums');
  expect(termOf('pasv')).toBe('passive mode');
  expect(termOf('crdownload')).toBe('partial file');
  expect(termOf('rsync')).toBe('delta transfer');
  expect(termOf('presigned url')).toBe('signed url');
  expect(termOf('option 67')).toBe('dhcp option 67');
  /* every meaning is one to three sentences, and no alias names two terms */
  const seen = new Map<string, string>();
  for (const [t, [m, al]] of Object.entries(TERMS)) {
    expect(m.length, t).toBeLessThan(330);
    expect(m.split(/(?<=[.!?])\s/).length, t).toBeLessThanOrEqual(3);
    for (const a of [t, ...al]) { const k = a.toLowerCase(); expect(seen.get(k) ?? t, `${a} names ${seen.get(k)} and ${t}`).toBe(t); seen.set(k, t); }
  }
  for (const k of TOPICS) expect(k.text.length, k.note).toBeLessThan(900);
});

it('what a word means', async () => {
  expect(await ask('what is sftp?')).toMatch(/^File transfer over SSH/);
  expect(await ask('what does etag mean')).toMatch(/version of a file/);
  expect(await ask('what is crdownload')).toMatch(/unfinished file/);
  expect(transferAnswer('what is a .crdownload file')).toMatch(/unfinished file/);
  expect(await ask('what is ztp')).toMatch(/^Zero Touch Provisioning/);
  expect(await ask('what is a canary deployment')).toMatch(/one or a few devices first/);
  /* words other apps own are left to them, and so are the person's own things */
  for (const q of ['what is a signature', 'what is a mask', 'what is a certificate', 'what is a canary', 'what is my checksum', 'what is dns']) expect(transferAnswer(q), q).toBeNull();
});

it('checking a file', async () => {
  expect(await ask('is md5 still safe?')).toMatch(/can't prove nobody swapped the file/);
  expect(await ask('md5 vs sha256')).toMatch(/Use SHA-256/);
  expect(await ask('checksum vs signature')).toMatch(/only as trustworthy as where you got the number/);
  expect(await ask('where do I get the sha256 hash from?')).toMatch(/^From the publisher itself/);
  const how = await ask('how do I check the sha256 of a file on windows');
  expect(how).toMatch(/Get-FileHash <file> -Algorithm SHA256/);
  expect(how).toMatch(/sha256sum <file>/);
  expect(await ask("the checksum doesn't match")).toMatch(/^The copy isn't the publisher's file/);
  expect(await ask("my downloaded file won't open")).toMatch(/Was the download complete/);
});

it('downloads', async () => {
  expect(await ask('why did my download restart from zero?')).toMatch(/range requests/);
  expect(await ask('the download link expired')).toMatch(/fresh link/);
  expect(await ask('do more connections make downloads faster?')).toMatch(/Only when one connection is the limit/);
  const slow = await ask('why is my download so slow?');
  expect(slow).toMatch(/^Find which part is slower/);
  expect(slow).toMatch(/100 Mbps is about 12 MB\/s/);
  /* a slow internet in general is networking, not a transfer */
  expect(transferAnswer('why is my internet slow')).toBeNull();
});

it('moving files', async () => {
  expect(await ask('sftp vs ftps')).toMatch(/^Both encrypt/);
  expect(await ask('scp or sftp?')).toMatch(/OpenSSH 9\.0/);
  expect(await ask('is ftp secure')).toMatch(/unencrypted/);
  expect(await ask('ftp listing hangs after login')).toMatch(/passive/);
  expect(await ask('is tftp safe?')).toMatch(/no login and no encryption/);
  expect(await ask('what is dhcp option 66')).toMatch(/TFTP server/);
  expect(await ask('how do I upload a file safely without a half-written file on the server')).toMatch(/temporary name/);
});

it('rolling software out to devices', async () => {
  const plan = await ask('how should I upgrade firmware on 50 routers?');
  expect(plan).toMatch(/canary/);
  expect(plan).toMatch(/Back up each configuration first/);
  expect(plan).toMatch(/rollback ready/);
});

it('leaves questions about your own files alone', () => {
  for (const q of ['find the invoice from March', 'summarize this document', 'what does my report say about sales', 'how many files are in this folder']) expect(transferAnswer(q), q).toBeNull();
});
