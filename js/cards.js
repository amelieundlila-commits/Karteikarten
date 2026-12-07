// =====================================================
//  Ordner
// =====================================================
function toggleFolderModal(s) { document.getElementById('folder-modal').classList.toggle('hidden', !s); }
function createFolder() {
    const name = document.getElementById('new-folder-name').value.trim();
    if (name) {
        appData.folders.push({ id: "folder_" + Date.now(), name: name, color: "#bae6fd", parent: view.currentFolderId, cards: [] });
        document.getElementById('new-folder-name').value = '';
        saveData(); toggleFolderModal(false);
    }
}
function deleteFolder(id) {
    if (confirm("Ordner wirklich löschen? (inkl. Unterordner und Karten)")) {
        const idsToDelete = getAllSubfolderIds(id);
        appData.folders = appData.folders.filter(f => !idsToDelete.includes(f.id));
        saveData(); if (view.currentFolderId === id) goHome();
    }
}

// =====================================================
//  Karten: anlegen, bearbeiten, löschen, verschieben
// =====================================================
function checkTranslation(val) {
    const clean = val.toLowerCase().trim();
    const box = document.getElementById('translation-suggestion');
    if (dictionary[clean]) {
        document.getElementById('suggestion-text').innerText = "💡 Vorschlag: " + dictionary[clean];
        box.classList.remove('hidden');
    } else { box.classList.add('hidden'); }
}
function autoGrow(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.max(46, el.scrollHeight) + 'px';
}
function autoGrowCardFields() {
    ['new-card-term', 'new-card-def', 'new-card-note'].forEach(id => autoGrow(document.getElementById(id)));
}

function applyTranslation() {
    const val = document.getElementById('new-card-term').value.toLowerCase().trim();
    if (dictionary[val]) {
        const defEl = document.getElementById('new-card-def');
        defEl.value = dictionary[val];
        autoGrow(defEl);
        document.getElementById('translation-suggestion').classList.add('hidden');
    }
}

function checkDuplicate() {
    const box = document.getElementById('duplicate-warning');
    const termVal = normalizeAnswer(document.getElementById('new-card-term').value);
    const defVal = normalizeAnswer(document.getElementById('new-card-def').value);
    if (!termVal && !defVal) { box.classList.add('hidden'); return; }
    const matches = [];
    appData.folders.forEach(f => {
        (f.cards || []).forEach(c => {
            if (c === editingCard) return;
            const t = normalizeAnswer(getCardTerm(c));
            const d = normalizeAnswer(getCardDef(c));
            const hit = (termVal && (t === termVal || d === termVal)) || (defVal && (t === defVal || d === defVal));
            if (hit) matches.push({ folder: f.name, term: getCardTerm(c), def: getCardDef(c) });
        });
    });
    if (matches.length === 0) { box.classList.add('hidden'); return; }
    let html = `<div>⚠️ Schon vorhanden${matches.length > 1 ? ' (' + matches.length + '×)' : ''}:</div>`;
    matches.slice(0, 3).forEach(m => {
        html += `<div>• <b>${esc(m.term)}</b> – ${esc(m.def)} <span style="opacity:0.75;">(Ordner: ${esc(m.folder)})</span></div>`;
    });
    if (matches.length > 3) html += `<div>… und ${matches.length - 3} weitere</div>`;
    box.innerHTML = html;
    box.classList.remove('hidden');
}

function handleImage(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        const img = new Image();
        img.onload = () => {
            const maxSide = 500;
            const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
            const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            pendingImage = canvas.toDataURL('image/jpeg', 0.75);
            showImagePreview();
        };
        img.onerror = () => alert("Das Bild konnte nicht geladen werden.");
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}
function showImagePreview() {
    const box = document.getElementById('img-preview');
    const el = document.getElementById('img-preview-el');
    if (pendingImage) { el.src = pendingImage; box.classList.remove('hidden'); }
    else { el.removeAttribute('src'); box.classList.add('hidden'); }
}
function clearImage() {
    pendingImage = null;
    document.getElementById('new-card-img').value = '';
    showImagePreview();
}

function renderCardModalLenient() {
    const box = document.getElementById('card-lenient-box');
    if (!box) return;
    if (!editingCard) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const fwd = getCardLenient(editingCard, 'fwd');
    const rev = getCardLenient(editingCard, 'rev');
    if (fwd.length === 0 && rev.length === 0) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }
    let html = '<h4>Nachsichtige Bewertung (gespeichert)</h4>';
    if (fwd.length > 0) {
        html += `<div class="card-lenient-group"><div class="card-lenient-dir">Begriff → Übersetzung</div><div class="lenient-list">` +
            fwd.map((r, i) => `<span class="lenient-pill">${esc(r)}<button type="button" title="Löschen" onclick="deleteCardModalLenient('fwd', ${i})">✕</button></span>`).join('') +
            `</div></div>`;
    }
    if (rev.length > 0) {
        html += `<div class="card-lenient-group"><div class="card-lenient-dir">Übersetzung → Begriff</div><div class="lenient-list">` +
            rev.map((r, i) => `<span class="lenient-pill">${esc(r)}<button type="button" title="Löschen" onclick="deleteCardModalLenient('rev', ${i})">✕</button></span>`).join('') +
            `</div></div>`;
    }
    box.innerHTML = html;
    box.classList.remove('hidden');
}
function deleteCardModalLenient(dir, idx) {
    if (!editingCard) return;
    removeCardLenient(editingCard, idx, dir);
    persist();
    renderCardModalLenient();
}

