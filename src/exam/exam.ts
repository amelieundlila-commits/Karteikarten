import {
	evaluateWithAi,
	explainWithDeepSeek,
	getCardLenientRules,
	getCardPrompt,
	getCardTarget,
	speakText,
} from "../core/ai.ts";
import {
	collectBranchFolderIds,
	getAllCards,
	getAllFolders,
	saveCard,
	saveLocalSettings,
} from "../core/db.ts";
import type {
	Card,
	CardBox,
	CardStatus,
	ExamSource,
	Folder,
	LocalSettings,
} from "../core/types.ts";
import {
	computeNextBox,
	el,
	getCardBoxForDirection,
	getCardStatusForDirection,
	icon,
	mustGetEl,
} from "../ui.ts";

interface ExamDeps {
	getSettings: () => LocalSettings;
	onUpdateSettings: (next: LocalSettings) => Promise<void>;
	onExitToFolder: (folderId: string) => Promise<void>;
	onExitToBoxes: () => Promise<void>;
	onDataMutated: () => Promise<void>;
}

type ExamFilter = "all" | "mittel_falsch" | "falsch" | "offen" | "star";
type RatingChoice = "richtig" | "mittel" | "falsch";

interface HistoryEntry {
	card: Card;
	prevStatus: CardStatus;
	prevStatusRev: CardStatus;
	prevBox?: CardBox;
	prevBoxRev?: CardBox;
	chosen: RatingChoice;
}

const EMPTY_IMG = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

let deps: ExamDeps;
let activeSource: ExamSource | null = null;
let folderName = "";
let folderNameMap = new Map<string, string>();
let selectedFilter: ExamFilter = "all";
let questionCount = 1;
let availableCards: Card[] = [];

let sessionCards: Card[] = [];
let sessionIndex = 0;
let isFlipped = false;
let userAnswer = "";
let history: HistoryEntry[] = [];
let results: Record<RatingChoice, number> = { richtig: 0, mittel: 0, falsch: 0 };

let aiStatus: "idle" | "loading" | "done" | "error" = "idle";
let aiRecommendation: RatingChoice | null = null;
let aiError = "";
let explainStatus: "idle" | "loading" | "done" | "error" = "idle";
let explainText = "";
let explainError = "";
let lenientOpen = false;
let lenientSavedMsg = "";
let evalSeq = 0;
let explainSeq = 0;

function collectBranchCards(rootId: string, folders: Folder[], cards: Card[]): Card[] {
	const ids = collectBranchFolderIds(rootId, folders);
	return cards.filter((card) => ids.has(card.folderId));
}

function filterCards(cards: Card[], filter: ExamFilter): Card[] {
	const direction = deps.getSettings().direction;
	if (filter === "mittel_falsch") {
		return cards.filter((card) => {
			const status = getCardStatusForDirection(card, direction);
			return status === "mittel" || status === "falsch";
		});
	}
	if (filter === "falsch") {
		return cards.filter((card) => getCardStatusForDirection(card, direction) === "falsch");
	}
	if (filter === "offen") {
		return cards.filter((card) => getCardStatusForDirection(card, direction) === "offen");
	}
	if (filter === "star") {
		return cards.filter((card) => Boolean(card.star));
	}
	return [...cards];
}

function resetCardAiState(): void {
	evalSeq++;
	explainSeq++;
	aiStatus = "idle";
	aiRecommendation = null;
	aiError = "";
	explainStatus = "idle";
	explainText = "";
	explainError = "";
	lenientOpen = false;
	lenientSavedMsg = "";
}

function updateRatingButtons(
	enabled: boolean,
	suggestedChoice: RatingChoice | null,
	showAiBadge: boolean,
): void {
	const rateButtons: Array<[string, RatingChoice, string]> = [
		["rate-richtig-btn", "richtig", "Richtig"],
		["rate-mittel-btn", "mittel", "Mittel"],
		["rate-falsch-btn", "falsch", "Falsch"],
	];
	for (const [id, choice, label] of rateButtons) {
		const btn = mustGetEl<HTMLButtonElement>(id);
		btn.disabled = !enabled;
		const suggested = enabled && suggestedChoice === choice;
		btn.classList.toggle("suggest", suggested);
		btn.replaceChildren(
			label,
			...(suggested && showAiBadge ? [el("span", { className: "rec-badge", text: "KI" })] : []),
		);
	}
}

