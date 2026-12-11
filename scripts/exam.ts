/* The examiner's commands (docs/EXAMINER.md). Run keygen, seal and run on the examiner's own account or machine;
   anyone can run verify.
     node scripts/exam.ts keygen --out PATH
     node scripts/exam.ts public [--key PATH]
     node scripts/exam.ts seal --in QUESTIONS.json --out SEALED.json [--key PATH]
     node scripts/exam.ts run --candidate DIR --commit SHA --out RECORD.json [--key PATH] [--bundle PATH]
                              [--entry scripts/exam-candidate.ts] [--timeout SECONDS] [--as-user NAME]
     node scripts/exam.ts verify RECORD.json [--public-key HEX-OR-FILE]
   The key and the bundle may also come from MINDBOT_EXAMINER_KEY and MINDBOT_EXAMINER_BUNDLE. */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertCustody, examine, generateExaminerKeys, openBundle, parsePrivateKey, publicKeyHex, fingerprint, readTrusted,
  sealBundle, signRecord, spawnCandidate, verifyRecord, writePrivateKey, type ExamRecord
} from "../src/developmental/examiner-seal.ts";

const repo = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
const trustedList = join(repo, "keys", "trusted.json");
const [command = "", ...rest] = process.argv.slice(2);
const flags = new Map<string, string>();
const positional: string[] = [];
function parse() {
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith("--")) {
      const value = rest[i + 1];
      if (value === undefined || value.startsWith("--")) throw new Error(`${rest[i]} needs a value`);
      flags.set(rest[i].slice(2), value); i++;
    } else positional.push(rest[i]);
  }
}
const need = (name: string, env?: string) => {
  const value = flags.get(name) ?? (env ? process.env[env] : undefined);
  if (!value) throw new Error(`Give --${name}${env ? ` or set ${env}` : ""}`);
  return resolve(value);
};
const keyPath = () => need("key", "MINDBOT_EXAMINER_KEY");

function keygen() {
  const out = need("out");
  const keys = generateExaminerKeys();
  const where = writePrivateKey(out, keys.privatePem, { roots: [repo] });
  process.stdout.write([
    `Private key written to ${where} (mode 600). Keep it on this account or machine only.`,
    `Public key: ${keys.publicHex}`,
    `Fingerprint: ${keys.fingerprint}`,
    "Add this entry to keys/trusted.json in the repository:",
    JSON.stringify({ role: "examiner", name: "examiner", publicKey: keys.publicHex }), ""
  ].join("\n"));
}

function showPublic() {
  const path = keyPath();
  assertCustody({ key: path }, { roots: [repo], trusted: [trustedList] });
  const key = parsePrivateKey(readFileSync(path));
  process.stdout.write(`Public key: ${publicKeyHex(key)}\nFingerprint: ${fingerprint(key)}\n`);
}

function seal() {
  const key = keyPath(), input = need("in"), out = need("out");
  assertCustody({ key, plain: input, bundle: out }, { roots: [repo], trusted: [trustedList] });
  const { sealed, digest, total } = sealBundle(JSON.parse(readFileSync(input, "utf8")), parsePrivateKey(readFileSync(key)));
  writeFileSync(out, sealed, { flag: "wx", mode: 0o600 });
  process.stdout.write(`Sealed ${total} questions to ${out}\nBundle digest: ${digest}\n`);
}

const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();

async function run() {
  const key = keyPath(), bundle = need("bundle", "MINDBOT_EXAMINER_BUNDLE");
  const candidate = realpathSync(need("candidate")), out = need("out");
  const commit = flags.get("commit") ?? "";
  if (!/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) throw new Error("Give --commit with the full commit hash to examine");
  if (candidate === repo) throw new Error("Run the examiner from its own clone, not from the code under test");
  assertCustody({ key, bundle }, {
    roots: [repo, candidate],
    trusted: [trustedList, join(candidate, "keys", "trusted.json")]
  });
  const head = git(candidate, "rev-parse", "HEAD");
  if (head !== commit) throw new Error(`The candidate folder is at ${head}, not ${commit}. Run: git -C "${candidate}" checkout ${commit}`);
  if (git(candidate, "status", "--porcelain", "--untracked-files=no")) throw new Error("The candidate folder has changes that are not committed");
  const privateKey = parsePrivateKey(readFileSync(key));
  const { items, digest } = openBundle(readFileSync(bundle, "utf8"), privateKey);
  const timeout = Number(flags.get("timeout") ?? 60);
  if (!(timeout > 0 && timeout <= 600)) throw new Error("--timeout is 1 to 600 seconds");
  const entry = flags.get("entry") ?? join("scripts", "exam-candidate.ts");
  /* --as-user runs the candidate as another OS user (through sudo), so it cannot read the examiner's files */
  const user = flags.get("as-user");
  if (user !== undefined && !/^[a-z_][a-z0-9_-]{0,31}$/.test(user)) throw new Error("--as-user needs a plain user name");
  const answerer = spawnCandidate(user
    ? { cwd: candidate, command: "sudo", args: ["-n", "-u", user, "--", process.execPath, entry], timeoutMs: timeout * 1000 }
    : { cwd: candidate, command: process.execPath, args: [entry], timeoutMs: timeout * 1000 });
  const { total, correct } = await examine(items, answerer);
  const record: ExamRecord = {
    version: 1, kind: "mindbot-exam-record", commit, bundle: digest, total, correct,
    time: new Date().toISOString(), examiner: fingerprint(privateKey)
  };
  writeFileSync(out, JSON.stringify(signRecord(record, privateKey), null, 2) + "\n", { flag: "wx", mode: 0o644 });
  process.stdout.write(`Score ${correct}/${total} for ${commit}\nSigned record written to ${out}\n`);
}

function verifyCommand() {
  const path = positional[0];
  if (!path) throw new Error("Usage: node scripts/exam.ts verify RECORD.json [--public-key HEX-OR-FILE]");
  const signed: unknown = JSON.parse(readFileSync(path, "utf8"));
  const given = flags.get("public-key");
  const keys = given
    ? [{ name: "given key", publicKey: /^[a-f0-9]{64}$/.test(given) ? given : readFileSync(given, "utf8") }]
    : readTrusted(trustedList).keys.filter(k => k.role === "examiner");
  if (!keys.length) throw new Error("No examiner key in keys/trusted.json. Add one, or pass --public-key");
  const match = keys.find(k => verifyRecord(signed, k.publicKey));
  if (!match) {
    process.stdout.write("FAILED: the record does not verify with the examiner's public key\n");
    process.exitCode = 1;
    return;
  }
  const r = (signed as { record: ExamRecord }).record;
  process.stdout.write(`OK: signed by ${match.name} (${r.examiner.slice(0, 16)})\n` +
    `commit ${r.commit}\nscore ${r.correct}/${r.total}\nbundle ${r.bundle}\ntime ${r.time}\n`);
}

try {
  parse();
  if (command === "keygen") keygen();
  else if (command === "public") showPublic();
  else if (command === "seal") seal();
  else if (command === "run") await run();
  else if (command === "verify") verifyCommand();
  else throw new Error("Commands: keygen, public, seal, run, verify (see docs/EXAMINER.md)");
} catch (e) {
  process.stderr.write(`exam ${command}: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exitCode = 2;
}