function updateCardModalMode() {
    const editing = !!editingCard;
    document.getElementById('card-modal-title').innerText = editing ? 'Karte bearbeiten' : 'Neue Karteikarte';
    document.getElementById('card-next-btn').innerText = editing ? 'Speichern' : 'OK & Nächste Karte';
    document.getElementById('card-done-btn').classList.toggle('hidden', editing);
    document.getElementById('card-cancel-btn').classList.toggle('hidden', !editing);
    renderCardModalLenient();
}
function resetCardForm() {
    document.getElementById('new-card-term').value = '';
    document.getElementById('new-card-def').value = '';
    document.getElementById('new-card-note').value = '';
    document.getElementById('translation-suggestion').classList.add('hidden');
    clearImage();
    checkDuplicate();
    autoGrowCardFields();
    document.getElementById('new-card-term').focus();
}
function toggleCardModal(s) {
    document.getElementById('card-modal').classList.toggle('hidden', !s);
    if (!s) { editingCard = null; return; }
    resetCardForm();
    if (editingCard) {
        document.getElementById('new-card-term').value = getCardTerm(editingCard);
        document.getElementById('new-card-def').value = getCardDef(editingCard);
        document.getElementById('new-card-note').value = editingCard.note || '';
        if (editingCard.img) { pendingImage = editingCard.img; showImagePreview(); }
    }
    updateCardModalMode();
    checkDuplicate();
    autoGrowCardFields();
}
function editCard(cIdx) {
    const f = getFolder(view.currentFolderId);
    if (!f || !f.cards || !f.cards[cIdx]) return;
    editingCard = f.cards[cIdx];
    toggleCardModal(true);
}
function saveEditedCard() {
    const term = document.getElementById('new-card-term').value.trim();
    const def = document.getElementById('new-card-def').value.trim();
    const note = document.getElementById('new-card-note').value.trim();
    if (!term || !def) { alert("Bitte Begriff und Übersetzung ausfüllen."); return; }
    editingCard.q = term;
    editingCard.a = def;
    if (note) editingCard.note = note; else delete editingCard.note;
    if (pendingImage) editingCard.img = pendingImage; else delete editingCard.img;
    saveData();
    toggleCardModal(false);
}
function createCard(closeModal) {
    if (editingCard) { saveEditedCard(); return; }
    const term = document.getElementById('new-card-term').value.trim();
    const def = document.getElementById('new-card-def').value.trim();
    const note = document.getElementById('new-card-note').value.trim();
    if (!term || !def) {
        if (closeModal) toggleCardModal(false);
        return;
    }
    const folder = getFolder(view.currentFolderId);
    if (folder) {
        if (!folder.cards) folder.cards = [];
        const newCard = { id: "card_" + Date.now() + "_" + Math.floor(Math.random() * 1000), q: term, a: def, s: 'offen' };
        if (note) newCard.note = note;
        if (pendingImage) newCard.img = pendingImage;
        folder.cards.push(newCard);
        saveData();
    }
    if (closeModal) toggleCardModal(false);
    else resetCardForm();
}
function deleteCard(cIdx) {
    const folder = getFolder(view.currentFolderId);
    if (folder && folder.cards && confirm("Karte wirklich löschen?")) { folder.cards.splice(cIdx, 1); saveData(); }
}

function moveCard(cIdx) {
    const f = getFolder(view.currentFolderId);
    if (!f || !f.cards || !f.cards[cIdx]) return;
    const others = appData.folders.filter(x => x.id !== f.id);
    if (others.length === 0) { alert("Es gibt keinen anderen Ordner. Lege zuerst einen weiteren Ordner an."); return; }
    movingCard = f.cards[cIdx]; movingFromFolder = f;
    document.getElementById('move-card-label').innerText = getCardTerm(movingCard) + ' – ' + getCardDef(movingCard);
    document.getElementById('move-target').innerHTML = others
        .map(x => ({ id: x.id, label: folderPath(x) }))
        .sort((a, b) => a.label.localeCompare(b.label))
        .map(x => `<option value="${x.id}">${esc(x.label)}</option>`).join('');
    document.getElementById('move-modal').classList.remove('hidden');
}
function toggleMoveModal(s) {
    document.getElementById('move-modal').classList.toggle('hidden', !s);
    if (!s) { movingCard = null; movingFromFolder = null; }
}
function confirmMove() {
    const target = getFolder(document.getElementById('move-target').value);
    if (!target || !movingCard || !movingFromFolder) { toggleMoveModal(false); return; }
    movingFromFolder.cards = (movingFromFolder.cards || []).filter(c => c !== movingCard);
    if (!target.cards) target.cards = [];
    target.cards.push(movingCard);
    toggleMoveModal(false);
    saveData();
}
