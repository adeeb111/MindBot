/* Examiner custody (MB-R34, part 2). The examiner's signing key and its sealed questions live outside the repository,
   on the owner's second account or machine. This module is the examiner's side: it checks where the key and the bundle
   are, makes and reads sealed bundles, asks the candidate one question at a time without ever showing it an expected
   answer, scores on the examiner's side and signs a record that anyone can check with the public key alone.
   It uses Node's own crypto only: Ed25519 for signatures, HKDF-SHA256 and AES-256-GCM for the bundle. */
import { spawn } from "node:child_process";
import {
  createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, generateKeyPairSync, hkdfSync,
  randomBytes, sign, verify, type KeyObject
} from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve, sep } from "node:path";

export type Doc = { name: string; text: string };
/** What the examiner keeps sealed: a question and how to judge its answer. Never leaves the examiner's side. */
export type SealedItem = {
  id: string;
  prompt: string;
  docs: Doc[];
  expect: { exact?: string; includes?: string[]; excludes?: string[] };
};
/** All the candidate ever sees of an item. */
export type Question = { readonly id: string; readonly prompt: string; readonly docs: readonly Readonly<Doc>[] };
/** The narrow interface the candidate answers through: one question in, one answer out. */
export type Candidate = { ask(question: Question): Promise<string>; close?(): void };

export type ExamRecord = {
  version: 1;
  kind: "mindbot-exam-record";
  /** the candidate's git commit */
  commit: string;
  /** SHA-256 of the sealed questions (their digest, never their contents) */
  bundle: string;
  total: number;
  correct: number;
  /** when the examination finished, ISO 8601 in UTC */
  time: string;
  /** SHA-256 of the examiner's raw Ed25519 public key */
  examiner: string;
};
export type SignedRecord = { record: ExamRecord; signature: string };

const HEX64 = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9_.-]{1,64}$/;
const MAX_ITEMS = 4096;
const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const b64url = (hex: string) => Buffer.from(hex, "hex").toString("base64url");
const plain = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));

/* ---------- keys ---------- */

/** The raw 32-byte Ed25519 public key as hex: the form that goes in the repository. */
export function publicKeyHex(key: KeyObject): string {
  const pub = key.type === "private" ? createPublicKey(key) : key;
  if (pub.asymmetricKeyType !== "ed25519") throw new Error("Expected an Ed25519 key");
  const x = pub.export({ format: "jwk" }).x;
  if (typeof x !== "string") throw new Error("Expected an Ed25519 key");
  return Buffer.from(x, "base64url").toString("hex");
}
export const fingerprint = (key: KeyObject) => sha256(Buffer.from(publicKeyHex(key), "hex"));

/** A public key from 64 hex characters or a PEM text. */
export function parsePublicKey(text: string): KeyObject {
  const value = text.trim();
  const key = HEX64.test(value)
    ? createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: b64url(value) }, format: "jwk" })
    : createPublicKey(value);
  if (key.type !== "public" || key.asymmetricKeyType !== "ed25519") throw new Error("Expected an Ed25519 public key");
  return key;
}
export function parsePrivateKey(pem: string | Buffer): KeyObject {
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Expected an Ed25519 examiner key");
  return key;
}
export function generateExaminerKeys(): { privatePem: string; publicHex: string; fingerprint: string } {
  const { privateKey } = generateKeyPairSync("ed25519");
  return {
    privatePem: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    publicHex: publicKeyHex(privateKey), fingerprint: fingerprint(privateKey)
  };
}

/* ---------- custody ---------- */

/** The real path, following links; for a file not made yet, its folder's real path. */
function real(path: string): string {
  const full = resolve(path);
  try { return realpathSync(full); } catch { /* not made yet */ }
  try { return resolve(realpathSync(dirname(full)), basename(full)); } catch { return full; }
}
const inside = (path: string, root: string) => {
  const r = real(root);
  return path === r || path.startsWith(r.endsWith(sep) ? r : r + sep);
};

