// =====================================================
//  Rendering
// =====================================================
function directionToggleHtml() {
    return `
        <div class="dir-toggle">
            <div class="dir-btn ${direction === 'fwd' ? 'active' : ''}" onclick="setDirection('fwd')">Begriff → Übersetzung<small>z. B. Deutsch → Englisch</small></div>
            <div class="dir-btn ${direction === 'rev' ? 'active' : ''}" onclick="setDirection('rev')">Übersetzung → Begriff<small>z. B. Englisch → Deutsch</small></div>
        </div>
    `;
}

function summaryHtml() {
    const goal = Math.max(1, parseInt(appData.settings.goal) || 20);
    const done = doneToday();
    const pct = Math.min(100, Math.round(done / goal * 100));
    const streak = computeStreak();
    const dueCount = getAllCardsRecursive(ALL).filter(isDue).length;
    return `
        <div class="summary">
            <div class="sum-row">
                <span>🔥 ${streak} ${streak === 1 ? 'Tag' : 'Tage'} in Folge</span>
                <span>Heute ${done} / ${goal} ${done >= goal ? '🎉' : ''}</span>
            </div>
            <div class="progress"><div class="progress-bar ${done >= goal ? 'done' : ''}" style="width:${pct}%"></div></div>
            <div class="sum-row">
                <span class="muted-small" style="font-size:13px;">📅 ${dueCount} ${dueCount === 1 ? 'Karte' : 'Karten'} fällig</span>
                <button class="btn-small" ${dueCount === 0 ? 'disabled' : ''} onclick="startDueAll()">Fällige üben</button>
            </div>
        </div>
    `;
}

function backupReminderHtml() {
    const total = getAllCardsRecursive(ALL).length;
    if (total === 0) return '';
    let last = 0;
    try { last = parseInt(localStorage.getItem('karteiLastBackup') || '0') || 0; } catch (e) {}
    const days = last ? Math.floor((Date.now() - last) / DAY) : null;
    if (last && days < 7) return '';
    const txt = last ? `Letzte Sicherung vor ${days} ${days === 1 ? 'Tag' : 'Tagen'}` : 'Noch keine Sicherung gemacht';
    return `<div class="banner warn" onclick="toggleBackup(true)"><span>💾 ${txt} – jetzt sichern</span><span>›</span></div>`;
}

function folderRowHtml(f, isRoot) {
    const letter = f.name.charAt(0).toUpperCase();
    const subfolders = getSubfolders(f.id);
    const allCards = getAllCardsRecursive(f.id);
    const dueN = allCards.filter(isDue).length;
    return `
        <div class="card-item" onclick="openFolder('${f.id}')">
            <div style="display:flex; align-items:center;">
                <div class="badge-letter" style="background:${f.color || (isRoot ? '#bae6fd' : '#dcfce7')}">${esc(letter)}</div>
                <div>
                    <h3 style="margin:0; font-size:17px; font-weight:700;">${esc(f.name)}</h3>
                    <span style="font-size:13px; color:var(--text-muted); font-weight:600;">${allCards.length} Karten${subfolders.length > 0 ? ' · ' + subfolders.length + ' Unterordner' : ''}${dueN > 0 ? ' · 📅 ' + dueN + ' fällig' : ''}</span>
                </div>
            </div>
            <span class="act" onclick="event.stopPropagation(); deleteFolder('${f.id}')">🗑️</span>
        </div>
    `;
}

