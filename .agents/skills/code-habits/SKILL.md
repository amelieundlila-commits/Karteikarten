---
name: code-habits
description: >-
  Enforce clean TypeScript and ES module coding habits for LLM stability.
  Trigger when writing new modules or reviewing TypeScript code quality.
---

# Code Habits (Clean TypeScript)

1. **Meaningful names:** Use clear, domain-specific names (`folderId`, `remoteMeta`, `dirtyEntries`) instead of single-letter abbreviations (`f`, `c`, `d`) outside short array callbacks.
2. **Strict ES modules:** Never attach anything to `window.*` or use global variables across files.
3. **Small focused functions:** Keep functions concise and single-purpose with shallow nesting.
4. **No `innerHTML`:** Build DOM trees with `document.createElement`, `textContent`, and `replaceChildren`.
5. **Isolated Firebase:** Keep all `firebase/*` imports strictly inside `src/core/sync.ts`. Never use `onSnapshot`.
6. **Verify:** Run `npm run check:fast` to validate TypeScript, Biome, and ast-grep rules.