export type TrustedKey = { role: string; name: string; publicKey: string };
/** The repository's trusted list (keys/trusted.json): public keys only. Missing file: an empty list. */
export function readTrusted(path: string): { keys: TrustedKey[]; text: string } {
  if (!existsSync(path)) return { keys: [], text: "" };
  const text = readFileSync(path, "utf8");
  const data: unknown = JSON.parse(text);
  if (!plain(data) || data.version !== 1 || !Array.isArray(data.keys)) throw new Error("Invalid trusted key list: " + path);
  const keys = data.keys.map(entry => {
    if (!plain(entry) || typeof entry.role !== "string" || typeof entry.name !== "string" ||
        typeof entry.publicKey !== "string" || !HEX64.test(entry.publicKey)) throw new Error("Invalid trusted key entry: " + path);
    return { role: entry.role, name: entry.name, publicKey: entry.publicKey };
  });
  return { keys, text };
}

export type CustodyPlaces = {
  /** the repository root and the working directory of the code under test: nothing sealed may be inside them */
  roots: string[];
  /** trusted key lists to check the key against */
  trusted?: string[];
  stat?: (path: string) => { mode: number };
  platform?: string;
};

/** Every reason the key or the bundle must not be used. An empty list means custody holds. A path that is not given
 *  is not checked. The key file is read only to compare it with the trusted lists. */
export function custodyCheck(paths: { key?: string; bundle?: string; plain?: string }, places: CustodyPlaces): string[] {
  const problems: string[] = [];
  const stat = places.stat ?? (p => statSync(p));
  const named: [string, string | undefined][] = [["key", paths.key], ["bundle", paths.bundle], ["question file", paths.plain]];
  for (const [name, path] of named) {
    if (!path) continue;
    const where = real(path);
    for (const root of places.roots) {
      if (inside(where, root)) problems.push(`The examiner ${name} (${where}) is inside ${real(root)}. Keep it outside the repository and outside the code under test.`);
    }
  }
  if (paths.key && existsSync(paths.key)) {
    if ((places.platform ?? process.platform) !== "win32" && (stat(paths.key).mode & 0o077) !== 0) {
      problems.push(`The examiner key (${real(paths.key)}) can be read by other users. Run: chmod 600 "${real(paths.key)}"`);
    }
    let key: KeyObject | undefined;
    try { key = parsePrivateKey(readFileSync(paths.key)); } catch { problems.push("The examiner key is not an Ed25519 private key."); }
    if (key) {
      const pub = publicKeyHex(key);
      const seed = key.export({ format: "jwk" }).d ?? "";
      const pemBody = key.export({ format: "pem", type: "pkcs8" }).toString().split("\n").filter(l => l && !l.startsWith("-----")).join("");
      for (const list of places.trusted ?? []) {
        const { keys, text } = readTrusted(list);
        for (const entry of keys) {
          if (entry.publicKey === pub && entry.role !== "examiner") {
            problems.push(`The examiner key is also trusted as a ${entry.role} key ("${entry.name}") in ${list}. Use a key made only for the examiner.`);
          }
        }
        const hexSeed = seed ? Buffer.from(seed, "base64url").toString("hex") : "";
        if ((seed && text.includes(seed)) || (hexSeed && text.includes(hexSeed)) || (pemBody && text.includes(pemBody))) {
          problems.push(`The examiner's private key appears in ${list}. It is no longer secret: make a new key.`);
        }
      }
    }
  }
  return problems;
}
export function assertCustody(paths: { key?: string; bundle?: string; plain?: string }, places: CustodyPlaces) {
  const problems = custodyCheck(paths, places);
  if (problems.length) throw new Error("Examiner custody check failed:\n- " + problems.join("\n- "));
}

/** Writes a new private key with mode 600 (never over an existing file). Its folder is made with mode 700. */
export function writePrivateKey(path: string, pem: string, places: CustodyPlaces) {
  const where = real(path);
  for (const root of places.roots) {
    if (inside(where, root)) throw new Error(`Refusing to write the examiner key inside ${real(root)}. Give a path outside the repository.`);
  }
  mkdirSync(dirname(where), { recursive: true, mode: 0o700 });
  writeFileSync(where, pem, { flag: "wx", mode: 0o600 });
  if (process.platform !== "win32") chmodSync(where, 0o600);
  return where;
}

/* ---------- questions ---------- */

