# Kartei App — Agent Rules

## Goal
Build and maintain **Kartei App** as an offline-first **Vite + TypeScript PWA** on GitHub Pages for iPhone 15 Pro Max, iPad Air, and MacBook Air with manual Firebase sync.

## Repo Manifest
- Read [manifest.json](manifest.json) first for an up-to-date map of all `src/` modules, exports, functions, imports, HTML views/dialogs, skills, and scripts.
- `manifest.json` is auto-generated from the repository (`npm run manifest`) and refreshed automatically on every `npm run check:fast` run. Never edit it by hand.

## Core Principles
- **Radical simplicity:** Keep code and features minimal. Skip error handling unless explicitly requested.
- **Native first:** Prefer native HTML and CSS (`<dialog>`, `<form method="dialog">`, `popover`, `field-sizing: content`, `<button type="button|submit">`) over custom JS UI logic.
- **Local-first, manual cloud:** Run all study and edits offline in IndexedDB. Touch Firebase only on launch metadata check and manual Main Menu Sync.
- **No due dates ("fällige"):** Never re-introduce due dates, due counters, or due queues.

## Architecture
Flow-based folder structure under `src/`:
- `src/main-menu/` — Main Menu view + `folder-dialog.html`, `backup-dialog.html`, `settings-dialog.html`
- `src/project-overview/` — Project Overview view + `card-dialog.html`, `move-dialog.html`, `io-dialog.html`
- `src/exam/` — Exam Setup & Study Session view
- `src/core/` — Shared pure logic (`types.ts`, `db.ts`, `sync.ts`, `ai.ts`); zero UI imports
- `src/main.ts` — App boot, screen switching, launch metadata check

Keep dialogs inside their parent screen folder.

## Code Rules
- Use `.ts` and ES modules only.
- Use clear, meaningful variable and function names.
- **No inline comments:** File and function names should be self-explanatory. Only if extra context is genuinely needed, place a single Python-style file annotation (`/** ... */`) on line 1 of the file — `manifest.json` extracts it automatically.
- Forbidden: `window.*` globals, inline HTML handlers (`onclick`, `oninput`, etc.), `innerHTML`, Firestore `onSnapshot`.
- Firebase imports are allowed **only** in `src/core/sync.ts`.
- **Firestore rules sync:** Whenever fields are added to `Card` or `Folder` in `src/core/types.ts`, always update `configs/firestore.rules` (`hasOnlyAllowedFields` and field validators) and deploy the updated rules via `firebase deploy --only firestore:rules` (from `configs/`), otherwise Firestore rejects manual sync writes.
- API keys (`DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`, `JEV_API_KEY`) stay in `localStorage` only and are never synced.

## Verification
- Run `npm run check:fast` right after every edit.
- Run `npm run check:deep` before commits or cleanup.