function renderSession(): void {
	const card = sessionCards[sessionIndex];
	const activeUi = mustGetEl<HTMLElement>("exam-active-card-ui");
	const summaryUi = mustGetEl<HTMLElement>("exam-summary-ui");

	if (!card) {
		activeUi.classList.add("hidden");
		summaryUi.classList.remove("hidden");
		mustGetEl<HTMLElement>("exam-summary-chips").replaceChildren(
			el("span", { className: "stat-pill green", text: `Richtig ${results.richtig}` }),
			el("span", { className: "stat-pill yellow", text: `Mittel ${results.mittel}` }),
			el("span", { className: "stat-pill red", text: `Falsch ${results.falsch}` }),
		);
		mustGetEl<HTMLButtonElement>("exam-done-undo-btn").classList.toggle(
			"hidden",
			history.length === 0,
		);
		return;
	}

	activeUi.classList.remove("hidden");
	summaryUi.classList.add("hidden");

	const direction = deps.getSettings().direction;
	mustGetEl<HTMLElement>("exam-progress-text").textContent =
		`Frage ${sessionIndex + 1} von ${sessionCards.length}`;

	const starBtn = mustGetEl<HTMLButtonElement>("exam-star-btn");
	starBtn.replaceChildren(icon(card.star ? "starFill" : "star"));
	starBtn.classList.toggle("on", Boolean(card.star));
	mustGetEl<HTMLElement>("exam-paper-folder").textContent =
		folderNameMap.get(card.folderId) ?? folderName;
	mustGetEl<HTMLElement>("exam-question-text").textContent = getCardPrompt(card, direction);
	mustGetEl<HTMLButtonElement>("exam-undo-btn").classList.toggle("hidden", history.length === 0);

	mustGetEl<HTMLElement>("exam-paper-dir").textContent =
		direction === "rev" ? "Frage · Übersetzung → Begriff" : "Frage · Begriff → Übersetzung";

	const inputWrap = mustGetEl<HTMLElement>("exam-input-wrap");
	const compareWrap = mustGetEl<HTMLElement>("exam-compare-wrap");
	const answerInput = mustGetEl<HTMLInputElement>("exam-answer-input");

	inputWrap.classList.toggle("hidden", isFlipped);
	compareWrap.classList.toggle("hidden", !isFlipped);

	if (!isFlipped) {
		answerInput.value = userAnswer;
		answerInput.focus();
	} else {
		const mineRow = mustGetEl<HTMLElement>("exam-mine-row");
		const mineLabel = mustGetEl<HTMLElement>("exam-mine-label");
		const mineValue = mustGetEl<HTMLElement>("exam-mine-value");
		mineRow.className = "answer-row mine";

		if (aiStatus === "loading") {
			mineLabel.textContent = "Deine Antwort · KI wertet aus …";
		} else if (aiStatus === "error") {
			mineRow.classList.add("nok");
			mineLabel.textContent = "Deine Antwort · KI-Fehler";
		} else if (aiStatus === "done" && aiRecommendation) {
			if (aiRecommendation === "richtig") {
				mineRow.classList.add("ok");
				mineLabel.textContent = "Deine Antwort · ✓ KI: richtig";
			} else if (aiRecommendation === "mittel") {
				mineRow.classList.add("close");
				mineLabel.textContent = "Deine Antwort · ≈ KI: mittel";
			} else {
				mineRow.classList.add("nok");
				mineLabel.textContent = "Deine Antwort · ✗ KI: falsch";
			}
		} else {
			mineLabel.textContent = "Deine Antwort";
		}

		mineValue.textContent = userAnswer.trim() || "– nichts eingegeben –";
		mustGetEl<HTMLElement>("exam-target-value").textContent = getCardTarget(card, direction);

		const noteRow = mustGetEl<HTMLElement>("exam-note-row");
		noteRow.classList.toggle("hidden", !card.note);
		mustGetEl<HTMLElement>("exam-note-value").textContent = card.note ?? "";

		const cardImg = mustGetEl<HTMLImageElement>("exam-card-img");
		if (card.imgWebp) {
			cardImg.src = card.imgWebp;
			cardImg.classList.remove("hidden");
		} else {
			cardImg.src = EMPTY_IMG;
			cardImg.classList.add("hidden");
		}
	}

	const jevErrBox = mustGetEl<HTMLElement>("exam-jev-error-box");
	jevErrBox.classList.toggle("hidden", !(isFlipped && aiStatus === "error"));
	jevErrBox.textContent = aiError;

	const explainBox = mustGetEl<HTMLElement>("exam-explain-box");
	if (isFlipped && explainStatus !== "idle") {
		explainBox.classList.remove("hidden", "error");
		if (explainStatus === "loading") {
			explainBox.textContent = "DeepSeek Erklärung wird erstellt …";
		} else if (explainStatus === "error") {
			explainBox.classList.add("error");
			explainBox.textContent = explainError;
		} else {
			explainBox.textContent = explainText;
		}
	} else {
		explainBox.classList.add("hidden");
	}

	mustGetEl<HTMLButtonElement>("exam-flip-btn").textContent = isFlipped
		? "Zurück zur Eingabe"
		: "Umdrehen";

	updateRatingButtons(isFlipped, aiStatus === "done" ? aiRecommendation : null, true);

	const showSubActions =
		isFlipped &&
		aiStatus === "done" &&
		(aiRecommendation === "mittel" || aiRecommendation === "falsch");
	mustGetEl<HTMLElement>("exam-subactions").classList.toggle("hidden", !showSubActions);
	mustGetEl<HTMLButtonElement>("exam-lenient-toggle-btn").classList.toggle("active", lenientOpen);
	mustGetEl<HTMLElement>("exam-lenient-panel").classList.toggle("hidden", !lenientOpen);
	mustGetEl<HTMLButtonElement>("exam-explain-btn").disabled = explainStatus === "loading";

	const msgEl = mustGetEl<HTMLElement>("exam-lenient-saved-msg");
	msgEl.classList.toggle("hidden", !lenientSavedMsg);
	msgEl.textContent = lenientSavedMsg;

	const rules = getCardLenientRules(card, direction);
	const rulePills = rules.map((rule, idx) => {
		const delBtn = el("button", { type: "button", text: "✕", title: "Entfernen" });
		delBtn.addEventListener("click", () => {
			void (async () => {
				const nextRules = [...rules];
				nextRules.splice(idx, 1);
				const updated: Card =
					direction === "rev"
						? { ...card, lenientRev: nextRules.length > 0 ? nextRules : undefined }
						: { ...card, lenient: nextRules.length > 0 ? nextRules : undefined };
				sessionCards[sessionIndex] = await saveCard(updated);
				lenientSavedMsg = "";
				await deps.onDataMutated();
				renderSession();
			})();
		});
		return el("span", { className: "lenient-pill", text: rule }, delBtn);
	});
	mustGetEl<HTMLElement>("exam-lenient-list").replaceChildren(...rulePills);
}