function renderHome() {
    const rootFolders = getSubfolders(null);
    const total = getAllCardsRecursive(ALL).length;
    let html = `
        <div class="header">
            <div class="logo">🗂️ Kartei</div>
            <div style="display:flex; gap:8px;">
                <div class="icon-box" title="Statistik" onclick="openStats()">📊</div>
                <div class="icon-box" title="Einstellungen" onclick="toggleSettings(true)">⚙️</div>
                <div class="icon-box" title="Sicherung" onclick="toggleBackup(true)">📥</div>
                <div class="icon-box" title="Neuer Ordner" onclick="toggleFolderModal(true)">➕</div>
            </div>
        </div>
    `;
    if (total > 0) { html += directionToggleHtml() + summaryHtml(); }
    html += backupReminderHtml();
    if (rootFolders.length === 0) {
        html += `<div class="banner"><span>Noch keine Ordner. Klicke auf ➕ oder lade eine Sicherung über 📥!</span></div>`;
    }
    if (total > 0) {
        html += `<input type="text" id="search-input" class="search-input" placeholder="🔍 Vokabel suchen (alle Ordner) …" value="${esc(view.search || '')}" oninput="doSearch(this.value)">`;
    }
    html += `<div id="search-results" class="hidden"></div><div id="folder-list">`;
    rootFolders.forEach(f => { html += folderRowHtml(f, true); });
    html += `</div>`;
    document.getElementById('app').innerHTML = html;
    updateSearchResults();
}

function renderFolder() {
    const f = getFolder(view.currentFolderId);
    if (!f) { goHome(); return; }
    const subfolders = getSubfolders(f.id);
    const directCards = f.cards || [];
    const branch = getAllCardsRecursive(f.id);
    const richtig = branch.filter(c => getCardStatus(c) === 'richtig').length;
    const mittel = branch.filter(c => getCardStatus(c) === 'mittel').length;
    const falsch = branch.filter(c => getCardStatus(c) === 'falsch').length;
    const offen = branch.filter(c => getCardStatus(c) === 'offen').length;
    const dueN = branch.filter(isDue).length;
    const starN = branch.filter(c => c.star).length;

    let html = `
        <a class="back-link" onclick="${f.parent ? `openFolder('${f.parent}')` : 'goHome()'}">‹ ${f.parent ? 'Übergeordneter Ordner' : 'Hauptübersicht'}</a>
        <div style="display:flex; justify-content:space-between; align-items:center;">
            <h1 style="margin:0; font-size:30px; font-weight:800;">${esc(f.name)}</h1>
            <div class="icon-box" title="Neue Karte" onclick="toggleCardModal(true)">➕</div>
        </div>
        ${directionToggleHtml()}
        <div class="chips">
            <span class="chip green">● Richtig ${richtig}</span>
            <span class="chip yellow">● Mittel ${mittel}</span>
            <span class="chip red">● Falsch ${falsch}</span>
            <span class="chip">● Offen ${offen}</span>
            <span class="chip blue">📅 Fällig ${dueN}</span>
            <span class="chip yellow">★ ${starN}</span>
        </div>
        <div style="display:flex; gap:10px; margin-bottom:28px; flex-wrap:wrap;">
            <button class="btn-primary" style="width:auto;" onclick="openSetup()">Prüfung starten</button>
            <button class="btn-secondary" style="width:auto; margin:0;" onclick="toggleFolderModal(true)">+ Unterordner</button>
            <button class="btn-secondary" style="width:auto; margin:0;" onclick="toggleIoModal(true)">⇅ Import / Export</button>
        </div>
    `;

    if (subfolders.length > 0) {
        html += `<h3 style="color:var(--text-muted); font-size:13px; text-transform:uppercase; margin-bottom:12px;">Unterordner</h3>`;
        subfolders.forEach(sub => { html += folderRowHtml(sub, false); });
    }

    html += `<h3 style="color:var(--text-muted); font-size:13px; text-transform:uppercase; margin-top:24px; margin-bottom:12px;">Karten in diesem Ordner</h3>`;
    if (directCards.length === 0) html += `<p style="color:var(--text-muted); font-size:14px;">Keine direkten Karten.</p>`;

    directCards.forEach((c, cIdx) => {
        const st = getCardStatus(c);
        const statusColor = st === 'richtig' ? 'var(--green)' : st === 'mittel' ? 'var(--yellow)' : st === 'falsch' ? 'var(--red)' : '#cbd5e1';
        const dl = dueLabel(c);
        html += `
            <div class="card-item" style="cursor:default;">
                <div style="min-width:0;">
                    <span style="display:inline-block; width:10px; height:10px; border-radius:50%; background:${statusColor}; margin-right:10px;"></span>
                    <strong style="font-size:16px;">${esc(getCardTerm(c))}</strong>
                    <div style="color:var(--text-muted); font-size:14px; margin-left:20px; font-weight:500;">${esc(getCardDef(c))}</div>
                    ${c.note ? `<div style="color:var(--text-muted); font-size:12px; margin-left:20px; font-style:italic;">${esc(c.note)}</div>` : ''}
                    ${dl ? `<div class="muted-small" style="margin-left:20px;">${dl}</div>` : ''}
                </div>
                <div class="actions">
                    ${c.img ? `<img class="thumb" src="${c.img}" alt="">` : ''}
                    <span class="star-mini ${c.star ? 'on' : ''}" title="Markieren" onclick="toggleStarCard(${cIdx})">${c.star ? '★' : '☆'}</span>
                    <span class="act" title="Bearbeiten" onclick="editCard(${cIdx})">✏️</span>
                    <span class="act" title="Verschieben" onclick="moveCard(${cIdx})">📁</span>
                    <span class="act" title="Löschen" onclick="deleteCard(${cIdx})">🗑️</span>
                </div>
            </div>
        `;
    });
    document.getElementById('app').innerHTML = html;
}

