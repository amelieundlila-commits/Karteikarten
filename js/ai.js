// =====================================================
//  Antworten prüfen (mehrere Lösungen, Tippfehler)
// =====================================================
function splitAnswers(s) { return String(s).split(/[\/;|]/).map(x => x.trim()).filter(Boolean); }

const ARTICLES = ['the', 'a', 'an', 'to', 'der', 'die', 'das', 'ein', 'eine', 'le', 'la', 'les', 'l', 'un', 'une', 'el', 'los', 'las', 'il', 'lo', 'i'];
function looseNorm(s) {
    let t = String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    t = t.replace(/['’`´]/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    const parts = t.split(' ');
    if (parts.length > 1 && ARTICLES.includes(parts[0])) t = parts.slice(1).join(' ');
    return t;
}
function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = [], cur = [];
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
        cur[0] = i;
        for (let j = 1; j <= n; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        }
        const tmp = prev; prev = cur; cur = tmp;
    }
    return prev[n];
}
// -> 'empty' | 'exact' | 'close' | 'wrong'
function evaluateAnswer(user, correct) {
    if (!String(user).trim()) return 'empty';
    let answers = splitAnswers(correct);
    if (!answers.length) answers = [String(correct)];
    const u = normalizeAnswer(user);
    if (normalizeAnswer(correct) === u || answers.some(a => normalizeAnswer(a) === u)) return 'exact';
    const ul = looseNorm(user);
    for (const a of answers) {
        const al = looseNorm(a);
        if (!al) continue;
        if (ul === al) return 'close';
        const maxD = al.length >= 9 ? 2 : (al.length >= 4 ? 1 : 0);
        if (maxD && levenshtein(ul, al) <= maxD) return 'close';
    }
    return 'wrong';
}

// =====================================================
//  KI-Auswertung & Erklärung (DeepSeek)
// =====================================================
function getLocalKey(name) {
    try { return (localStorage.getItem(name) || '').trim(); } catch (e) { return ''; }
}

function buildDeepSeekUrl(baseUrl) {
    const clean = (baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '');
    if (clean.endsWith('/chat/completions')) return clean;
    if (clean.endsWith('/v1')) return clean + '/chat/completions';
    return clean + '/v1/chat/completions';
}

async function callDeepSeek(messages, opts) {
    const apiKey = getLocalKey('DEEPSEEK_API_KEY');
    if (!apiKey) {
        throw new Error('Kein DEEPSEEK_API_KEY im localStorage gefunden. Bitte DEEPSEEK_API_KEY setzen.');
    }
    const baseUrl = getLocalKey('DEEPSEEK_BASE_URL') || 'https://api.deepseek.com';
    const model = getLocalKey('DEEPSEEK_MODEL') || 'deepseek-chat';
    const endpoint = buildDeepSeekUrl(baseUrl);

    const body = Object.assign({ model, messages, temperature: 0.2 }, opts || {});
    let res;
    try {
        res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey
            },
            body: JSON.stringify(body)
        });
    } catch (err) {
        throw new Error('DeepSeek-Anfrage fehlgeschlagen (Netzwerk/CORS): ' + (err && err.message ? err.message : String(err)));
    }

    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
        const msg = data && data.error && data.error.message ? data.error.message : res.statusText;
        throw new Error('DeepSeek-Fehler (' + res.status + '): ' + msg);
    }

    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!content) {
        throw new Error('DeepSeek hat keine Antwort zurückgegeben.');
    }
    return content.trim();
}