async function triggerAiEvaluation(): Promise<void> {
	const card = sessionCards[sessionIndex];
	if (!card) return;
	const seq = ++evalSeq;
	aiStatus = "loading";
	aiRecommendation = null;
	aiError = "";
	renderSession();
	try {
		const res = await evaluateWithAi(card, userAnswer, deps.getSettings().direction);
		if (seq !== evalSeq || !isFlipped) return;
		aiStatus = "done";
		aiRecommendation = res.recommendation;
	} catch (err) {
		if (seq !== evalSeq || !isFlipped) return;
		aiStatus = "error";
		aiError = err instanceof Error ? err.message : String(err);
	}
	renderSession();
}

function flipCard(): void {
	if (!isFlipped) {
		userAnswer = mustGetEl<HTMLInputElement>("exam-answer-input").value;
	}
	isFlipped = !isFlipped;
	resetCardAiState();
	if (isFlipped) void triggerAiEvaluation();
	else renderSession();
}

async function rateCurrentCard(choice: RatingChoice): Promise<void> {
	const card = sessionCards[sessionIndex];
	if (!card || !isFlipped) return;
	const direction = deps.getSettings().direction;

	history.push({
		card,
		prevStatus: card.status,
		prevStatusRev: card.statusRev,
		prevBox: card.box,
		prevBoxRev: card.boxRev,
		chosen: choice,
	});

	const nextBox = computeNextBox(getCardBoxForDirection(card, direction), choice);
	const updated: Card =
		direction === "rev"
			? { ...card, statusRev: choice, boxRev: nextBox }
			: { ...card, status: choice, box: nextBox };
	sessionCards[sessionIndex] = await saveCard(updated);
	await deps.onDataMutated();

	results[choice]++;
	sessionIndex++;
	isFlipped = false;
	userAnswer = "";
	resetCardAiState();
	renderSession();
}

