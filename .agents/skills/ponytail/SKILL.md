---
name: ponytail
description: >-
  Keep code radically simple and minimal. Trigger when reviewing or refactoring code
  to strip unnecessary abstractions, error handling boilerplate, and over-engineering.
---

# Ponytail (Radical Simplicity)

Trim every file down to its essential behavior:

1. **No speculative error handling:** Skip `try/catch` and fallback branches unless explicitly requested.
2. **No single-use abstractions:** Inline trivial helpers or wrappers used only once.
3. **No dead code or unused options:** Remove unused parameters, flags, and comments explaining *what* the code does.
4. **Flat control flow:** Prefer early returns over nested `if/else` blocks.
5. **Verify:** Run `npm run check:fast` after trimming.
