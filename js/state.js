// =====================================================
//  Zustand
// =====================================================
const ALL = '__all__';
const DAY = 86400000;
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

let appData;
try { appData = JSON.parse(localStorage.getItem('karteiFullData')); } catch (e) { appData = null; }
ensureData();

let view = { name: "home", currentFolderId: null, search: "" };
let setup = { filter: "all", questionCount: 1, availableCards: [], shuffle: false };
try { setup.shuffle = localStorage.getItem('karteiShuffle') === '1'; } catch (e) {}
function freshQuizAiState() {
    return {
        jev: { status: 'idle', recommendation: null, probabilities: null, error: null },
        explain: { status: 'idle', text: '', error: null },
        lenientOpen: false,
        lenientInput: '',
        lenientSavedMsg: ''
    };
}
let quiz = Object.assign({ cards: [], index: 0, flipped: false, userAnswer: "", history: [], results: { richtig: 0, mittel: 0, falsch: 0 }, evalSeq: 0, explainSeq: 0 }, freshQuizAiState());
let direction = 'fwd';
try { direction = localStorage.getItem('karteiDirection') === 'rev' ? 'rev' : 'fwd'; } catch (e) {}
let pendingImage = null;
let editingCard = null;
let movingCard = null;
let movingFromFolder = null;
let searchHits = [];

const dictionary = {
    "baum": "l'arbre", "haus": "la maison", "hund": "le chien", "katze": "le chat",
    "wasser": "l'eau", "apfel": "la pomme", "schule": "l'école", "buch": "le livre",
    "auto": "la voiture", "blume": "la fleur", "sonne": "le soleil", "mond": "la lune",
    "stuhl": "la chaise", "tisch": "la table", "milch": "le lait", "käse": "le fromage"
};

const LANGS = [
    ['de-DE', 'Deutsch'], ['en-GB', 'Englisch (UK)'], ['en-US', 'Englisch (US)'], ['fr-FR', 'Französisch'],
    ['es-ES', 'Spanisch'], ['it-IT', 'Italienisch'], ['pt-PT', 'Portugiesisch'], ['nl-NL', 'Niederländisch'],
    ['tr-TR', 'Türkisch'], ['pl-PL', 'Polnisch'], ['ru-RU', 'Russisch']
];

function ensureData() {
    if (Array.isArray(appData)) appData = { folders: appData };
    if (!appData || typeof appData !== 'object') appData = { folders: [] };
    if (!Array.isArray(appData.folders)) appData.folders = [];
    if (!appData.stats || typeof appData.stats !== 'object') appData.stats = { days: {} };
    if (!appData.stats.days) appData.stats.days = {};
    appData.settings = Object.assign({ goal: 20, langFront: 'de-DE', langBack: 'en-GB' }, appData.settings || {});
}

// =====================================================
//  Hilfsfunktionen
// =====================================================
function escapeHtml(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const esc = escapeHtml;

function normalizeAnswer(s) { return String(s).trim().toLowerCase().replace(/\s+/g, " "); }

function today() { return Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / DAY); }

function getCardTerm(c) { return c.q !== undefined ? c.q : (c.term !== undefined ? c.term : ""); }
function getCardDef(c) { return c.a !== undefined ? c.a : (c.def !== undefined ? c.def : ""); }

function persist() {
    try {
        localStorage.setItem('karteiFullData', JSON.stringify(appData));
    } catch (e) {
        alert("Speicher voll! Bitte lösche ein paar Bilder oder Karten und sichere deine Daten über 📥.");
    }
}
function saveData() { persist(); render(); }

function getFolder(id) { return appData.folders.find(f => f.id === id); }
function folderLabel(id) { if (id === ALL) return 'Alle Ordner'; const f = getFolder(id); return f ? f.name : ''; }
function getSubfolders(parentId) { return appData.folders.filter(f => f.parent === parentId); }
function getAllSubfolderIds(folderId) {
    if (folderId === ALL) return appData.folders.map(f => f.id);
    let ids = [folderId];
    getSubfolders(folderId).forEach(child => { ids = ids.concat(getAllSubfolderIds(child.id)); });
    return ids;
}
function getCardsForFolder(folderId) { const f = getFolder(folderId); return f ? (f.cards || []) : []; }
function getAllCardsRecursive(folderId) {
    let cards = [];
    getAllSubfolderIds(folderId).forEach(id => { cards = cards.concat(getCardsForFolder(id)); });
    return cards;
}
function folderPath(f) {
    let parts = [f.name], cur = f, guard = 0;
    while (cur.parent && guard++ < 20) { cur = getFolder(cur.parent); if (!cur) break; parts.unshift(cur.name); }
    return parts.join(' › ');
}