async function undoLastRating(): Promise<void> {
	const last = history.pop();
	if (!last) return;
	results[last.chosen] = Math.max(0, results[last.chosen] - 1);
	sessionIndex = Math.max(0, sessionIndex - 1);

	const restored = await saveCard({
		...last.card,
		status: last.prevStatus,
		statusRev: last.prevStatusRev,
		box: last.prevBox,
		boxRev: last.prevBoxRev,
	});
	await deps.onDataMutated();
	sessionCards[sessionIndex] = restored;
	isFlipped = false;
	userAnswer = "";
	resetCardAiState();
	renderSession();
}

export async function renderExamSetup(source: ExamSource): Promise<void> {
	activeSource = source;
	const [folders, cards] = await Promise.all([getAllFolders(false), getAllCards(false)]);
	folderNameMap = new Map(folders.map((folder) => [folder.id, folder.name]));

	mustGetEl<HTMLElement>("exam-setup-panel").classList.remove("hidden");
	mustGetEl<HTMLElement>("exam-session-panel").classList.add("hidden");

	const settings = deps.getSettings();

	const filterSection = mustGetEl<HTMLElement>("exam-filter-section");
	const backBtn = mustGetEl<HTMLButtonElement>("exam-setup-back-btn");

	if (source.kind === "folder") {
		folderName = folderNameMap.get(source.folderId) ?? "Ordner";
		backBtn.textContent = "‹ Ordner";
		mustGetEl<HTMLElement>("exam-folder-label").textContent = folderName;
		filterSection.classList.remove("hidden");

		const branch = collectBranchCards(source.folderId, folders, cards);
		availableCards = filterCards(branch, selectedFilter);

		for (const optionBtn of mustGetEl<HTMLElement>(
			"exam-filter-grid",
		).querySelectorAll<HTMLButtonElement>(".filter-option[data-filter]")) {
			const filterKey = optionBtn.dataset.filter as ExamFilter;
			optionBtn.classList.toggle("active", filterKey === selectedFilter);
			const badge = optionBtn.querySelector<HTMLElement>("[data-filter-count]");
			if (badge) badge.textContent = String(filterCards(branch, filterKey).length);
		}
	} else {
		backBtn.textContent = "‹ Fachübersicht";
		const rootName = folderNameMap.get(source.rootFolderId) ?? "Ordner";
		folderName = `Fach ${source.box}`;
		mustGetEl<HTMLElement>("exam-folder-label").textContent = `Fach ${source.box} · ${rootName}`;
		filterSection.classList.add("hidden");

		const selectedIds = new Set(source.folderIds);
		availableCards = cards.filter(
			(card) =>
				selectedIds.has(card.folderId) &&
				getCardBoxForDirection(card, settings.direction) === source.box,
		);
	}

	questionCount = Math.min(Math.max(1, questionCount), availableCards.length || 1);

	for (const orderBtn of mustGetEl<HTMLElement>(
		"exam-order-toggle",
	).querySelectorAll<HTMLButtonElement>(".seg-btn[data-shuffle]")) {
		orderBtn.classList.toggle("active", orderBtn.dataset.shuffle === String(settings.shuffle));
	}

	const rangeInput = mustGetEl<HTMLInputElement>("exam-count-range");
	rangeInput.max = String(Math.max(1, availableCards.length));
	rangeInput.value = String(questionCount);
	mustGetEl<HTMLElement>("exam-count-display").textContent = String(questionCount);
	mustGetEl<HTMLElement>("exam-available-label").textContent =
		`von ${availableCards.length} Karten`;
	mustGetEl<HTMLButtonElement>("exam-max-count-btn").textContent =
		`Alle ${availableCards.length} Fragen`;
	mustGetEl<HTMLButtonElement>("exam-start-btn").disabled = availableCards.length === 0;
}

