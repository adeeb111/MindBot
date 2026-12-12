# MindBot desktop

MindBot on its own, as a small Windows app (Tauri 2), to try it on your own PC and files. It is the same engine every
app will use: just chat, teaching, likes and your folders, with nothing app-specific on top.

```
┌───────────── MindBot window (WebView2) ─────────────┐
│ chat screen          site/chat-view.ts (shared)     │
│ MindBot engine       src/ (createMindBot)           │
│ indexer              src/developmental/restraint.ts │
│ library              desktop/ui/library.ts          │
│   the list of files (no text); feeds each file      │
│   read, and tells MindBot what goes or comes back   │
│ folder index         src/folder-index.ts            │
│   (desktop/ui/folder.ts) the text, once, in         │
│   IndexedDB; a question loads only the pages it     │
│   needs into a ~2 MB working set                    │
└───────────────┬─────────────────────────────────────┘
                │ folders · add_folder · remove_folder
                │ list_files · read_file
┌───────────────▼─────────────────────────────────────┐
│ Rust shell           desktop/src-tauri              │
│ folder dialog        the only way to grant a folder │
│ lister and reader    desktop/files-core             │
│   skips online-only files, never follows links,     │
│   reads only inside picked folders, 2 MB per file,  │
│   says when a listing is incomplete                 │
└─────────────────────────────────────────────────────┘
```

## How it reads your folders

- You pick folders with the Folders button. The window can read nothing else.
- It reads text files only for now: notes, Markdown, CSV, JSON, logs, HTML, code. PDF and Office files come later.
- It reads once, then rests 7 days before it looks for new or changed files. "Check now" looks at once.
- Each pass has caps on files, bytes and memory, works in short slices at about 15% of one core, and stops while
  you type or while it is answering.
- Online-only files (OneDrive, Dropbox, iCloud, Google Drive) are never opened, so nothing is downloaded.
- A read opens the file first, then checks the open file itself: really inside a picked folder, not reached through
  a link, a plain local file, 2 MB at most. Only that open file is read.
- Each listing says whether it is complete. Kept files are forgotten only from folders listed in full: a folder that
  is offline, unplugged, unreadable, too deep or cut short by a cap or the 2-minute limit loses nothing.
- The library keeps about 2.5 million characters of text on this PC, once: in MindBot's folder index (IndexedDB).
  In memory stay only the list of files (name, folder, size, date) and the folder index's working set: the pages
  read most recently, about 2 MB at most. A question loads only the pages of the files that may answer it, scored
  as if every file were loaded. A misspelling is corrected against the folder index's own words; a question whose
  words are in no file ("and that one?") uses the files of the question before.
- Text kept by an older version (beside the list) moves into the folder index once, at start. Nothing is read again.
- A file deleted from a folder, or a folder removed, is forgotten by MindBot too, everywhere it learned from it
  (forgetSource, forgetFolder). A folder added again is learned again (relearn).
- MindBot's budget is about 30 MB on top of the app. The header shows "MindBot about N MB": the engine's own
  estimate (bot.memory(), the folder index's working set included) plus the list of files, else how much the
  window's script memory grew since before MindBot loaded. Whole MB only; the small ? says which.

## The chat screen

- MindBot puts 👀 under your message as soon as it starts on it, and a small ✓ when it has answered.
- Click a message, or press and hold it on a touch screen (a short tap does nothing, so scrolling never opens it), or
  right click it. The chat dims, the message lifts a little, reactions sit in a pill above it (❤️ 👍 👎 😂 ❓) and
  what you can do with it in a card below: Copy and Reply on any message (a reply shows the quote), Edit and Delete
  on yours (an edit is answered again), Retry on MindBot's replies, and Forget this on a reply that kept something
  (a name, a rule, a remembered line), which takes it back. Your reaction shows as a small badge on the message's
  corner; pick it again to take it off. On MindBot's replies ❤️ and 👍 are a like, and 👎 is feedback MindBot learns
  from. Enter opens it from the keyboard, arrows and Tab move inside, Escape or a tap outside closes it.

  ```
  press ─► chat dims ─► copy of the message lifts (spring, ~0.3 s) ─► pill above, card below, kept on screen
  close ─► buttons go at once ─► same motion backwards (~0.17 s) ─► message back in its place
  ```

  Nothing in the chat moves or is added between messages, and only transform and opacity animate. With reduced
  motion only opacity fades. To time it frame by frame, open the chat page with `?frames` (or set
  `localStorage['mindbot.frames'] = '1'`): the last opens and closes show in the corner.

## The window's build

`node build-ui.mjs` builds `dist-ui/`: `app.js` (the screen) and `chunks/` (MindBot's stages, each loaded the first
time it is needed, as in the memory benchmark). All paths are relative; the window's policy allows only its own
scripts (`script-src 'self'`).

## Build and run (developers)

From the repo root, then this folder:

```sh
npm ci
cd desktop
npm ci
npm run dev      # opens the app with live reload
npm run app      # a release exe in src-tauri/target/release, no installer
```

Building on Windows needs Rust and the Visual Studio C++ build tools. The app itself needs no admin rights: it
installs per user and uses the WebView2 that Windows 10 and 11 already have.

Tests: `cargo test` in `files-core`, and `tests/desktop-*.test.ts` in the repo's `npm test`.
