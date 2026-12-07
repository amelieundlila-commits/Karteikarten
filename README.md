# Karteikarten - Öffentliches Repo

Nach Änderungen dürfen alle geänderten Dateien zusammen in einem Commit direkt nach `main` gepusht werden.

## Projektstruktur
Rein statisch (kein Build-Schritt nötig, läuft direkt auf GitHub Pages & lokal):
- `index.html` – HTML-Grundgerüst & Modals
- `css/styles.css` – Design, Dark-Mode, Karten- & Prüfungs-Layout
- `js/state.js` – App-Zustand (`localStorage`), Ordner-/Karten-Helfer, Lernplanung & Nachsichtsregeln
- `js/ai.js` – DeepSeek-Auswertung, „Einfach erklären“ (ELI10) & Sprachausgabe
- `js/render.js` – Rendering für Startseite, Ordner, Setup, Prüfung & Statistik
- `js/quiz.js` – Navigation, Prüfungsablauf, KI-Trigger & Nachsichtige-Bewertung-Panel
- `js/cards.js` – Ordner- & Kartenverwaltung (Anlegen, Bearbeiten, Bilder, Auto-Grow, Verschieben)
- `js/storage.js` – Sicherung/Backup, Einstellungen & Import/Export
- `js/app.js` – Tastaturkürzel, lokaler Auto-Import & Startinitialisierung

## `localStorage`-Variablen (KI-Konfiguration)
Folgende Variablen werden lokal im Browser (`localStorage`) gespeichert (nicht im Repo):
- `DEEPSEEK_API_KEY`
- `DEEPSEEK_BASE_URL`
- `DEEPSEEK_MODEL`
- `JEV_API_KEY`

## Lokal testen (vor dem Push)
Zum lokalen Testen im Browser einen HTTP-Server starten 

```bash
python3 -m http.server 8000
```

Anschließend im Browser `http://localhost:8000` öffnen.

### Daten & Keys einmalig von GitHub Pages nach `localhost` übernehmen
1. Auf der Live-Seite (GitHub Pages) in der Browser-Konsole ausführen (lädt `local-dev-state.json` herunter):
   ```js
   (() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.fromEntries(Object.entries(localStorage)), null, 2)], {type:'application/json'})); a.download = 'local-dev-state.json'; a.click(); })();
   ```
2. Die heruntergeladene Datei local-dev-state.json` direkt in diesen Projektordner legen (ist in `.gitignore`, wird also niemals gepusht).
3. `http://localhost:8000` öffnen/neu laden – alle Karten, Einstellungen und API-Keys werden einmalig automatisch in `localStorage` importiert.
   *(Um später erneut zu importieren: `localStorage.removeItem('__localDevStateImported')` und Seite neu laden.)*