function renderSetup() {
    updateSetupCards();
    const all = getAllCardsRecursive(view.currentFolderId);
    const opts = [['all', 'Alle Karten'], ['due', '📅 Heute fällig'], ['mittel_falsch', 'Mittel und falsch'], ['falsch', 'Nur falsch'], ['offen', 'Noch nicht geprüft'], ['star', '★ Markiert']];
    const optsHtml = opts.map(o => `<div class="option-box ${setup.filter === o[0] ? 'active' : ''}" onclick="setFilter('${o[0]}')"><span>${o[1]}</span> <span class="count-badge">${filterCards(all, o[0]).length}</span></div>`).join('');
    document.getElementById('app').innerHTML = `
        <a class="back-link" onclick="leaveToFolder()">‹ ${view.currentFolderId === ALL ? 'Übersicht' : 'Ordner'}</a>
        <h1 style="margin:0; font-size:28px; font-weight:800;">Prüfung starten</h1>
        <p style="color:var(--text-muted); margin-top:2px; font-weight:600;">${esc(folderLabel(view.currentFolderId))}</p>
        <div class="section-title">Lernrichtung</div>
        ${directionToggleHtml()}
        <div class="section-title">Welche Karten?</div>
        <div class="grid-2">${optsHtml}</div>
        <div class="section-title">Reihenfolge</div>
        <div class="dir-toggle">
            <div class="dir-btn ${setup.shuffle ? 'active' : ''}" onclick="setShuffle(true)">🔀 Gemischt</div>
            <div class="dir-btn ${!setup.shuffle ? 'active' : ''}" onclick="setShuffle(false)">➡️ Der Reihe nach</div>
        </div>
        <div class="section-title">Wie viele Fragen?</div>
        <div class="slider-box">
            <div class="big-number" id="count-display">${setup.questionCount}</div>
            <div class="sub-text">von ${setup.availableCards.length} Karten</div>
            <input type="range" min="1" max="${Math.max(1, setup.availableCards.length)}" value="${setup.questionCount}" oninput="updateCount(this.value)">
            <button class="btn-secondary" onclick="setMaxCount()">Alle ${setup.availableCards.length} Fragen</button>
        </div>
        <button class="btn-primary" style="margin-top:24px;" ${setup.availableCards.length === 0 ? 'disabled' : ''} onclick="startQuiz()">Starten</button>
    `;
}

