---
name: check-deploy
description: >-
  Fetch the latest GitHub Actions deployment status, step results, and check-run
  annotations for Kartei App. Trigger when verifying a push to GitHub Pages or
  checking pipeline warnings/failures.
---

# Check GitHub Pages Deploy

1. Run `npm run check:deploy` (requires network access outside sandbox).
2. Report:
   - Workflow status, conclusion, commit SHA, and run URL.
   - Any failed steps or warning/failure annotations.
3. If `check:deploy` exits non-zero or shows warnings, diagnose the failing step or annotation and propose/apply a fix.
