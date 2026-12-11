# The examiner: keeping the sealed questions off this machine

The sealed sets in `tests/academy` and `tests/convo` sit in this repository. Anyone working here, person or agent, can
read them. They are sealed by rule only.

**Status (11 December 2026): no independent sealed result exists yet.** No examiner key has been made on a second
machine or account, `keys/trusted.json` holds no examiner key, `exams/` holds no record, and no sealed corpus written
by someone else has been run. Every score in this repository (Ask Academy, Conversation Academy) comes from sets kept
in the repository.

The examiner fixes that. Its key and its questions live on a second account or machine. This repository holds only
the examiner's public key and the signed results.

## How it works

```
 Examiner machine (owner only)                         This repository (public)
 ┌───────────────────────────────────────────┐        ┌───────────────────────────┐
 │ ~/.mindbot-examiner/  (mode 700)          │        │ keys/trusted.json         │
 │   examiner.key   private key, mode 600    │        │   examiner public key     │
 │   sealed-*.json  questions, AES-256-GCM   │        │ exams/*.json              │
 │                                           │        │   signed records          │
 │ ~/mindbot-examiner   (examiner tools)     │        └─────────────▲─────────────┘
 │     │ one question ─► ~/mindbot-candidate │                      │
 │     │ ◄─ one answer   (commit under test, │       record: commit, bundle digest,
 │     ▼                  other OS user)     │       score, time, key fingerprint,
 │   judge here, sign record ────────────────┼──────► Ed25519 signature
 └───────────────────────────────────────────┘
```

- `node scripts/exam.ts keygen` makes an Ed25519 key pair. The private key is written with mode 600. The public key is
  printed for `keys/trusted.json`.
- `node scripts/exam.ts seal` encrypts the questions (AES-256-GCM, key derived from the private key with HKDF-SHA256)
  and signs them. Only the private key opens them.
- `node scripts/exam.ts run` checks custody, opens the bundle and starts the candidate in its own checkout. The
  candidate gets one question at a time: `{ id, prompt, docs }`. It never gets the expected answer. The examiner judges
  each answer and signs a record.
- `node scripts/exam.ts verify` checks a record with the public key only. Anyone can run it.

The tools refuse to run when:

- the key or the bundle is inside the repository, or inside the checkout under test (links are followed);
- the key file can be read by group or others (POSIX);
- the key is in a trusted list (`keys/trusted.json`) under a role other than `examiner`, or its secret appears there;
- the checkout under test is not at the given commit, or has uncommitted changes to tracked files.

Paths come from flags or from `MINDBOT_EXAMINER_KEY` and `MINDBOT_EXAMINER_BUNDLE`.

## Questions file

A JSON list. Each item has an id, a prompt, optional docs, and how to judge the answer:

```json
[
  { "id": "rent-1", "prompt": "What is the rent?",
    "docs": [{ "name": "lease.txt", "text": "The rent is 1200 dollars a month." }],
    "expect": { "includes": ["1200"], "excludes": ["500"] } },
  { "id": "hello-1", "prompt": "hi", "expect": { "exact": "Hi. What can I find for you?" } }
]
```

`includes`: every phrase must be in the answer. `excludes`: none may be. `exact`: the whole answer. Case and spacing
do not count.

## Steps on the examiner machine or account

Do these on the second machine, or as a second user who is not you on this machine. Replace `COMMIT` with the full
commit hash to examine.

### 1. Set up once

Make a separate user for the code under test. It must not read the examiner's files.

```sh
sudo useradd --create-home mbcand
echo "$USER ALL=(mbcand) NOPASSWD: $(node -p process.execPath)" | sudo tee /etc/sudoers.d/mindbot-exam
sudo chmod 440 /etc/sudoers.d/mindbot-exam
```

Use a Node that both users can run (Node 22 or later, installed for the system, not in your home folder).

Get the examiner tools. Use a commit you have read.

```sh
git clone https://github.com/adeeb111/mindbot ~/mindbot-examiner
cd ~/mindbot-examiner
git checkout TRUSTED_COMMIT
npm ci
```

### 2. Make the key

```sh
mkdir -p ~/.mindbot-examiner
chmod 700 ~/.mindbot-examiner
cd ~/mindbot-examiner
node scripts/exam.ts keygen --out ~/.mindbot-examiner/examiner.key
```

Copy the printed line that starts with `{"role":"examiner"`. Keep the key on this machine only. A backup goes on an
encrypted drive kept offline.

### 3. Put the public key in the repository (on your normal machine)

```sh
cd ~/mindbot
git checkout -b examiner-key
# paste the line into the "keys" list of keys/trusted.json
git add keys/trusted.json
git commit -m "Add examiner public key"
git push -u origin examiner-key
```

Merge it the usual way.

### 4. Seal a bundle

Write the questions on the examiner machine only.

```sh
export MINDBOT_EXAMINER_KEY=~/.mindbot-examiner/examiner.key
cd ~/mindbot-examiner
node scripts/exam.ts seal --in ~/.mindbot-examiner/questions.json --out ~/.mindbot-examiner/sealed-2026-12.json
shred -u ~/.mindbot-examiner/questions.json
```

The bundle digest is printed. Keep a copy of the plain questions offline if you want to read them again.

### 5. Run the examination against a commit

Check out the commit as `mbcand`, in a folder you can read but `mbcand` owns.

