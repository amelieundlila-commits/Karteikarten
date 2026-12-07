// =====================================================
//  Tastatur
// =====================================================
window.addEventListener('keydown', (e) => {
    if (view.name !== "quiz" || !quiz.flipped) return;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === "1") rateQuizCard('richtig');
    if (e.key === "2") rateQuizCard('mittel');
    if (e.key === "3") rateQuizCard('falsch');
});

async function tryAutoImportLocalDevState() {
    const host = location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') return;
    try {
        if (localStorage.getItem('__localDevStateImported') === '1') return;
        const res = await fetch('./local-dev-state.json', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!data || typeof data !== 'object') return;
        Object.keys(data).forEach(k => {
            if (typeof data[k] === 'string') localStorage.setItem(k, data[k]);
        });
        localStorage.setItem('__localDevStateImported', '1');
        try { appData = JSON.parse(localStorage.getItem('karteiFullData')); } catch (e) { appData = null; }
        ensureData();
        try { setup.shuffle = localStorage.getItem('karteiShuffle') === '1'; } catch (e) {}
        try { direction = localStorage.getItem('karteiDirection') === 'rev' ? 'rev' : 'fwd'; } catch (e) {}
        applyTheme();
        render();
    } catch (e) {}
}

applyTheme();
render();
tryAutoImportLocalDevState();
