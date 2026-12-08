---
name: apple-hig-skills
description: >-
  Review UI against Apple Human Interface Guidelines for iPhone 15 Pro Max, iPad Air,
  and MacBook Air. Trigger when updating styles, layouts, or interactive controls.
---

# Apple HIG & Apple Design Review

Check every screen and dialog against Apple platform standards:

1. **Typography & Colors:**
   - Uses `-apple-system, BlinkMacSystemFont` system font stack (no external Google Fonts).
   - Uses semantic Apple system palette tokens that automatically adapt to Light and Dark mode (`prefers-color-scheme`).
2. **Safe Areas & Viewport:**
   - `viewport-fit=cover` is present in `index.html`.
   - Padding accounts for `env(safe-area-inset-top)`, `env(safe-area-inset-right)`, `env(safe-area-inset-bottom)`, `env(safe-area-inset-left)` for iPhone 15 Pro Max Dynamic Island and Home Indicator.
3. **Touch Targets & Ergonomics:**
   - Every interactive button, segmented control option, and row action meets `min-height: 44px; min-width: 44px`.
   - Single-column layout (`max-width: 680px`) with zero horizontal overflow at `430×932` (iPhone 15 Pro Max), `820×1180` (iPad Air), and `1440×900` (MacBook Air).
4. **Native Feel:**
   - Grouped inset lists, pill segmented controls, crisp hairline borders, subtle backdrop blur on `<dialog>::backdrop`.