function strings(value: unknown, max: number): value is string[] {
  return Array.isArray(value) && value.length <= max && value.every(s => typeof s === "string" && s.length > 0 && s.length <= 1024);
}
/** Checks a question file and puts each item in one fixed shape (so its digest is stable). */
export function normalizeItems(data: unknown): SealedItem[] {
  if (!Array.isArray(data) || !data.length || data.length > MAX_ITEMS) throw new Error(`A bundle holds 1 to ${MAX_ITEMS} items`);
  const seen = new Set<string>();
  return data.map((row, n) => {
    const where = `item ${n + 1}`;
    if (!plain(row) || typeof row.id !== "string" || !ID.test(row.id) || seen.has(row.id)) throw new Error(`${where}: needs a unique id (letters, digits, _ . -)`);
    seen.add(row.id);
    if (typeof row.prompt !== "string" || !row.prompt.trim() || row.prompt.length > 4000) throw new Error(`${where}: needs a prompt of up to 4000 characters`);
    const docs = row.docs ?? [];
    if (!Array.isArray(docs) || docs.length > 20 || !docs.every(d => plain(d) && typeof d.name === "string" && d.name.length <= 200 &&
        typeof d.text === "string" && d.text.length <= 100000)) throw new Error(`${where}: docs is a list of up to 20 { name, text }`);
    const e = row.expect;
    if (!plain(e) || (e.exact !== undefined && (typeof e.exact !== "string" || e.exact.length > 1024)) ||
        (e.includes !== undefined && !strings(e.includes, 32)) || (e.excludes !== undefined && !strings(e.excludes, 32)) ||
        (e.exact === undefined && !(e.includes as string[] | undefined)?.length)) {
      throw new Error(`${where}: expect needs exact, or includes (with optional excludes)`);
    }
    const expect: SealedItem["expect"] = {};
    if (e.exact !== undefined) expect.exact = e.exact as string;
    if (e.includes !== undefined) expect.includes = [...e.includes as string[]];
    if (e.excludes !== undefined) expect.excludes = [...e.excludes as string[]];
    return { id: row.id, prompt: row.prompt, docs: (docs as Doc[]).map(d => ({ name: d.name, text: d.text })), expect };
  });
}
export const bundleDigest = (items: SealedItem[]) => sha256(JSON.stringify(normalizeItems(items)));

const fold = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
/** Judged on the examiner's side only. */
export function judge(item: SealedItem, answer: string): boolean {
  const got = fold(answer);
  const { exact, includes = [], excludes = [] } = item.expect;
  if (exact !== undefined && got !== fold(exact)) return false;
  return includes.every(s => got.includes(fold(s))) && !excludes.some(s => got.includes(fold(s)));
}

/** The candidate's view of an item: a new frozen object with only id, prompt and docs. */
export function questionOf(item: SealedItem): Question {
  return Object.freeze({
    id: item.id, prompt: item.prompt,
    docs: Object.freeze(item.docs.map(d => Object.freeze({ name: d.name, text: d.text })))
  });
}

/* ---------- sealing ---------- */

const SEAL = "MindBot sealed bundle v1";
type Sealed = { version: 1; kind: "mindbot-sealed-bundle"; examiner: string; digest: string; salt: string; iv: string; tag: string; data: string; signature: string };

function bundleKey(privateKey: KeyObject, salt: Buffer): Buffer {
  const d = privateKey.export({ format: "jwk" }).d;
  if (typeof d !== "string") throw new Error("Expected an Ed25519 private key");
  return Buffer.from(hkdfSync("sha256", Buffer.from(d, "base64url"), salt, SEAL, 32));
}
const sealMessage = (s: Omit<Sealed, "signature" | "version" | "kind">) =>
  Buffer.from(JSON.stringify([SEAL, s.examiner, s.digest, s.salt, s.iv, s.tag, sha256(Buffer.from(s.data, "base64"))]));