// =====================================================
//  Lernrichtung, Status & Wiederholungs-Planung
// =====================================================
function keys(dir) { return dir === 'rev' ? { s: 'sr', due: 'dueR', ivl: 'ivlR', lenient: 'lenientR' } : { s: 's', due: 'due', ivl: 'ivl', lenient: 'lenient' }; }

function getCardLenient(c, dir) {
    const k = keys(dir || direction).lenient;
    return Array.isArray(c[k]) ? c[k] : [];
}
function addCardLenient(c, text, dir) {
    const clean = String(text || '').trim();
    if (!clean) return false;
    const k = keys(dir || direction).lenient;
    if (!Array.isArray(c[k])) c[k] = [];
    if (c[k].some(x => x.toLowerCase() === clean.toLowerCase())) return false;
    c[k].push(clean);
    return true;
}
function removeCardLenient(c, idx, dir) {
    const k = keys(dir || direction).lenient;
    if (!Array.isArray(c[k])) return;
    c[k].splice(idx, 1);
    if (c[k].length === 0) delete c[k];
}

function getCardStatus(c) {
    if (direction === 'rev') return c.sr !== undefined ? c.sr : "offen";
    return c.s !== undefined ? c.s : (c.status !== undefined ? c.status : "offen");
}
function getPrompt(c) { return direction === 'rev' ? getCardDef(c) : getCardTerm(c); }
function getAnswer(c) { return direction === 'rev' ? getCardTerm(c) : getCardDef(c); }

// Fälligkeit (Tageszahl) oder null, wenn die Karte noch nie geprüft wurde
function cardDue(c) {
    if (getCardStatus(c) === 'offen') return null;
    const d = c[keys(direction).due];
    return d === undefined ? today() : d;
}
function isDue(c) { const d = cardDue(c); return d !== null && d <= today(); }
function dueLabel(c) {
    const d = cardDue(c);
    if (d === null) return '';
    const diff = d - today();
    if (diff <= 0) return '📅 fällig';
    return '📅 in ' + diff + (diff === 1 ? ' Tag' : ' Tagen');
}

function applyRating(c, status) {
    const k = keys(direction);
    const old = c[k.ivl] || 0;
    let ivl;
    if (status === 'richtig') ivl = old < 1 ? 2 : Math.max(old + 1, Math.round(old * 2.2));
    else if (status === 'mittel') ivl = old < 1 ? 1 : Math.max(1, Math.round(old * 1.3));
    else ivl = 0;
    c[k.ivl] = ivl;
    c[k.due] = today() + ivl;
    c[k.s] = status;
    if (direction === 'fwd') c.status = status;
}

const SNAP_FIELDS = ['s', 'status', 'sr', 'due', 'ivl', 'dueR', 'ivlR'];
function snapshotCard(c) { const snap = {}; SNAP_FIELDS.forEach(f => { snap[f] = c[f]; }); return snap; }
function restoreCard(c, snap) { SNAP_FIELDS.forEach(f => { if (snap[f] === undefined) delete c[f]; else c[f] = snap[f]; }); }

function filterCards(cards, f) {
    switch (f) {
        case 'due': return cards.filter(isDue);
        case 'mittel_falsch': return cards.filter(c => getCardStatus(c) === 'mittel' || getCardStatus(c) === 'falsch');
        case 'falsch': return cards.filter(c => getCardStatus(c) === 'falsch');
        case 'offen': return cards.filter(c => getCardStatus(c) === 'offen');
        case 'star': return cards.filter(c => c.star);
        default: return [...cards];
    }
}

// ---------- Statistik / Streak ----------
function recordStat(status, delta) {
    const key = String(today());
    const day = appData.stats.days[key] || (appData.stats.days[key] = { n: 0, r: 0, m: 0, f: 0 });
    day.n = Math.max(0, day.n + delta);
    if (status === 'richtig') day.r = Math.max(0, day.r + delta);
    else if (status === 'mittel') day.m = Math.max(0, day.m + delta);
    else day.f = Math.max(0, day.f + delta);
}
function doneToday() { const d = appData.stats.days[today()]; return d ? d.n : 0; }
function computeStreak() {
    const days = appData.stats.days;
    let d = today(), n = 0;
    if (!(days[d] && days[d].n > 0)) d--;
    while (days[d] && days[d].n > 0) { n++; d--; }
    return n;
}
