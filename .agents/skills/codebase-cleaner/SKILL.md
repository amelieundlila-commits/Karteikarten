---
name: codebase-cleaner
description: >-
  LLM quality gate auditing native HTML/CSS adoption, dead code, and structural rules.
  Trigger before commits or during cleanup passes.
---

# Codebase Cleaner

Audit the codebase against Kartei App's architecture:

1. **Native HTML/CSS check:**
   - Modals use `<dialog>` + `<form method="dialog">` (no custom `.modal` div overlays).
   - Auto-growing textareas use CSS `field-sizing: content` (no JS `scrollHeight` resizing).
   - Translation suggestions use native `popover` (no custom floating JS toggles).
   - All clickable actions use `<button type="button">` or `<button type="submit">` (no `<div onclick>` or `<span onclick>`).
2. **Flow structure check:**
   - Only 3 views (`main-menu`, `project-overview`, `exam`) and `core/`.
   - All dialogs live inside their parent view directory.
3. **Run deep checks:**
   - Execute `npm run check:deep` (`knip`, `jscpd`, `dependency-cruiser`, `vite build`, `playwright`).
   - Remove any unused exports, files, or duplicate blocks flagged.