/** Encrypts and signs the questions. Only the holder of the private key can open or make a bundle. */
export function sealBundle(data: unknown, privateKey: KeyObject): { sealed: string; digest: string; total: number } {
  const items = normalizeItems(data);
  const text = JSON.stringify(items);
  const salt = randomBytes(16), iv = randomBytes(12);
  const examiner = fingerprint(privateKey);
  const cipher = createCipheriv("aes-256-gcm", bundleKey(privateKey, salt), iv);
  cipher.setAAD(Buffer.from(JSON.stringify([SEAL, examiner, salt.toString("hex"), iv.toString("hex")])));
  const data64 = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]).toString("base64");
  const body = { examiner, digest: sha256(text), salt: salt.toString("hex"), iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex"), data: data64 };
  const signature = sign(null, sealMessage(body), privateKey).toString("hex");
  const sealed: Sealed = { version: 1, kind: "mindbot-sealed-bundle", ...body, signature };
  return { sealed: JSON.stringify(sealed) + "\n", digest: body.digest, total: items.length };
}

/** Checks the signature, decrypts and checks the digest. Throws on any change to the file. */
export function openBundle(text: string, privateKey: KeyObject): { items: SealedItem[]; digest: string } {
  let s: Sealed;
  try { s = JSON.parse(text); } catch { throw new Error("The sealed bundle is not valid JSON"); }
  if (!plain(s) || s.version !== 1 || s.kind !== "mindbot-sealed-bundle" ||
      ![s.examiner, s.digest].every(v => typeof v === "string" && HEX64.test(v)) ||
      typeof s.salt !== "string" || !/^[a-f0-9]{32}$/.test(s.salt) || typeof s.iv !== "string" || !/^[a-f0-9]{24}$/.test(s.iv) ||
      typeof s.tag !== "string" || !/^[a-f0-9]{32}$/.test(s.tag) || typeof s.data !== "string" ||
      typeof s.signature !== "string" || !/^[a-f0-9]{128}$/.test(s.signature)) throw new Error("The sealed bundle is malformed");
  if (s.examiner !== fingerprint(privateKey)) throw new Error("The sealed bundle was made with another examiner key");
  if (!verify(null, sealMessage(s), createPublicKey(privateKey), Buffer.from(s.signature, "hex"))) throw new Error("The sealed bundle's signature does not match");
  let text2: string;
  try {
    const decipher = createDecipheriv("aes-256-gcm", bundleKey(privateKey, Buffer.from(s.salt, "hex")), Buffer.from(s.iv, "hex"));
    decipher.setAAD(Buffer.from(JSON.stringify([SEAL, s.examiner, s.salt, s.iv])));
    decipher.setAuthTag(Buffer.from(s.tag, "hex"));
    text2 = Buffer.concat([decipher.update(Buffer.from(s.data, "base64")), decipher.final()]).toString("utf8");
  } catch { throw new Error("The sealed bundle could not be decrypted (changed, or another key)"); }
  if (sha256(text2) !== s.digest) throw new Error("The sealed bundle's digest does not match");
  return { items: normalizeItems(JSON.parse(text2)), digest: s.digest };
}

/* ---------- the examination ---------- */

/** Asks every question one at a time and judges each answer here. The candidate gets questionOf(item) only. */
export async function examine(items: SealedItem[], candidate: Candidate): Promise<{ total: number; correct: number }> {
  let correct = 0;
  try {
    for (const item of items) {
      const answer = await candidate.ask(questionOf(item));
      if (typeof answer !== "string") throw new Error("The candidate's answer is not text");
      if (judge(item, answer)) correct++;
    }
  } finally { candidate.close?.(); }
  return { total: items.length, correct };
}

/** A candidate in its own process, in its own folder, with a bare environment. One JSON line in
 *  ({ id, prompt, docs }), one JSON line out ({ id, answer }); the next question waits for the answer. */
