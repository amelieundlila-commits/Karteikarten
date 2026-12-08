---
name: grill-me
description: >-
  Challenge assumptions and check edge cases before writing or changing code.
  Trigger when starting a feature, sync change, or schema edit to verify requirements upfront.
---

# Grill Me (Edge-Case & Assumption Check)

Before coding, systematically question the proposed change:

1. **Data & Sync Edge Cases:**
   - What happens offline when IndexedDB is written and the user hasn't synced yet?
   - Does every local create/update/soft-delete update `updatedAt` and add to `dirty`?
   - Are there more than 500 writes in a batch (`writeBatch` limit)?
   - Are `conflictLogs` capped at 30 both locally and in Firestore?
2. **Schema & Compatibility:**
   - Does it break legacy `karteiFullData` or `local-dev-state.json` JSON import?
   - Are `DEEPSEEK_API_KEY` and `JEV_API_KEY` guaranteed to stay in `localStorage` only?
3. **UI & Cross-Device State:**
   - Are any "fällige" (due date) concepts creeping back in?
   - Does it work at `430×932` (iPhone 15 Pro Max) with `env(safe-area-inset-*)` and 44×44px tap targets?
4. **Scope Check:**
   - Can this feature be deleted or simplified with native HTML/CSS?
