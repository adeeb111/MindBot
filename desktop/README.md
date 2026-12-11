# MindBot desktop

MindBot on its own, as a small Windows app (Tauri 2), to try it on your own PC and files. It is the same engine every
app will use: just chat, teaching, likes and your folders, with nothing app-specific on top.

```
┌───────────── MindBot window (WebView2) ─────────────┐
│ chat screen          site/chat-view.ts (shared)     │
│ MindBot engine       src/ (createMindBot)           │
│ indexer              src/developmental/restraint.ts │
│ library              desktop/ui/library.ts          │
│   text in IndexedDB, at most ~8 MB in memory        │
└───────────────┬─────────────────────────────────────┘
                │ folders · add_folder · remove_folder
                │ list_files · read_file
┌───────────────▼─────────────────────────────────────┐
│ Rust shell           desktop/src-tauri              │
│ folder dialog        the only way to grant a folder │
│ lister and reader    desktop/files-core             │
│   skips online-only files, never follows links,     │
│   reads only inside picked folders, 2 MB per file   │
└─────────────────────────────────────────────────────┘
```

## How it reads your folders

- You pick folders with the Folders button. The window can read nothing else.
- It reads text files only for now: notes, Markdown, CSV, JSON, logs, HTML, code. PDF and Office files come later.
- It reads once, then rests 7 days before it looks for new or changed files. "Check now" looks at once.
- Each pass has caps on files, bytes and memory, works in short slices at about 15% of one core, and stops while
  you type or while it is answering.
- Online-only files (OneDrive, Dropbox, iCloud, Google Drive) are never opened, so nothing is downloaded.
- MindBot's budget is about 30 MB on top of the app. The library holds about 2.5 million characters (about 8 MB) at
  most, and the header shows MindBot's own memory against that budget. Removing a folder forgets what was read there.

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

Tests: `cargo test` in `files-core`, and `tests/desktop-library.test.ts` in the repo's `npm test`.
