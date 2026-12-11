import { execFileSync, spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  custodyCheck, examine, fingerprint, generateExaminerKeys, openBundle, parsePrivateKey, publicKeyHex, sealBundle,
  signRecord, spawnCandidate, verifyRecord, type ExamRecord, type Question, type SealedItem
} from "../src/developmental/examiner-seal";

const repo = join(import.meta.dirname, "..");
const posix = process.platform !== "win32";
const temps: string[] = [];
const temp = () => { const d = mkdtempSync(join(tmpdir(), "mindbot-examiner-")); temps.push(d); return d; };
afterAll(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

function keyFile(dir: string, mode = 0o600) {
  const keys = generateExaminerKeys();
  const path = join(dir, "examiner.key");
  writeFileSync(path, keys.privatePem, { mode });
  if (posix) chmodSync(path, mode);
  return { path, ...keys };
}

const items: SealedItem[] = [
  { id: "q1", prompt: "What is the rent?", docs: [{ name: "lease.txt", text: "The rent is 1200 dollars a month." }],
    expect: { includes: ["1200"] } },
  { id: "q2", prompt: "Who signed it?", docs: [], expect: { includes: ["secret-marker-7731"], excludes: ["nobody"] } },
  { id: "q3", prompt: "Say yes.", docs: [], expect: { exact: "hidden-exact-9182" } }
];

describe("examiner custody: where the key and the bundle may be", () => {
  it("refuses a key or a bundle inside the repository, also through a link", () => {
    const outside = temp();
    const link = join(outside, "linked.key");
    symlinkSync(join(repo, "package.json"), link);
    const problems = custodyCheck({ key: join(repo, "examiner.key"), bundle: link }, { roots: [repo], stat: () => ({ mode: 0o600 }) });
    expect(problems.some(p => p.startsWith("The examiner key") && p.includes("is inside"))).toBe(true);
    expect(problems.some(p => p.startsWith("The examiner bundle") && p.includes("is inside"))).toBe(true);
  });

  it("refuses a bundle inside the working directory of the code under test", () => {
    const candidate = temp();
    const problems = custodyCheck({ bundle: join(candidate, "sub", "sealed.json") }, { roots: [repo, candidate] });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("outside the code under test");
  });

  it.runIf(posix)("refuses a key that others can read", () => {
    const dir = temp();
    const loose = keyFile(dir, 0o644);
    expect(custodyCheck({ key: loose.path }, { roots: [repo] }).join()).toContain("can be read by other users");
    chmodSync(loose.path, 0o600);
    expect(custodyCheck({ key: loose.path }, { roots: [repo] })).toEqual([]);
  });

  it("refuses a key the repository trusts for another job, or whose secret is in the list", () => {
    const dir = temp();
    const key = keyFile(dir);
    const list = join(dir, "trusted.json");
    writeFileSync(list, JSON.stringify({ version: 1, keys: [{ role: "package", name: "packages", publicKey: key.publicHex }] }));
    expect(custodyCheck({ key: key.path }, { roots: [repo], trusted: [list] }).join()).toContain("also trusted as a package key");
    writeFileSync(list, JSON.stringify({ version: 1, keys: [{ role: "examiner", name: "owner", publicKey: key.publicHex }] }));
    expect(custodyCheck({ key: key.path }, { roots: [repo], trusted: [list] })).toEqual([]);
    const seed = parsePrivateKey(readFileSync(key.path)).export({ format: "jwk" }).d;
    writeFileSync(list, JSON.stringify({ version: 1, keys: [], note: seed }));
    expect(custodyCheck({ key: key.path }, { roots: [repo], trusted: [list] }).join()).toContain("private key appears");
  });

  it("the repository's own trusted list holds public keys only", () => {
    const list = JSON.parse(readFileSync(join(repo, "keys", "trusted.json"), "utf8"));
    expect(list.version).toBe(1);
    for (const k of list.keys) expect(k.publicKey).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("examiner: sealing, asking and signing", () => {
  it("a sealed bundle hides the questions and refuses any change", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    const { sealed, digest } = sealBundle(items, privateKey);
    expect(sealed).not.toContain("rent");
    expect(sealed).not.toContain("secret-marker-7731");
    expect(openBundle(sealed, privateKey)).toEqual({ items, digest });
    const parsed = JSON.parse(sealed);
    const data = Buffer.from(parsed.data, "base64");
    data[0] ^= 1;
    expect(() => openBundle(JSON.stringify({ ...parsed, data: data.toString("base64") }), privateKey)).toThrow();
    expect(() => openBundle(JSON.stringify({ ...parsed, digest: "0".repeat(64) }), privateKey)).toThrow();
    expect(() => openBundle(sealed, generateKeyPairSync("ed25519").privateKey)).toThrow(/another examiner key/);
  });

  it("the candidate gets one question at a time and never an expected answer", async () => {
    const seen: Question[] = [];
    let open = 0;
    const result = await examine(items, {
      async ask(q) {
        expect(open++).toBe(0);
        seen.push(q);
        expect(Object.isFrozen(q) && Object.isFrozen(q.docs)).toBe(true);
        await new Promise(r => setTimeout(r, 1));
        open--;
        return q.id === "q1" ? "It is 1200 dollars." : "I don't know.";
      }
    });
    expect(result).toEqual({ total: 3, correct: 1 });
    expect(seen.map(q => Object.keys(q).sort().join())).toEqual(Array(3).fill("docs,id,prompt"));
    const view = JSON.stringify(seen);
    for (const word of ["expect", "secret-marker-7731", "hidden-exact-9182", "nobody", "includes"]) expect(view).not.toContain(word);
  });

  it("a tampered record fails verification", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const record: ExamRecord = {
      version: 1, kind: "mindbot-exam-record", commit: "a".repeat(40), bundle: "b".repeat(64), total: 10, correct: 7,
      time: "2026-12-11T10:00:00.000Z", examiner: fingerprint(privateKey)
    };
    const signed = signRecord(record, privateKey);
    expect(verifyRecord(signed, publicKey)).toBe(true);
    const flip = signed.signature.slice(0, -1) + (signed.signature.endsWith("0") ? "1" : "0");
    for (const bad of [
      { ...signed, record: { ...record, correct: 8 } }, { ...signed, record: { ...record, commit: "c".repeat(40) } },
      { ...signed, record: { ...record, time: "2026-12-12T10:00:00.000Z" } }, { ...signed, record: { ...record, bundle: "d".repeat(64) } },
      { ...signed, signature: flip }, { ...signed, record: { ...record, extra: 1 } }, { ...signed, note: "x" }
    ]) expect(verifyRecord(bad, publicKey)).toBe(false);
    expect(verifyRecord(signed, generateKeyPairSync("ed25519").publicKey)).toBe(false);
  });

  it("verification needs only the public key, as hex or PEM", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const signed = signRecord({
      version: 1, kind: "mindbot-exam-record", commit: "e".repeat(40), bundle: "f".repeat(64), total: 2, correct: 2,
      time: "2026-12-11T10:00:00Z", examiner: fingerprint(privateKey)
    }, privateKey);
    const hex = publicKeyHex(publicKey);
    expect(verifyRecord(JSON.parse(JSON.stringify(signed)), hex)).toBe(true);
    expect(verifyRecord(signed, publicKey.export({ format: "pem", type: "spki" }).toString())).toBe(true);
    const dir = temp();
    writeFileSync(join(dir, "record.json"), JSON.stringify(signed));
    const out = execFileSync(process.execPath, ["scripts/exam.ts", "verify", join(dir, "record.json"), "--public-key", hex],
      { cwd: repo, encoding: "utf8", env: { PATH: process.env.PATH ?? "" } });
    expect(out).toContain("OK");
  });

  it("MindBot's own candidate script answers over the line protocol", async () => {
    const candidate = spawnCandidate({ cwd: repo, command: process.execPath, args: ["scripts/exam-candidate.ts"], timeoutMs: 60000 });
    const result = await examine([items[0]], candidate);
    expect(result).toEqual({ total: 1, correct: 1 });
  });
});

describe("examiner: a whole round trip outside the repository", () => {
  const git = (dir: string, ...args: string[]) => execFileSync("git",
    ["-C", dir, "-c", "user.name=Examiner Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args],
    { encoding: "utf8" }).trim();
  const exam = (args: string[], env: Record<string, string> = {}) =>
    spawnSync(process.execPath, ["scripts/exam.ts", ...args], { cwd: repo, encoding: "utf8", env: { PATH: process.env.PATH ?? "", ...env } });

  it("keygen, seal, run against a commit, verify", () => {
    const home = temp();
    const keyPath = join(home, "examiner", "examiner.key");
    const made = exam(["keygen", "--out", keyPath]);
    expect(made.status, made.stderr).toBe(0);
    if (posix) expect(statSync(keyPath).mode & 0o777).toBe(0o600);
    const publicHex = /Public key: ([a-f0-9]{64})/.exec(made.stdout)?.[1] ?? "";
    expect(publicHex).toMatch(/^[a-f0-9]{64}$/);
    expect(exam(["keygen", "--out", join(repo, "examiner-test.key")]).stderr).toContain("Refusing to write the examiner key inside");

    writeFileSync(join(home, "questions.json"), JSON.stringify(items));
    const bundle = join(home, "examiner", "sealed.json");
    const sealed = exam(["seal", "--in", join(home, "questions.json"), "--out", bundle], { MINDBOT_EXAMINER_KEY: keyPath });
    expect(sealed.status, sealed.stderr).toBe(0);
    const digest = /Bundle digest: ([a-f0-9]{64})/.exec(sealed.stdout)?.[1];

    const candidate = join(home, "candidate");
    mkdirSync(candidate);
    git(candidate, "init", "-q");
    writeFileSync(join(candidate, "answer.mjs"), [
      'import { appendFileSync } from "node:fs";',
      'import { createInterface } from "node:readline";',
      "for await (const line of createInterface({ input: process.stdin })) {",
      '  appendFileSync("seen.log", line + "\\n");',
      "  const q = JSON.parse(line);",
      '  const answer = q.id === "q1" ? "The rent is 1200 dollars." : "I do not know.";',
      "  process.stdout.write(JSON.stringify({ id: q.id, answer }) + \"\\n\");",
      "}", ""].join("\n"));
    git(candidate, "add", "answer.mjs");
    git(candidate, "commit", "-qm", "candidate");
    const commit = git(candidate, "rev-parse", "HEAD");
    const env = { MINDBOT_EXAMINER_KEY: keyPath, MINDBOT_EXAMINER_BUNDLE: bundle };
    const record = join(home, "record.json");

    const inside = join(candidate, "sealed-copy.json");
    writeFileSync(inside, readFileSync(bundle));
    expect(exam(["run", "--candidate", candidate, "--commit", commit, "--entry", "answer.mjs", "--bundle", inside, "--out", record], env).stderr)
      .toContain("outside the code under test");

    const ran = exam(["run", "--candidate", candidate, "--commit", commit, "--entry", "answer.mjs", "--out", record], env);
    expect(ran.status, ran.stderr).toBe(0);
    expect(ran.stdout).toContain("Score 1/3");

    const seen = readFileSync(join(candidate, "seen.log"), "utf8");
    expect(seen.trim().split("\n")).toHaveLength(3);
    for (const word of ["expect", "secret-marker-7731", "hidden-exact-9182"]) expect(seen).not.toContain(word);

    const signed = JSON.parse(readFileSync(record, "utf8"));
    expect(signed.record).toMatchObject({ commit, bundle: digest, total: 3, correct: 1 });
    expect(JSON.stringify(signed)).not.toContain("rent");
    const ok = exam(["verify", record, "--public-key", publicHex]);
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.stdout).toContain(`commit ${commit}`);
    signed.record.correct = 3;
    writeFileSync(join(home, "forged.json"), JSON.stringify(signed));
    const forged = exam(["verify", join(home, "forged.json"), "--public-key", publicHex]);
    expect(forged.status).toBe(1);
    expect(forged.stdout).toContain("FAILED");

    writeFileSync(join(candidate, "answer.mjs"), "/* changed */\n");
    expect(exam(["run", "--candidate", candidate, "--commit", commit, "--entry", "answer.mjs", "--out", join(home, "r2.json")], env).stderr)
      .toContain("not committed");
  });
});