export function spawnCandidate(o: { cwd: string; command: string; args: string[]; timeoutMs?: number }): Candidate {
  const env: Record<string, string> = { LANG: "C.UTF-8" };
  if (process.env.PATH) env.PATH = process.env.PATH;
  if (process.env.SYSTEMROOT) env.SYSTEMROOT = process.env.SYSTEMROOT;
  const child = spawn(o.command, o.args, { cwd: o.cwd, env, stdio: ["pipe", "pipe", "pipe"] });
  let buffer = "", errors = "", ended: Error | undefined;
  let waiting: { resolve: (line: string) => void; reject: (e: Error) => void } | undefined;
  const fail = (e: Error) => { ended ??= e; const w = waiting; waiting = undefined; w?.reject(e); };
  child.stderr.on("data", (d: Buffer) => { errors = (errors + d.toString()).slice(-2000); });
  child.stdout.on("data", (d: Buffer) => {
    buffer += d.toString();
    if (buffer.length > 262144) { fail(new Error("The candidate wrote too much")); child.kill("SIGKILL"); return; }
    let at;
    while ((at = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, at); buffer = buffer.slice(at + 1);
      if (!waiting) { fail(new Error("The candidate wrote without being asked")); child.kill("SIGKILL"); return; }
      const w = waiting; waiting = undefined; w.resolve(line);
    }
  });
  child.on("error", e => fail(e));
  child.on("exit", code => fail(new Error(`The candidate stopped (exit ${code}). ${errors.split("\n").filter(l => l.trim() && !/^Node\.js v/.test(l)).slice(-4).join(" | ")}`)));
  child.stdin.on("error", () => { /* reported through exit */ });
  return {
    async ask(question) {
      if (ended) throw ended;
      const line = await new Promise<string>((resolveLine, reject) => {
        const timer = setTimeout(() => { reject(new Error(`The candidate did not answer ${question.id} in time`)); child.kill("SIGKILL"); },
          o.timeoutMs ?? 60000);
        waiting = { resolve: l => { clearTimeout(timer); resolveLine(l); }, reject: e => { clearTimeout(timer); reject(e); } };
        child.stdin.write(JSON.stringify({ id: question.id, prompt: question.prompt, docs: question.docs }) + "\n");
      });
      let reply: unknown;
      try { reply = JSON.parse(line); } catch { throw new Error("The candidate's reply is not JSON"); }
      if (!plain(reply) || reply.id !== question.id || typeof reply.answer !== "string" || reply.answer.length > 65536) {
        throw new Error(`The candidate's reply to ${question.id} is not { id, answer }`);
      }
      return reply.answer;
    },
    close() { child.stdin.end(); setTimeout(() => child.kill("SIGKILL"), 2000).unref(); }
  };
}

/* ---------- the record ---------- */

const RECORD = "MindBot exam record v1";
function recordMessage(r: ExamRecord): Buffer {
  if (!plain(r) || Object.keys(r).sort().join() !== "bundle,commit,correct,examiner,kind,time,total,version" ||
      r.version !== 1 || r.kind !== "mindbot-exam-record" ||
      typeof r.commit !== "string" || !/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(r.commit) ||
      typeof r.bundle !== "string" || !HEX64.test(r.bundle) || typeof r.examiner !== "string" || !HEX64.test(r.examiner) ||
      !Number.isInteger(r.total) || !Number.isInteger(r.correct) || r.total < 1 || r.total > MAX_ITEMS ||
      r.correct < 0 || r.correct > r.total ||
      typeof r.time !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(r.time) || isNaN(Date.parse(r.time))) {
    throw new Error("Invalid exam record");
  }
  return Buffer.from(JSON.stringify([RECORD, r.commit, r.bundle, r.total, r.correct, r.time, r.examiner]));
}
export function signRecord(r: ExamRecord, privateKey: KeyObject): SignedRecord {
  if (r.examiner !== fingerprint(privateKey)) throw new Error("The record names another examiner key");
  return { record: r, signature: sign(null, recordMessage(r), privateKey).toString("hex") };
}
/** Needs only the public key. False for any change to the record or signature, or a record by another key. */
export function verifyRecord(signed: unknown, publicKey: KeyObject | string): boolean {
  try {
    const key = typeof publicKey === "string" ? parsePublicKey(publicKey) : publicKey;
    if (key.type !== "public" || key.asymmetricKeyType !== "ed25519") return false;
    if (!plain(signed) || Object.keys(signed).sort().join() !== "record,signature" ||
        typeof signed.signature !== "string" || !/^[a-f0-9]{128}$/.test(signed.signature)) return false;
    const r = signed.record as ExamRecord;
    if (!plain(r) || r.examiner !== fingerprint(key)) return false;
    return verify(null, recordMessage(r), key, Buffer.from(signed.signature, "hex"));
  } catch {
    return false;
  }
}
