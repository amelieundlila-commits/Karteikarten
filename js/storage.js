// =====================================================
//  Sicherung
// =====================================================
function markBackup() { try { localStorage.setItem('karteiLastBackup', String(Date.now())); } catch (e) {} }
function toggleBackup(s) {
    document.getElementById('backup-modal').classList.toggle('hidden', !s);
    if (s) document.getElementById('backup-text').value = JSON.stringify(appData);
    else if (view.name === 'home') render();
}
function copyBackup() {
    const t = document.getElementById('backup-text');
    t.select();
    try { navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand('copy'); }
    markBackup();
    alert("Kopiert!");
}
function downloadBackup() {
    const blob = new Blob([JSON.stringify(appData)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'kartei-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    markBackup();
}
function restoreFromFile(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const r = new FileReader();
    r.onload = e => { document.getElementById('restore-input').value = e.target.result; restoreData(); };
    r.readAsText(file);
    input.value = '';
}
function restoreData() {
    try {
        const parsed = JSON.parse(document.getElementById('restore-input').value);
        if (!confirm("Das ersetzt alle aktuellen Karten durch die Sicherung. Fortfahren?")) return;
        appData = parsed.folders ? parsed : { folders: parsed };
        ensureData();
        persist(); toggleBackup(false); goHome(); alert("Sicherung erfolgreich geladen!");
    } catch (e) { alert("Ungültiges JSON-Format!"); }
}

// =====================================================
//  Einstellungen
// =====================================================
function applyTheme() {
    let t = 'auto';
    try { t = localStorage.getItem('karteiTheme') || 'auto'; } catch (e) {}
    document.documentElement.setAttribute('data-theme', t);
}
function langOptions(selected) {
    return LANGS.map(l => `<option value="${l[0]}" ${l[0] === selected ? 'selected' : ''}>${l[1]}</option>`).join('');
}
function toggleSettings(s) {
    document.getElementById('settings-modal').classList.toggle('hidden', !s);
    if (!s) return;
    document.getElementById('set-goal').value = appData.settings.goal;
    document.getElementById('set-lang-front').innerHTML = langOptions(appData.settings.langFront);
    document.getElementById('set-lang-back').innerHTML = langOptions(appData.settings.langBack);
    let t = 'auto';
    try { t = localStorage.getItem('karteiTheme') || 'auto'; } catch (e) {}
    document.getElementById('set-theme').value = t;
    const getLs = (k, fallback = '') => { try { return localStorage.getItem(k) || fallback; } catch (e) { return fallback; } };
    document.getElementById('set-deepseek-api-key').value = getLs('DEEPSEEK_API_KEY');
    document.getElementById('set-deepseek-base-url').value = getLs('DEEPSEEK_BASE_URL', 'https://api.deepseek.com');
    document.getElementById('set-deepseek-model').value = getLs('DEEPSEEK_MODEL');
    document.getElementById('set-jev-api-key').value = getLs('JEV_API_KEY');
}
function saveSettings() {
    const goal = parseInt(document.getElementById('set-goal').value);
    appData.settings.goal = goal > 0 ? Math.min(goal, 500) : 20;
    appData.settings.langFront = document.getElementById('set-lang-front').value;
    appData.settings.langBack = document.getElementById('set-lang-back').value;
    try { localStorage.setItem('karteiTheme', document.getElementById('set-theme').value); } catch (e) {}
    const setLs = (k, id) => {
        const val = document.getElementById(id).value.trim();
        try {
            if (val) localStorage.setItem(k, val);
            else localStorage.removeItem(k);
        } catch (e) {}
    };
    setLs('DEEPSEEK_API_KEY', 'set-deepseek-api-key');
    setLs('DEEPSEEK_BASE_URL', 'set-deepseek-base-url');
    setLs('DEEPSEEK_MODEL', 'set-deepseek-model');
    setLs('JEV_API_KEY', 'set-jev-api-key');
    applyTheme();
    toggleSettings(false);
    saveData();
}

// =====================================================
//  Import / Export
// =====================================================
function toggleIoModal(s) {
    document.getElementById('io-modal').classList.toggle('hidden', !s);
    if (s) document.getElementById('io-text').value = '';
}
function importCards() {
    const folder = getFolder(view.currentFolderId);
    if (!folder) { alert("Bitte zuerst einen Ordner öffnen."); return; }
    const lines = document.getElementById('io-text').value.split(/\r?\n/);
    let added = 0, skippedDup = 0, invalid = 0;
    const existing = new Set();
    appData.folders.forEach(f => (f.cards || []).forEach(c => existing.add(normalizeAnswer(getCardTerm(c)) + '||' + normalizeAnswer(getCardDef(c)))));
    lines.forEach(line => {
        if (!line.trim()) return;
        let parts;
        if (line.includes('\t')) parts = line.split('\t');
        else if (line.includes(';')) parts = line.split(';');
        else if (line.includes(' | ')) parts = line.split(' | ');
        else if (line.includes(' = ')) parts = line.split(' = ');
        else { invalid++; return; }
        parts = parts.map(p => p.trim());
        const term = parts[0], def = parts[1], note = parts[2] || '';
        if (!term || !def) { invalid++; return; }
        const key = normalizeAnswer(term) + '||' + normalizeAnswer(def);
        if (existing.has(key)) { skippedDup++; return; }
        existing.add(key);
        if (!folder.cards) folder.cards = [];
        const card = { id: "card_" + Date.now() + "_" + Math.floor(Math.random() * 100000), q: term, a: def, s: 'offen' };
        if (note) card.note = note;
        folder.cards.push(card);
        added++;
    });
    saveData();
    document.getElementById('io-text').value = '';
    alert(added + " Karten importiert" + (skippedDup ? ", " + skippedDup + " übersprungen (schon vorhanden)" : "") + (invalid ? ", " + invalid + " Zeilen nicht erkannt" : "") + ".");
}
function exportCards() {
    const cards = getAllCardsRecursive(view.currentFolderId);
    const clean = s => String(s).replace(/[;\t\r\n]+/g, ',');
    document.getElementById('io-text').value = cards.map(c => clean(getCardTerm(c)) + ';' + clean(getCardDef(c)) + (c.note ? ';' + clean(c.note) : '')).join('\n');
}
function copyExport() {
    const t = document.getElementById('io-text');
    t.select();
    try { navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand('copy'); }
    alert("Kopiert!");
}
