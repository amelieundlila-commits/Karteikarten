// =====================================================
//  Navigation
// =====================================================
function goHome() { view = { name: "home", currentFolderId: null, search: "" }; render(); }
function openFolder(id) { view = { name: "folder", currentFolderId: id }; render(); }
function openSetup() { view.name = "setup"; render(); }
function openStats() { view = { name: "stats", currentFolderId: null }; render(); }
function leaveToFolder() { if (view.currentFolderId === ALL) goHome(); else openFolder(view.currentFolderId); }

function setDirection(d) {
    direction = d;
    try { localStorage.setItem('karteiDirection', d); } catch (e) {}
    render();
}

function startDueAll() {
    const due = getAllCardsRecursive(ALL).filter(isDue).length;
    const goal = Math.max(1, parseInt(appData.settings.goal) || 20);
    setup.filter = 'due';
    setup.questionCount = Math.max(1, Math.min(due, goal));
    view = { name: "setup", currentFolderId: ALL };
    render();
}

// ---------- Suche ----------
function doSearch(q) { view.search = q; updateSearchResults(); }
function updateSearchResults() {
    const box = document.getElementById('search-results');
    const list = document.getElementById('folder-list');
    if (!box || !list) return;
    const q = normalizeAnswer(view.search || '');
    if (!q) { box.classList.add('hidden'); list.classList.remove('hidden'); return; }
    searchHits = [];
    appData.folders.forEach(f => (f.cards || []).forEach(c => {
        if ([getCardTerm(c), getCardDef(c), c.note || ''].some(t => normalizeAnswer(t).includes(q))) searchHits.push({ card: c, folder: f });
    }));
    let html = `<div class="muted-small" style="margin-bottom:10px;">${searchHits.length} Treffer</div>`;
    searchHits.slice(0, 50).forEach((h, i) => {
        html += `
            <div class="card-item" onclick="openFolder('${h.folder.id}')">
                <div style="min-width:0;">
                    <strong style="font-size:16px;">${esc(getCardTerm(h.card))}</strong>
                    <div style="color:var(--text-muted); font-size:14px; font-weight:500;">${esc(getCardDef(h.card))}</div>
                    <div class="muted-small">📁 ${esc(folderPath(h.folder))}</div>
                </div>
                <div class="actions">
                    <span class="star-mini ${h.card.star ? 'on' : ''}" onclick="event.stopPropagation(); toggleStarHit(${i})">${h.card.star ? '★' : '☆'}</span>
                </div>
            </div>`;
    });
    if (searchHits.length > 50) html += `<div class="muted-small">… und ${searchHits.length - 50} weitere. Suche genauer eingrenzen.</div>`;
    box.innerHTML = html;
    box.classList.remove('hidden');
    list.classList.add('hidden');
}
function toggleStarHit(i) {
    const h = searchHits[i]; if (!h) return;
    h.card.star = !h.card.star; persist(); updateSearchResults();
}

// =====================================================
//  Prüfung: Setup & Ablauf
// =====================================================
function updateSetupCards() {
    const cards = getAllCardsRecursive(view.currentFolderId);
    setup.availableCards = filterCards(cards, setup.filter);
    setup.questionCount = Math.min(Math.max(1, setup.questionCount), setup.availableCards.length || 1);
}
function setShuffle(v) {
    setup.shuffle = v;
    try { localStorage.setItem('karteiShuffle', v ? '1' : '0'); } catch (e) {}
    render();
}
function setFilter(f) { setup.filter = f; render(); }
function updateCount(val) { setup.questionCount = parseInt(val); document.getElementById('count-display').innerText = val; }
function setMaxCount() { setup.questionCount = setup.availableCards.length; render(); }

function resetQuizCardAi() {
    quiz.evalSeq++;
    quiz.explainSeq++;
    Object.assign(quiz, freshQuizAiState());
}

function startQuiz() {
    let pool = [...setup.availableCards];
    if (setup.shuffle) {
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
        }
    }
    quiz.cards = pool.slice(0, setup.questionCount);
    quiz.index = 0; quiz.flipped = false; quiz.userAnswer = "";
    quiz.history = []; quiz.results = { richtig: 0, mittel: 0, falsch: 0 };
    resetQuizCardAi();
    view.name = "quiz";
    render();
}