export async function rerenderActiveExamSetup(): Promise<void> {
	if (activeSource) await renderExamSetup(activeSource);
}

function isExamSessionActive(): boolean {
	return (
		!mustGetEl<HTMLElement>("view-exam").classList.contains("hidden") &&
		!mustGetEl<HTMLElement>("exam-session-panel").classList.contains("hidden")
	);
}

function exitExam(): void {
	if (activeSource?.kind === "box") void deps.onExitToBoxes();
	else if (activeSource?.kind === "folder") void deps.onExitToFolder(activeSource.folderId);
}

export function initExam(nextDeps: ExamDeps): void {
	deps = nextDeps;

	mustGetEl<HTMLButtonElement>("exam-setup-back-btn").addEventListener("click", exitExam);

	for (const button of mustGetEl<HTMLElement>(
		"exam-filter-grid",
	).querySelectorAll<HTMLButtonElement>(".filter-option[data-filter]")) {
		button.addEventListener("click", () => {
			selectedFilter = button.dataset.filter as ExamFilter;
			void rerenderActiveExamSetup();
		});
	}

	for (const button of mustGetEl<HTMLElement>(
		"exam-order-toggle",
	).querySelectorAll<HTMLButtonElement>(".seg-btn[data-shuffle]")) {
		button.addEventListener("click", () => {
			const shuffle = button.dataset.shuffle === "true";
			const next: LocalSettings = { ...deps.getSettings(), shuffle };
			void (async () => {
				await saveLocalSettings(next);
				await deps.onUpdateSettings(next);
			})();
		});
	}

	const rangeInput = mustGetEl<HTMLInputElement>("exam-count-range");
	rangeInput.addEventListener("input", () => {
		questionCount = Number.parseInt(rangeInput.value, 10) || 1;
		mustGetEl<HTMLElement>("exam-count-display").textContent = String(questionCount);
	});

	mustGetEl<HTMLButtonElement>("exam-max-count-btn").addEventListener("click", () => {
		questionCount = availableCards.length;
		void rerenderActiveExamSetup();
	});

	mustGetEl<HTMLButtonElement>("exam-start-btn").addEventListener("click", () => {
		if (availableCards.length === 0) return;
		const pool = [...availableCards];
		if (deps.getSettings().shuffle) {
			for (let i = pool.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				const tmp = pool[i];
				pool[i] = pool[j];
				pool[j] = tmp;
			}
		}
		sessionCards = pool.slice(0, questionCount);
		sessionIndex = 0;
		isFlipped = false;
		userAnswer = "";
		history = [];
		results = { richtig: 0, mittel: 0, falsch: 0 };
		resetCardAiState();

		mustGetEl<HTMLElement>("exam-setup-panel").classList.add("hidden");
		mustGetEl<HTMLElement>("exam-session-panel").classList.remove("hidden");
		renderSession();
	});

	mustGetEl<HTMLButtonElement>("exam-pause-btn").addEventListener("click", exitExam);
	mustGetEl<HTMLButtonElement>("exam-done-back-btn").addEventListener("click", exitExam);

	mustGetEl<HTMLButtonElement>("exam-star-btn").addEventListener("click", () => {
		const card = sessionCards[sessionIndex];
		if (!card) return;
		if (!isFlipped) userAnswer = mustGetEl<HTMLInputElement>("exam-answer-input").value;
		void (async () => {
			sessionCards[sessionIndex] = await saveCard({ ...card, star: !card.star });
			await deps.onDataMutated();
			renderSession();
		})();
	});

	mustGetEl<HTMLButtonElement>("exam-speak-prompt-btn").addEventListener("click", () => {
		const card = sessionCards[sessionIndex];
		if (!card) return;
		const settings = deps.getSettings();
		const lang = settings.direction === "rev" ? settings.langBack : settings.langFront;
		speakText(getCardPrompt(card, settings.direction), lang);
	});

	mustGetEl<HTMLButtonElement>("exam-speak-answer-btn").addEventListener("click", () => {
		const card = sessionCards[sessionIndex];
		if (!card) return;
		const settings = deps.getSettings();
		const lang = settings.direction === "rev" ? settings.langFront : settings.langBack;
		speakText(getCardTarget(card, settings.direction), lang);
	});

	mustGetEl<HTMLInputElement>("exam-answer-input").addEventListener("keydown", (event) => {
		if (event.key === "Enter") flipCard();
	});

	mustGetEl<HTMLButtonElement>("exam-flip-btn").addEventListener("click", flipCard);
	mustGetEl<HTMLButtonElement>("rate-richtig-btn").addEventListener("click", () => {
		void rateCurrentCard("richtig");
	});
	mustGetEl<HTMLButtonElement>("rate-mittel-btn").addEventListener("click", () => {
		void rateCurrentCard("mittel");
	});
	mustGetEl<HTMLButtonElement>("rate-falsch-btn").addEventListener("click", () => {
		void rateCurrentCard("falsch");
	});

	mustGetEl<HTMLButtonElement>("exam-undo-btn").addEventListener("click", () => {
		void undoLastRating();
	});
	mustGetEl<HTMLButtonElement>("exam-done-undo-btn").addEventListener("click", () => {
		void undoLastRating();
	});

	mustGetEl<HTMLButtonElement>("exam-lenient-toggle-btn").addEventListener("click", () => {
		lenientOpen = !lenientOpen;
		lenientSavedMsg = "";
		renderSession();
		if (lenientOpen) mustGetEl<HTMLInputElement>("exam-lenient-input").focus();
	});

	const saveLenient = () => {
		const card = sessionCards[sessionIndex];
		if (!card) return;
		const input = mustGetEl<HTMLInputElement>("exam-lenient-input");
		const clean = input.value.trim();
		if (!clean) return;
		const direction = deps.getSettings().direction;
		const current = getCardLenientRules(card, direction);
		if (current.some((rule) => rule.toLowerCase() === clean.toLowerCase())) {
			lenientSavedMsg = "Dieser Hinweis ist für diese Karte bereits gespeichert.";
			renderSession();
			return;
		}
		const nextList = [...current, clean];
		const updated: Card =
			direction === "rev" ? { ...card, lenientRev: nextList } : { ...card, lenient: nextList };
		void (async () => {
			sessionCards[sessionIndex] = await saveCard(updated);
			input.value = "";
			lenientSavedMsg = "Gespeichert – wird ab der nächsten Prüfung berücksichtigt.";
			await deps.onDataMutated();
			renderSession();
		})();
	};

	mustGetEl<HTMLButtonElement>("exam-lenient-save-btn").addEventListener("click", saveLenient);
	mustGetEl<HTMLInputElement>("exam-lenient-input").addEventListener("keydown", (event) => {
		if (event.key === "Enter") saveLenient();
	});

	mustGetEl<HTMLButtonElement>("exam-explain-btn").addEventListener("click", () => {
		const card = sessionCards[sessionIndex];
		if (!card || !isFlipped) return;
		const seq = ++explainSeq;
		explainStatus = "loading";
		explainText = "";
		explainError = "";
		renderSession();
		void (async () => {
			try {
				const text = await explainWithDeepSeek(card, userAnswer, deps.getSettings().direction);
				if (seq !== explainSeq || !isFlipped) return;
				explainStatus = "done";
				explainText = text;
			} catch (err) {
				if (seq !== explainSeq || !isFlipped) return;
				explainStatus = "error";
				explainError = err instanceof Error ? err.message : String(err);
			}
			renderSession();
		})();
	});

	document.addEventListener("keydown", (event) => {
		if (!isExamSessionActive() || !isFlipped) return;
		const tag = document.activeElement?.tagName ?? "";
		if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
		if (event.key === "1") void rateCurrentCard("richtig");
		if (event.key === "2") void rateCurrentCard("mittel");
		if (event.key === "3") void rateCurrentCard("falsch");
	});
}