function renderQuiz() {
    const app = document.getElementById('app');
    const card = quiz.cards[quiz.index];
    const undoBtn = quiz.history.length > 0 ? `<button class="btn-secondary" onclick="undoRating()">↩ Letzte Bewertung rückgängig</button>` : '';

    if (!card) {
        const r = quiz.results;
        app.innerHTML = `
            <div style="text-align:center; padding:40px 0 10px;">
                <h2>🎉 Prüfung abgeschlossen!</h2>
                <div class="chips" style="justify-content:center;">
                    <span class="chip green">Richtig ${r.richtig}</span>
                    <span class="chip yellow">Mittel ${r.mittel}</span>
                    <span class="chip red">Falsch ${r.falsch}</span>
                </div>
                <p class="muted-small">Heute insgesamt: ${doneToday()} / ${Math.max(1, parseInt(appData.settings.goal) || 20)} Karten</p>
                <button class="btn-primary" onclick="leaveToFolder()">Zurück</button>
                ${undoBtn}
            </div>`;
        return;
    }

    const userAns = quiz.userAnswer || "";
    const isEmptyAns = !String(userAns).trim();
    const jev = quiz.jev;
    const suggest = (quiz.flipped && jev.status === 'done') ? (jev.recommendation || '') : '';
    const isNotRight = quiz.flipped && (suggest === 'mittel' || suggest === 'falsch');

    let mineCls = '';
    let mineLabel = 'Deine Antwort';
    if (quiz.flipped) {
        if (jev.status === 'loading') {
            mineLabel = 'Deine Antwort · KI wertet aus …';
        } else if (jev.status === 'error') {
            mineCls = 'nok';
            mineLabel = 'Deine Antwort · KI-Fehler';
        } else if (jev.status === 'done') {
            if (suggest === 'richtig') { mineCls = 'ok'; mineLabel = 'Deine Antwort · ✓ KI: richtig'; }
            else if (suggest === 'mittel') { mineCls = 'close'; mineLabel = 'Deine Antwort · ≈ KI: mittel'; }
            else if (suggest === 'falsch') { mineCls = 'nok'; mineLabel = 'Deine Antwort · ✗ KI: falsch'; }
        }
    }

    let bodyHtml;
    if (quiz.flipped) {
        bodyHtml = `
            <div class="answer-compare">
                <div class="answer-row mine ${mineCls}">
                    <div class="answer-label">${mineLabel}</div>
                    <div class="answer-value">${isEmptyAns ? '<em>– nichts eingegeben –</em>' : esc(userAns)}</div>
                </div>
                <div class="answer-row correct">
                    <div class="answer-label">Richtige Antwort <span class="speak" onclick="speakQuiz('answer')" title="Vorlesen">🔊</span></div>
                    <div class="answer-value">${esc(getAnswer(card))}</div>
                </div>
                ${card.note ? `<div class="answer-row note"><div class="answer-label">Notiz</div><div class="answer-value">${esc(card.note)}</div></div>` : ''}
            </div>
            ${card.img ? `<img class="card-img" src="${card.img}" alt="">` : ''}
        `;
    } else {
        bodyHtml = `<input type="text" id="quiz-answer" class="answer-input" placeholder="Schreibe deine Antwort ..." value="${esc(userAns)}" autocomplete="off" oninput="quiz.userAnswer = this.value" onkeydown="if(event.key==='Enter'){flipQuizCard();}">`;
    }

    let belowCardHtml = '';
    if (quiz.flipped && jev.status === 'error') {
        belowCardHtml += `
            <div class="ai-box error">
                <div class="ai-box-title">KI-Auswertung fehlgeschlagen</div>
                <div>${esc(jev.error)}</div>
            </div>`;
    }
    if (quiz.flipped && quiz.explain.status === 'loading') {
        belowCardHtml += `
            <div class="ai-box loading">
                <div class="ai-box-title">Einfach erklärt (DeepSeek)</div>
                <div>Erklärung wird erstellt …</div>
            </div>`;
    } else if (quiz.flipped && quiz.explain.status === 'error') {
        belowCardHtml += `
            <div class="ai-box error">
                <div class="ai-box-title">DeepSeek-Fehler</div>
                <div>${esc(quiz.explain.error)}</div>
            </div>`;
    } else if (quiz.flipped && quiz.explain.status === 'done') {
        belowCardHtml += `
            <div class="ai-box">
                <div class="ai-box-title">Einfach erklärt (DeepSeek)</div>
                <div>${esc(quiz.explain.text).replace(/\n/g, '<br>')}</div>
            </div>`;
    }

    let subActionsHtml = '';
    if (isNotRight) {
        const existingRules = getCardLenient(card, direction);
        const rulesHtml = existingRules.length > 0
            ? `<div class="lenient-list">${existingRules.map((rule, idx) => `<span class="lenient-pill">${esc(rule)}<button title="Entfernen" onclick="deleteQuizLenientRule(${idx})">✕</button></span>`).join('')}</div>`
            : '';
        subActionsHtml = `
            <div class="rating-subgrid">
                <button class="btn-lenient-toggle ${quiz.lenientOpen ? 'active' : ''}" onclick="toggleLenientPanel()">Nachsichtige Bewertung</button>
                <button class="btn-explain" ${quiz.explain.status === 'loading' ? 'disabled' : ''} onclick="requestSimpleExplanation()">${quiz.explain.status === 'loading' ? 'Lädt …' : 'Einfach erklären'}</button>
            </div>
            ${quiz.lenientOpen ? `
                <div class="lenient-panel">
                    <div class="lenient-panel-title">Was in Zukunft ignorieren</div>
                    <div class="lenient-row">
                        <input type="text" id="quiz-lenient-input" placeholder="z. B. Begriff ignorieren oder Alternative erlauben …" value="${esc(quiz.lenientInput)}" oninput="quiz.lenientInput = this.value" onkeydown="if(event.key==='Enter'){saveQuizLenientRule();}">
                        <button class="btn-primary" onclick="saveQuizLenientRule()">Speichern</button>
                    </div>
                    ${quiz.lenientSavedMsg ? `<div class="lenient-saved-msg">${esc(quiz.lenientSavedMsg)}</div>` : ''}
                    ${rulesHtml}
                </div>
            ` : ''}
        `;
    }

    app.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
            <a class="back-link" onclick="leaveToFolder()" style="margin:0;">‹ Pausieren</a>
            <div style="display:flex; align-items:center; gap:14px;">
                <span style="font-weight:700; color:var(--text-muted); font-size:14px;">Frage ${quiz.index + 1} von ${quiz.cards.length}</span>
                <span class="star-btn ${card.star ? 'on' : ''}" title="Frage markieren" onclick="toggleStarQuiz()">${card.star ? '★' : '☆'}</span>
            </div>
        </div>
        <div class="paper-card">
            <div class="paper-header"><span>Frage · ${direction === 'rev' ? 'Übersetzung → Begriff' : 'Begriff → Übersetzung'}</span><span>${esc(folderLabel(view.currentFolderId))}</span></div>
            <div class="paper-body">
                <div class="question-text">${esc(getPrompt(card))}<span class="speak" onclick="speakQuiz('prompt')" title="Vorlesen">🔊</span></div>
                ${bodyHtml}
            </div>
        </div>
        ${belowCardHtml}
        <button class="btn-primary" style="margin-bottom:16px;" onclick="flipQuizCard()">${quiz.flipped ? 'Zurück zur Eingabe' : 'Umdrehen'}</button>
        <div class="rating-grid">
            <button class="btn-rate btn-green ${suggest === 'richtig' ? 'suggest' : ''}" ${!quiz.flipped ? 'disabled' : ''} onclick="rateQuizCard('richtig')">Richtig${suggest === 'richtig' ? '<span class="rec-badge">● KI-Empfehlung</span>' : ''}</button>
            <button class="btn-rate btn-yellow ${suggest === 'mittel' ? 'suggest' : ''}" ${!quiz.flipped ? 'disabled' : ''} onclick="rateQuizCard('mittel')">Mittel${suggest === 'mittel' ? '<span class="rec-badge">● KI-Empfehlung</span>' : ''}</button>
            <button class="btn-rate btn-red ${suggest === 'falsch' ? 'suggest' : ''}" ${!quiz.flipped ? 'disabled' : ''} onclick="rateQuizCard('falsch')">Falsch${suggest === 'falsch' ? '<span class="rec-badge">● KI-Empfehlung</span>' : ''}</button>
        </div>
        ${subActionsHtml}
        ${undoBtn}
    `;

    if (!quiz.flipped) {
        const inp = document.getElementById('quiz-answer');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
}

function barChartHtml(items) {
    const max = Math.max(1, ...items.map(i => i.value));
    return `<div class="chart">` + items.map(i => `
        <div class="bar-col">
            <div class="bar-val">${i.value || ''}</div>
            <div class="bar ${i.hl ? 'hl' : ''}" style="height:${Math.round(i.value / max * 90)}px; ${i.value ? '' : 'opacity:0.2;'}"></div>
            <div class="bar-lbl">${i.label}</div>
        </div>`).join('') + `</div>`;
}

function renderStats() {
    const days = appData.stats.days;
    const t = today();
    const all = getAllCardsRecursive(ALL);

    let last14 = [];
    for (let i = 13; i >= 0; i--) {
        const d = t - i;
        last14.push({ label: WEEKDAYS[new Date(d * DAY).getUTCDay()], value: (days[d] || {}).n || 0, hl: i === 0 });
    }
    let n7 = 0, r7 = 0;
    for (let i = 0; i < 7; i++) { const x = days[t - i]; if (x) { n7 += x.n; r7 += x.r; } }
    let totalAll = 0;
    Object.keys(days).forEach(k => { totalAll += days[k].n || 0; });

    let forecast = [];
    for (let i = 0; i < 7; i++) {
        const cnt = all.filter(c => {
            const d = cardDue(c);
            if (d === null) return false;
            return i === 0 ? d <= t : d === t + i;
        }).length;
        forecast.push({ label: i === 0 ? 'Heute' : WEEKDAYS[new Date((t + i) * DAY).getUTCDay()], value: cnt, hl: i === 0 });
    }

    const cnt = s => all.filter(c => getCardStatus(c) === s).length;
    document.getElementById('app').innerHTML = `
        <a class="back-link" onclick="goHome()">‹ Hauptübersicht</a>
        <h1 style="margin:0 0 4px; font-size:28px; font-weight:800;">📊 Statistik</h1>
        ${directionToggleHtml()}
        <div class="stat-grid">
            <div class="stat-box"><div class="stat-num">🔥 ${computeStreak()}</div><div class="stat-lbl">Tage in Folge</div></div>
            <div class="stat-box"><div class="stat-num">${n7 ? Math.round(r7 / n7 * 100) + '%' : '–'}</div><div class="stat-lbl">Richtig (7 Tage)</div></div>
            <div class="stat-box"><div class="stat-num">${totalAll}</div><div class="stat-lbl">Bewertungen gesamt</div></div>
        </div>
        <div class="section-title">Geübte Karten pro Tag (letzte 14 Tage)</div>
        ${barChartHtml(last14)}
        <div class="section-title">Fällig in den nächsten 7 Tagen</div>
        ${barChartHtml(forecast)}
        <div class="section-title">Alle Karten (${all.length}) – ${direction === 'rev' ? 'Übersetzung → Begriff' : 'Begriff → Übersetzung'}</div>
        <div class="chips">
            <span class="chip green">● Richtig ${cnt('richtig')}</span>
            <span class="chip yellow">● Mittel ${cnt('mittel')}</span>
            <span class="chip red">● Falsch ${cnt('falsch')}</span>
            <span class="chip">● Offen ${cnt('offen')}</span>
            <span class="chip yellow">★ ${all.filter(c => c.star).length}</span>
        </div>
    `;
}

function render() {
    if (view.name === "home") renderHome();
    else if (view.name === "folder") renderFolder();
    else if (view.name === "setup") renderSetup();
    else if (view.name === "quiz") renderQuiz();
    else if (view.name === "stats") renderStats();
}