```sh
sudo rm -rf /srv/mindbot-candidate
sudo mkdir -p /srv/mindbot-candidate
sudo chown mbcand: /srv/mindbot-candidate
sudo -u mbcand -H git clone https://github.com/adeeb111/mindbot /srv/mindbot-candidate
sudo -u mbcand -H git -C /srv/mindbot-candidate checkout COMMIT
sudo -u mbcand -H sh -c 'cd /srv/mindbot-candidate && npm ci'
git config --global --add safe.directory /srv/mindbot-candidate
```

Cut `mbcand`'s network, run, and give it back:

```sh
sudo iptables -A OUTPUT -m owner --uid-owner mbcand -j DROP
export MINDBOT_EXAMINER_KEY=~/.mindbot-examiner/examiner.key
export MINDBOT_EXAMINER_BUNDLE=~/.mindbot-examiner/sealed-2026-12.json
cd ~/mindbot-examiner
node scripts/exam.ts run --candidate /srv/mindbot-candidate --commit COMMIT --as-user mbcand --out ~/exam-COMMIT.json
sudo iptables -D OUTPUT -m owner --uid-owner mbcand -j DROP
```

`npm ci` runs the candidate's install scripts. That is why it runs as `mbcand`. Cutting the network keeps the prompts
from leaving the machine during the run.

### 6. Publish the record

Copy `~/exam-COMMIT.json` to your normal machine. Then:

```sh
cd ~/mindbot
mkdir -p exams
cp ~/exam-COMMIT.json exams/COMMIT.json
git add exams/COMMIT.json
git commit -m "Examination record for COMMIT"
git push
```

### 7. Verify it here

Anyone can do this. It needs only the public key in `keys/trusted.json`.

```sh
cd ~/mindbot
node scripts/exam.ts verify exams/COMMIT.json
```

It prints `OK`, the commit, the score, the bundle digest and the time. A changed record prints `FAILED`.

## Dry run on one machine (not qualification)

On 11 December 2026 the whole pipeline was run once on the development machine, as the same user, to find what breaks.
It used a throwaway key and three made-up demo questions, both in a fresh `/tmp` folder (mode 700) outside the
repository, deleted afterwards. Neither was committed. The score means nothing: the questions were written by the same
agent that works on the code, the candidate ran as the same user, and the network was not cut.

```sh
D=$(mktemp -d /tmp/mbexam.XXXX) && chmod 700 "$D"
git clone -q . "$D/candidate" && git -C "$D/candidate" checkout -q COMMIT && (cd "$D/candidate" && npm ci)
node scripts/exam.ts keygen --out "$D/examiner.key"
export MINDBOT_EXAMINER_KEY="$D/examiner.key"
node scripts/exam.ts seal --in "$D/questions.json" --out "$D/sealed.json"
node scripts/exam.ts run --candidate "$D/candidate" --commit COMMIT --bundle "$D/sealed.json" --out "$D/record.json"
node scripts/exam.ts verify "$D/record.json" --public-key PUBLIC_KEY_HEX
rm -rf "$D"
```

What it showed:

- keygen, seal, run and verify all worked end to end. The record verified (`OK`); the same record with its score
  changed printed `FAILED`. A key copied into the repository was refused by the custody check.
- The candidate needs its own `npm ci` (it loads `src/` through esbuild). Without it the run stops with
  `Cannot find module 'esbuild'`. Step 5 already does this.
- `seal` refuses an item whose `expect` has only `excludes`: give `includes` or `exact` with it.
- The candidate crashed on a question line with no `docs` (the examiner always sends `docs`, so a real run was not
  affected). `scripts/exam-candidate.ts` now treats missing `docs` as none.

## What only the owner can do

These need a second machine or account and people other than the agents working here. Until they are done, say
"no independent sealed result":

1. On the second machine or account: make the key there (step 2) and keep it there. Never copy it to this machine.
2. Put only its public key in `keys/trusted.json` (step 3).
3. Get the questions written by someone who has not read this repository's tests, and keep them only on that machine
   (step 4). Shred the plain file after sealing.
4. Pick a commit, freeze it (a fresh clone at that full hash, owned by `mbcand`), cut its network, and run (step 5).
5. Publish the signed record under `exams/` (step 6). Anyone can then verify it here (step 7).
6. Make a new bundle after any run you do not trust, and never tune the code to what a run got wrong.

## What this protects against

- Reading the sealed questions or answers from the repository: they are not in it.
- Changing a score or moving it to another commit: the record is signed, and the commit is in it.
- The candidate seeing expected answers: it gets one question at a time and is judged elsewhere.
- A key or bundle put in the wrong place by mistake: the tools refuse to run.

## What it does not protect against

- The candidate sees each prompt during a run. Code under test could save or send them. Run it as another user with
  no network. Make a new bundle after a run you do not trust.
- A candidate run as the same user as the examiner can read the key. Use `--as-user`.
- Someone with control of the examiner machine or account. The key is only as safe as that machine.
- Bad examiner tools. Check the commit of `~/mindbot-examiner` before you use it.
- Untracked files in the checkout under test: only tracked files are checked. Use a fresh clone.
- Weak or leaked questions. The tools check custody, not quality.
- The time in a record is the examiner machine's clock.
- The key-mode check does not run on Windows.

If the key leaks, remove its line from `keys/trusted.json`, make a new key and seal new bundles.