function syncQuizInput() { const inp = document.getElementById('quiz-answer'); if (inp) quiz.userAnswer = inp.value; }
function flipQuizCard() {
    syncQuizInput();
    quiz.flipped = !quiz.flipped;
    resetQuizCardAi();
    if (quiz.flipped) {
        triggerJevEvaluation();
    } else {
        render();
    }
}

async function triggerJevEvaluation() {
    const card = quiz.cards[quiz.index];
    if (!card) return;
    const seq = ++quiz.evalSeq;
    quiz.jev = { status: 'loading', recommendation: null, probabilities: null, error: null };
    render();
    try {
        const result = await evaluateWithAi(card, quiz.userAnswer);
        if (seq !== quiz.evalSeq || view.name !== 'quiz' || !quiz.flipped) return;
        quiz.jev = {
            status: 'done',
            recommendation: result.recommendation,
            probabilities: null,
            error: null
        };
    } catch (err) {
        if (seq !== quiz.evalSeq || view.name !== 'quiz' || !quiz.flipped) return;
        quiz.jev = {
            status: 'error',
            recommendation: null,
            probabilities: null,
            error: err && err.message ? err.message : String(err)
        };
    }
    render();
}

async function requestSimpleExplanation() {
    const card = quiz.cards[quiz.index];
    if (!card || !quiz.flipped) return;
    const seq = ++quiz.explainSeq;
    quiz.explain = { status: 'loading', text: '', error: null };
    render();
    try {
        const text = await explainWithDeepSeek(card, quiz.userAnswer);
        if (seq !== quiz.explainSeq || view.name !== 'quiz' || !quiz.flipped) return;
        quiz.explain = { status: 'done', text, error: null };
    } catch (err) {
        if (seq !== quiz.explainSeq || view.name !== 'quiz' || !quiz.flipped) return;
        quiz.explain = { status: 'error', text: '', error: err && err.message ? err.message : String(err) };
    }
    render();
}

function toggleLenientPanel() {
    quiz.lenientOpen = !quiz.lenientOpen;
    quiz.lenientSavedMsg = '';
    render();
    if (quiz.lenientOpen) {
        const inp = document.getElementById('quiz-lenient-input');
        if (inp) inp.focus();
    }
}

function saveQuizLenientRule() {
    const card = quiz.cards[quiz.index];
    if (!card) return;
    const inp = document.getElementById('quiz-lenient-input');
    const val = (inp ? inp.value : quiz.lenientInput).trim();
    if (!val) return;
    const added = addCardLenient(card, val, direction);
    quiz.lenientInput = '';
    quiz.lenientSavedMsg = added
        ? 'Gespeichert – wird ab der nächsten Prüfung berücksichtigt.'
        : 'Dieser Hinweis ist für diese Karte bereits gespeichert.';
    persist();
    render();
    const nextInp = document.getElementById('quiz-lenient-input');
    if (nextInp) nextInp.focus();
}

function deleteQuizLenientRule(idx) {
    const card = quiz.cards[quiz.index];
    if (!card) return;
    removeCardLenient(card, idx, direction);
    quiz.lenientSavedMsg = '';
    persist();
    render();
}

function rateQuizCard(status) {
    const card = quiz.cards[quiz.index];
    if (!card) return;
    quiz.history.push({ card: card, snap: snapshotCard(card), status: status });
    applyRating(card, status);
    recordStat(status, 1);
    quiz.results[status]++;
    quiz.index++; quiz.flipped = false; quiz.userAnswer = "";
    resetQuizCardAi();
    saveData();
}
function undoRating() {
    const h = quiz.history.pop();
    if (!h) return;
    restoreCard(h.card, h.snap);
    recordStat(h.status, -1);
    quiz.results[h.status] = Math.max(0, quiz.results[h.status] - 1);
    quiz.index = Math.max(0, quiz.index - 1);
    quiz.flipped = false; quiz.userAnswer = "";
    resetQuizCardAi();
    saveData();
}

function toggleStarQuiz() {
    const card = quiz.cards[quiz.index];
    if (!card) return;
    syncQuizInput();
    card.star = !card.star;
    persist(); render();
}
function toggleStarCard(cIdx) {
    const f = getFolder(view.currentFolderId);
    if (f && f.cards && f.cards[cIdx]) { f.cards[cIdx].star = !f.cards[cIdx].star; saveData(); }
}