async function evaluateWithAi(card, userAnswer) {
    const apiKey = getLocalKey('DEEPSEEK_API_KEY');
    if (!apiKey) {
        throw new Error('Kein DEEPSEEK_API_KEY im localStorage gefunden. Bitte DEEPSEEK_API_KEY setzen.');
    }
    const trimmed = String(userAnswer || '').trim();
    if (!trimmed) {
        return { recommendation: 'falsch' };
    }
    const lenientRules = getCardLenient(card, direction);
    const hasLenience = lenientRules.length > 0;

    const systemPrompt = [
        'Du bewertest eine Karteikarten-Antwort im Prüfungsmodus.',
        'Antworte ausschließlich als JSON-Objekt im Format {"rating":"richtig"} oder {"rating":"mittel"} oder {"rating":"falsch"}.',
        'Regeln:',
        '- "richtig": Die Antwort trifft die Bedeutung der Zielantwort (oder einer mit "/" getrennten Alternative) korrekt ohne wesentliche Fehler.',
        '- "mittel": Die Antwort ist teilweise richtig oder sehr nah dran, hat aber kleinere Fehler, fehlende Teile oder deutliche Schreib-/Grammatikfehler.',
        '- "falsch": Die Antwort ist falsch, bedeutet etwas anderes oder verfehlt den Kern der Zielantwort.',
        hasLenience ? '- WICHTIG (Nachsichtige Bewertung): Berücksichtige unbedingt alle angegebenen Ausnahmen/Regeln. Begriffe oder Details, die ignoriert oder zusätzlich erlaubt werden sollen, dürfen NICHT als Fehler gewertet werden.' : ''
    ].filter(Boolean).join('\n');

    const userLines = [
        'Frage: ' + getPrompt(card),
        'Zielantwort: ' + getAnswer(card),
        'Antwort des Nutzers: ' + trimmed
    ];
    if (card.note) userLines.push('Notiz zur Karte: ' + card.note);
    if (hasLenience) userLines.push('Nachsichtige Bewertungsregeln (ignorieren / zusätzlich erlauben): ' + JSON.stringify(lenientRules));

    const raw = await callDeepSeek([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userLines.join('\n') }
    ], { temperature: 0, response_format: { type: 'json_object' } });

    let rating = '';
    try {
        const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(cleaned);
        rating = String(parsed.rating || '').trim().toLowerCase();
    } catch (e) {
        const m = raw.toLowerCase().match(/\b(richtig|mittel|falsch)\b/);
        if (m) rating = m[1];
    }
    if (rating !== 'richtig' && rating !== 'mittel' && rating !== 'falsch') {
        throw new Error('Unerwartete KI-Bewertung: ' + raw);
    }
    return { recommendation: rating };
}

async function explainWithDeepSeek(card, userAnswer) {
    const promptText = getPrompt(card);
    const targetText = getAnswer(card);
    const userText = String(userAnswer || '').trim() || '(keine Antwort eingegeben)';

    return await callDeepSeek([
        {
            role: 'system',
            content: 'Du erklärst Lerninhalte so einfach, wie man sie einem 10-Jährigen erklärt (ELI10). Antworte auf Deutsch in genau 3 kurzen, klaren Sätzen ohne Überschriften und ohne Aufzählungszeichen. Erkläre kurz, warum die gegebene Antwort nicht ganz passt und wie man sich die richtige Zielantwort leicht verstehen und merken kann.'
        },
        {
            role: 'user',
            content: 'Frage: ' + promptText + '\nZielantwort: ' + targetText + '\nMeine Antwort: ' + userText + (card.note ? '\nNotiz zur Karte: ' + card.note : '')
        }
    ], { temperature: 0.4 });
}

// =====================================================
//  Sprachausgabe
// =====================================================
function speak(text, lang) {
    try {
        if (!('speechSynthesis' in window)) { alert('Dein Browser unterstützt keine Sprachausgabe.'); return; }
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        window.speechSynthesis.speak(u);
    } catch (e) {}
}
function speakQuiz(which) {
    const card = quiz.cards[quiz.index];
    if (!card) return;
    const promptLang = direction === 'rev' ? appData.settings.langBack : appData.settings.langFront;
    const answerLang = direction === 'rev' ? appData.settings.langFront : appData.settings.langBack;
    const text = which === 'prompt' ? getPrompt(card) : getAnswer(card);
    const first = splitAnswers(text)[0] || text;
    speak(first, which === 'prompt' ? promptLang : answerLang);
}
