# Kartei App

Offline-first **Vite + TypeScript PWA** für iPhone 15 Pro Max, iPad Air und MacBook Air, gehostet auf GitHub Pages mit manuellem Firebase-Sync.

## Projektstruktur
- `index.html`, `src/`, `public/` – App-Shell, UI-Flows (`main-menu`, `project-overview`, `exam`) & Kernlogik (`core/`)
- `manifest.json` – Automatisch aus dem Repo generierte Übersicht (`npm run manifest` / `npm run check:fast`)
- `tests/` – Playwright-Konfiguration und E2E-Tests
- `tools/` – `repo-checker.mjs` sowie alle Linter-, Format- und Analyse-Konfigurationen
- `configs/` – `vite.config.ts`, `firebase.json`, `.firebaserc`, `firestore.rules`
- `docs/` – Anforderungen & Notizen

## Lokale Entwicklung & Checks
```bash
npm install
npm run dev          # Lokaler Vite-Dev-Server
npm run check:fast   # html-validate, tsc, biome, ast-grep (nach jedem Edit)
npm run check:deep   # knip, jscpd, dependency-cruiser, vite build, playwright
npm run build        # Produktions-Build + PWA Service Worker nach dist/
```

## Bestehende Daten importieren
1. App öffnen und im Hauptmenü auf **📥** (*Sicherung & Übertragung*) tippen.
2. Vorhandenes JSON (`kartei-backup-*.json` oder `local-dev-state.json`) laden oder einfügen und **Importieren** wählen.
3. Alle importierten Ordner und Karten landen in IndexedDB und werden als *dirty* markiert, sodass der Sync-Button **Rot** wird.

*(Hinweis: Bei `npm run dev` wird eine leere lokale IndexedDB automatisch einmalig aus `local-dev-state.json` befüllt; in `dist/` wird die Datei niemals mitgebündelt.)*

## API-Keys (`localStorage` only)
`DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL` und `JEV_API_KEY` werden ausschließlich lokal im `localStorage` gespeichert (Einstellungen ⚙️) und niemals mit Firebase synchronisiert.

## Firebase / Firestore Rules
Die Sicherheitsregeln liegen in `configs/firestore.rules` (konfiguriert über `configs/firebase.json` für Projekt `karteikarten-4bf85`; beim Deploy `--config configs/firebase.json` übergeben) und erlauben ausschließlich dem angemeldeten Eigentümer (`users/{uid}/...`) Zugriff.
