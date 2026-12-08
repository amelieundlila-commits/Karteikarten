import { normalizeAnswer } from "../core/ai.ts";
import {
	collectBranchFolderIds,
	createId,
	getAllCards,
	getAllFolders,
	getFolder,
	saveCard,
	saveFolder,
	softDeleteCard,
	softDeleteFolderTree,
} from "../core/db.ts";
import type { Card, Folder, LocalSettings, StudyDirection } from "../core/types.ts";
import {
	bindDirectionToggleButtons,
	el,
	getCardStatusForDirection,
	icon,
	mustGetEl,
	syncDirectionToggleButtons,
} from "../ui.ts";

interface ProjectOverviewDeps {
	getSettings: () => LocalSettings;
	onUpdateSettings: (next: LocalSettings) => Promise<void>;
	onBackToMainMenu: () => Promise<void>;
	onOpenFolder: (folderId: string) => Promise<void>;
	onOpenSubfolderDialog: (parentId: string) => void;
	onOpenRenameFolderDialog: (folder: Folder) => void;
	onStartExam: (folderId: string) => Promise<void>;
	onDataMutated: () => Promise<void>;
}

const DICTIONARY: Record<string, string> = {
	baum: "l'arbre",
	haus: "la maison",
	hund: "le chien",
	katze: "le chat",
	wasser: "l'eau",
	apfel: "la pomme",
	schule: "l'école",
	buch: "le livre",
	auto: "la voiture",
	blume: "la fleur",
	sonne: "le soleil",
	mond: "la lune",
	stuhl: "la chaise",
	tisch: "la table",
	milch: "le lait",
	käse: "le fromage",
};

const EMPTY_IMG = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

let deps: ProjectOverviewDeps;
let activeFolderId: string | null = null;
let activeFolder: Folder | null = null;
let editingCard: Card | null = null;
let movingCard: Card | null = null;
let pendingImgWebp: string | undefined;
let suggestedTranslation: string | null = null;

function collectBranchCards(rootId: string, folders: Folder[], cards: Card[]): Card[] {
	const ids = collectBranchFolderIds(rootId, folders);
	return cards.filter((card) => ids.has(card.folderId));
}

function buildFolderPath(folder: Folder, folderMap: Map<string, Folder>): string {
	const parts = [folder.name];
	let cur: Folder | undefined = folder;
	let guard = 0;
	while (cur?.parentId && guard++ < 20) {
		cur = folderMap.get(cur.parentId);
		if (!cur) break;
		parts.unshift(cur.name);
	}
	return parts.join(" › ");
}

function hideTranslationPopover(): void {
	const popover = mustGetEl<HTMLElement>("translation-popover");
	suggestedTranslation = null;
	if (popover.matches(":popover-open")) {
		popover.hidePopover();
	}
}

function updateTranslationSuggestion(termValue: string): void {
	const key = termValue.trim().toLowerCase();
	const suggestion = DICTIONARY[key];
	const popover = mustGetEl<HTMLElement>("translation-popover");
	if (suggestion) {
		suggestedTranslation = suggestion;
		mustGetEl<HTMLElement>("translation-popover-text").textContent = `Vorschlag: ${suggestion}`;
		if (!popover.matches(":popover-open")) {
			popover.showPopover();
		}
	} else {
		hideTranslationPopover();
	}
}

async function checkDuplicates(): Promise<void> {
	const termVal = normalizeAnswer(mustGetEl<HTMLTextAreaElement>("card-term-input").value);
	const defVal = normalizeAnswer(mustGetEl<HTMLTextAreaElement>("card-def-input").value);
	const warningBox = mustGetEl<HTMLElement>("card-duplicate-warning");
	if (!termVal && !defVal) {
		warningBox.classList.add("hidden");
		warningBox.replaceChildren();
		return;
	}

	const [folders, cards] = await Promise.all([getAllFolders(false), getAllCards(false)]);
	const folderMap = new Map(folders.map((folder) => [folder.id, folder]));
	const matches = cards.filter((card) => {
		if (editingCard && card.id === editingCard.id) return false;
		const term = normalizeAnswer(card.term);
		const def = normalizeAnswer(card.def);
		return (
			(Boolean(termVal) && (term === termVal || def === termVal)) ||
			(Boolean(defVal) && (term === defVal || def === defVal))
		);
	});

	if (matches.length === 0) {
		warningBox.classList.add("hidden");
		warningBox.replaceChildren();
		return;
	}

	const lines: HTMLElement[] = [
		el("div", {
			text: `Schon vorhanden${matches.length > 1 ? ` (${matches.length}×)` : ""}:`,
		}),
	];
	for (const match of matches.slice(0, 3)) {
		const folderName = folderMap.get(match.folderId)?.name ?? "Ordner";
		lines.push(
			el("div", {
				text: `• ${match.term} – ${match.def} (${folderName})`,
			}),
		);
	}
	warningBox.replaceChildren(...lines);
	warningBox.classList.remove("hidden");
}

function updateImagePreview(): void {
	const previewBox = mustGetEl<HTMLElement>("card-img-preview");
	const previewImg = mustGetEl<HTMLImageElement>("card-img-preview-el");
	if (pendingImgWebp) {
		previewImg.src = pendingImgWebp;
		previewBox.classList.remove("hidden");
	} else {
		previewImg.src = EMPTY_IMG;
		previewBox.classList.add("hidden");
	}
}

function renderCardDialogLenient(): void {
	const box = mustGetEl<HTMLElement>("card-lenient-box");
	if (!editingCard) {
		box.classList.add("hidden");
		box.replaceChildren();
		return;
	}
	const fwd = editingCard.lenient ?? [];
	const rev = editingCard.lenientRev ?? [];
	if (fwd.length === 0 && rev.length === 0) {
		box.classList.add("hidden");
		box.replaceChildren();
		return;
	}

	const buildGroup = (label: string, rules: string[], dir: StudyDirection): HTMLElement => {
		const pills = rules.map((rule, index) => {
			const removeBtn = el("button", { type: "button", text: "✕", title: "Löschen" });
			removeBtn.addEventListener("click", () => {
				if (!editingCard) return;
				const nextList = [...rules];
				nextList.splice(index, 1);
				if (dir === "rev") {
					editingCard = {
						...editingCard,
						lenientRev: nextList.length > 0 ? nextList : undefined,
					};
				} else {
					editingCard = {
						...editingCard,
						lenient: nextList.length > 0 ? nextList : undefined,
					};
				}
				void (async () => {
					if (!editingCard) return;
					editingCard = await saveCard(editingCard);
					await deps.onDataMutated();
					renderCardDialogLenient();
				})();
			});
			return el("span", { className: "lenient-pill", text: rule }, removeBtn);
		});
		return el(
			"div",
			{},
			el("div", { className: "field-label", text: label }),
			el("div", { className: "lenient-list" }, ...pills),
		);
	};

	const children: HTMLElement[] = [
		el("div", { className: "field-label", text: "Nachsichtige Bewertung (gespeichert)" }),
	];
	if (fwd.length > 0) children.push(buildGroup("Begriff → Übersetzung", fwd, "fwd"));
	if (rev.length > 0) children.push(buildGroup("Übersetzung → Begriff", rev, "rev"));
	box.replaceChildren(...children);
	box.classList.remove("hidden");
}

function resetCardDialogForm(): void {
	mustGetEl<HTMLTextAreaElement>("card-term-input").value = "";
	mustGetEl<HTMLTextAreaElement>("card-def-input").value = "";
	mustGetEl<HTMLTextAreaElement>("card-note-input").value = "";
	mustGetEl<HTMLInputElement>("card-img-input").value = "";
	pendingImgWebp = undefined;
	updateImagePreview();
	hideTranslationPopover();
	void checkDuplicates();
}

function openCardDialog(cardToEdit: Card | null): void {
	editingCard = cardToEdit;
	resetCardDialogForm();

	const editing = editingCard !== null;
	mustGetEl<HTMLElement>("card-dialog-title").textContent = editing
		? "Karte bearbeiten"
		: "Neue Karteikarte";
	mustGetEl<HTMLButtonElement>("card-next-btn").textContent = editing
		? "Speichern"
		: "OK & Nächste Karte";
	mustGetEl<HTMLButtonElement>("card-done-btn").classList.toggle("hidden", editing);
	mustGetEl<HTMLButtonElement>("card-cancel-btn").classList.toggle("hidden", !editing);

	if (editingCard) {
		mustGetEl<HTMLTextAreaElement>("card-term-input").value = editingCard.term;
		mustGetEl<HTMLTextAreaElement>("card-def-input").value = editingCard.def;
		mustGetEl<HTMLTextAreaElement>("card-note-input").value = editingCard.note ?? "";
		pendingImgWebp = editingCard.imgWebp;
		updateImagePreview();
	}

	renderCardDialogLenient();
	void checkDuplicates();
	mustGetEl<HTMLDialogElement>("card-dialog").showModal();
	mustGetEl<HTMLTextAreaElement>("card-term-input").focus();
}

async function persistCardFromDialog(closeAfter: boolean): Promise<void> {
	if (!activeFolderId) return;
	const term = mustGetEl<HTMLTextAreaElement>("card-term-input").value.trim();
	const def = mustGetEl<HTMLTextAreaElement>("card-def-input").value.trim();
	const note = mustGetEl<HTMLTextAreaElement>("card-note-input").value.trim();

	if (!term || !def) {
		if (closeAfter && !editingCard) {
			hideTranslationPopover();
			mustGetEl<HTMLDialogElement>("card-dialog").close();
		}
		return;
	}

	const nextCard: Card = editingCard
		? {
				...editingCard,
				term,
				def,
				...(note ? { note } : { note: undefined }),
				...(pendingImgWebp ? { imgWebp: pendingImgWebp } : { imgWebp: undefined }),
			}
		: {
				id: createId("card"),
				folderId: activeFolderId,
				term,
				def,
				...(note ? { note } : {}),
				...(pendingImgWebp ? { imgWebp: pendingImgWebp } : {}),
				status: "offen",
				statusRev: "offen",
				updatedAt: Date.now(),
				isDeleted: false,
			};

	await saveCard(nextCard);
	await deps.onDataMutated();
	await renderProjectOverview(activeFolderId);

	if (closeAfter || editingCard) {
		editingCard = null;
		hideTranslationPopover();
		mustGetEl<HTMLDialogElement>("card-dialog").close();
	} else {
		resetCardDialogForm();
		mustGetEl<HTMLTextAreaElement>("card-term-input").focus();
	}
}

async function openMoveDialog(card: Card): Promise<void> {
	const folders = await getAllFolders(false);
	const others = folders.filter((folder) => folder.id !== card.folderId);
	if (others.length === 0) return;

	const folderMap = new Map(folders.map((folder) => [folder.id, folder]));
	movingCard = card;
	mustGetEl<HTMLElement>("move-card-label").textContent = `${card.term} – ${card.def}`;

	const options = others
		.map((folder) => ({ id: folder.id, label: buildFolderPath(folder, folderMap) }))
		.sort((a, b) => a.label.localeCompare(b.label))
		.map((item) => el("option", { value: item.id, text: item.label }));

	mustGetEl<HTMLSelectElement>("move-target-select").replaceChildren(...options);
	mustGetEl<HTMLDialogElement>("move-dialog").showModal();
}

export async function renderProjectOverview(folderId: string): Promise<void> {
	const folder = await getFolder(folderId);
	if (!folder || folder.isDeleted) {
		activeFolder = null;
		activeFolderId = null;
		await deps.onBackToMainMenu();
		return;
	}
	activeFolder = folder;
	activeFolderId = folder.id;
	const [folders, cards] = await Promise.all([getAllFolders(false), getAllCards(false)]);
	const settings = deps.getSettings();
	syncDirectionToggleButtons("project-direction-toggle", settings.direction);

	const backBtn = mustGetEl<HTMLButtonElement>("project-back-btn");
	backBtn.textContent = folder.parentId ? "‹ Übergeordneter Ordner" : "‹ Hauptübersicht";
	mustGetEl<HTMLElement>("project-title").textContent = folder.name;
	mustGetEl<HTMLElement>("project-archived-badge").classList.toggle("hidden", !folder.archived);

	const archiveBtn = mustGetEl<HTMLButtonElement>("project-archive-btn");
	archiveBtn.classList.toggle("hidden", folder.parentId !== null);
	archiveBtn.replaceChildren(icon(folder.archived ? "unarchive" : "archive"));
	const archiveLabel = folder.archived ? "Aus Archiv holen" : "Ordner archivieren";
	archiveBtn.title = archiveLabel;
	archiveBtn.setAttribute("aria-label", archiveLabel);

	const branchCards = collectBranchCards(folder.id, folders, cards);
	const countBy = (status: string) =>
		branchCards.filter((card) => getCardStatusForDirection(card, settings.direction) === status)
			.length;
	const starCount = branchCards.filter((card) => card.star).length;

	mustGetEl<HTMLElement>("project-chips").replaceChildren(
		el(
			"span",
			{ className: "stat-pill green" },
			el("span", { className: "status-dot", dataset: { status: "richtig" } }),
			`Richtig ${countBy("richtig")}`,
		),
		el(
			"span",
			{ className: "stat-pill yellow" },
			el("span", { className: "status-dot", dataset: { status: "mittel" } }),
			`Mittel ${countBy("mittel")}`,
		),
		el(
			"span",
			{ className: "stat-pill red" },
			el("span", { className: "status-dot", dataset: { status: "falsch" } }),
			`Falsch ${countBy("falsch")}`,
		),
		el(
			"span",
			{ className: "stat-pill" },
			el("span", { className: "status-dot", dataset: { status: "offen" } }),
			`Offen ${countBy("offen")}`,
		),
		el("span", { className: "stat-pill yellow", text: `★ ${starCount}` }),
	);

	const subfolders = folders.filter((item) => item.parentId === folder.id);
	const subfoldersSection = mustGetEl<HTMLElement>("subfolders-section");
	subfoldersSection.classList.toggle("hidden", subfolders.length === 0);

	const subfolderRows = subfolders.map((sub) => {
		const subBranch = collectBranchCards(sub.id, folders, cards);
		const openBtn = el(
			"button",
			{ type: "button", className: "row-open-btn" },
			el("div", { className: "badge-letter", text: sub.name.charAt(0).toUpperCase() }),
			el(
				"div",
				{ className: "row-text-col" },
				el("div", { className: "row-title", text: sub.name }),
				el("div", { className: "row-sub", text: `${subBranch.length} Karten` }),
			),
			el("span", { className: "row-chevron" }, icon("chevron")),
		);
		openBtn.addEventListener("click", () => {
			void deps.onOpenFolder(sub.id);
		});
		const deleteBtn = el(
			"button",
			{
				type: "button",
				className: "row-action-btn danger-action",
				title: "Unterordner löschen",
				ariaLabel: `Unterordner ${sub.name} löschen`,
			},
			icon("trash"),
		);
		deleteBtn.addEventListener("click", () => {
			if (!confirm(`Unterordner "${sub.name}" wirklich löschen?`)) return;
			void (async () => {
				await softDeleteFolderTree(sub.id);
				await deps.onDataMutated();
				await renderProjectOverview(folder.id);
			})();
		});
		return el(
			"div",
			{ className: "list-row" },
			openBtn,
			el("div", { className: "row-actions" }, deleteBtn),
		);
	});
	mustGetEl<HTMLElement>("subfolder-list").replaceChildren(...subfolderRows);

	const directCards = cards.filter((card) => card.folderId === folder.id);
	mustGetEl<HTMLElement>("cards-empty-text").classList.toggle("hidden", directCards.length > 0);

	const cardRows = directCards.map((card) => {
		const status = getCardStatusForDirection(card, settings.direction);
		const dot = el("span", { className: "status-dot", dataset: { status } });
		const textCol = el(
			"div",
			{ className: "row-text-col" },
			el("div", { className: "row-title", text: card.term }),
			el("div", { className: "row-sub", text: card.def }),
		);
		if (card.note) textCol.append(el("div", { className: "row-note", text: card.note }));

		const leftWrap = el("div", { className: "card-row-main" }, dot, textCol);
		if (card.imgWebp) {
			leftWrap.append(el("img", { className: "thumb", src: card.imgWebp, alt: "Kartenbild" }));
		}

		const starBtn = el(
			"button",
			{
				type: "button",
				className: `row-action-btn star-action ${card.star ? "on" : ""}`,
				title: "Markieren",
				ariaLabel: "Karte markieren",
			},
			icon(card.star ? "starFill" : "star"),
		);
		starBtn.addEventListener("click", () => {
			void (async () => {
				await saveCard({ ...card, star: !card.star });
				await deps.onDataMutated();
				await renderProjectOverview(folder.id);
			})();
		});

		const editBtn = el(
			"button",
			{
				type: "button",
				className: "row-action-btn",
				title: "Bearbeiten",
				ariaLabel: "Karte bearbeiten",
			},
			icon("pencil"),
		);
		editBtn.addEventListener("click", () => openCardDialog(card));

		const moveBtn = el(
			"button",
			{
				type: "button",
				className: "row-action-btn",
				title: "Verschieben",
				ariaLabel: "Karte verschieben",
			},
			icon("folder"),
		);
		moveBtn.addEventListener("click", () => {
			void openMoveDialog(card);
		});

		const delBtn = el(
			"button",
			{
				type: "button",
				className: "row-action-btn danger-action",
				title: "Löschen",
				ariaLabel: "Karte löschen",
			},
			icon("trash"),
		);
		delBtn.addEventListener("click", () => {
			if (!confirm("Karte wirklich löschen?")) return;
			void (async () => {
				await softDeleteCard(card.id);
				await deps.onDataMutated();
				await renderProjectOverview(folder.id);
			})();
		});

		const actions = el("div", { className: "row-actions" }, starBtn, editBtn, moveBtn, delBtn);

		return el("div", { className: "list-row card-row" }, leftWrap, actions);
	});

	mustGetEl<HTMLElement>("project-card-list").replaceChildren(...cardRows);
}

export function getActiveProjectFolderId(): string | null {
	return activeFolderId;
}

export function initProjectOverview(nextDeps: ProjectOverviewDeps): void {
	deps = nextDeps;

	mustGetEl<HTMLButtonElement>("project-back-btn").addEventListener("click", () => {
		void (async () => {
			if (!activeFolderId) {
				await deps.onBackToMainMenu();
				return;
			}
			const current = await getFolder(activeFolderId);
			if (current?.parentId) await deps.onOpenFolder(current.parentId);
			else await deps.onBackToMainMenu();
		})();
	});

	mustGetEl<HTMLButtonElement>("project-rename-btn").addEventListener("click", () => {
		if (activeFolder) deps.onOpenRenameFolderDialog(activeFolder);
	});

	mustGetEl<HTMLButtonElement>("project-archive-btn").addEventListener("click", () => {
		if (!activeFolder || activeFolder.parentId !== null) return;
		const currentFolder = activeFolder;
		void (async () => {
			await saveFolder(
				currentFolder.archived
					? { ...currentFolder, archived: undefined }
					: { ...currentFolder, archived: true },
			);
			await deps.onDataMutated();
			await renderProjectOverview(currentFolder.id);
		})();
	});

	mustGetEl<HTMLButtonElement>("project-add-card-btn").addEventListener("click", () => {
		openCardDialog(null);
	});

	mustGetEl<HTMLButtonElement>("start-exam-btn").addEventListener("click", () => {
		if (activeFolderId) void deps.onStartExam(activeFolderId);
	});

	mustGetEl<HTMLButtonElement>("add-subfolder-btn").addEventListener("click", () => {
		if (activeFolderId) deps.onOpenSubfolderDialog(activeFolderId);
	});

	mustGetEl<HTMLButtonElement>("open-io-btn").addEventListener("click", () => {
		mustGetEl<HTMLTextAreaElement>("io-text-area").value = "";
		mustGetEl<HTMLElement>("io-status-msg").classList.add("hidden");
		mustGetEl<HTMLDialogElement>("io-dialog").showModal();
	});

	bindDirectionToggleButtons("project-direction-toggle", (dir) => {
		void deps.onUpdateSettings({ ...deps.getSettings(), direction: dir });
	});

	const termInput = mustGetEl<HTMLTextAreaElement>("card-term-input");
	const defInput = mustGetEl<HTMLTextAreaElement>("card-def-input");
	termInput.addEventListener("input", () => {
		updateTranslationSuggestion(termInput.value);
		void checkDuplicates();
	});
	defInput.addEventListener("input", () => {
		void checkDuplicates();
	});

	mustGetEl<HTMLButtonElement>("apply-translation-btn").addEventListener("click", () => {
		if (!suggestedTranslation) return;
		defInput.value = suggestedTranslation;
		hideTranslationPopover();
		void checkDuplicates();
	});

	mustGetEl<HTMLInputElement>("card-img-input").addEventListener("change", (event) => {
		const file = (event.target as HTMLInputElement).files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			const img = new Image();
			img.onload = () => {
				const maxSide = 500;
				const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
				const width = Math.round(img.width * scale);
				const height = Math.round(img.height * scale);
				const canvas = document.createElement("canvas");
				canvas.width = width;
				canvas.height = height;
				const ctx = canvas.getContext("2d");
				if (!ctx) return;
				ctx.fillStyle = "#ffffff";
				ctx.fillRect(0, 0, width, height);
				ctx.drawImage(img, 0, 0, width, height);
				const webp = canvas.toDataURL("image/webp", 0.75);
				pendingImgWebp = webp.startsWith("data:image/webp")
					? webp
					: canvas.toDataURL("image/jpeg", 0.75);
				updateImagePreview();
			};
			img.src = String(reader.result);
		};
		reader.readAsDataURL(file);
	});

	mustGetEl<HTMLButtonElement>("card-img-remove-btn").addEventListener("click", () => {
		pendingImgWebp = undefined;
		mustGetEl<HTMLInputElement>("card-img-input").value = "";
		updateImagePreview();
	});

	mustGetEl<HTMLFormElement>("card-form").addEventListener("submit", (event) => {
		event.preventDefault();
		void persistCardFromDialog(false);
	});

	mustGetEl<HTMLButtonElement>("card-done-btn").addEventListener("click", () => {
		void persistCardFromDialog(true);
	});

	mustGetEl<HTMLButtonElement>("card-cancel-btn").addEventListener("click", () => {
		editingCard = null;
		hideTranslationPopover();
		mustGetEl<HTMLDialogElement>("card-dialog").close();
	});

	mustGetEl<HTMLFormElement>("move-form").addEventListener("submit", (event) => {
		event.preventDefault();
		const targetId = mustGetEl<HTMLSelectElement>("move-target-select").value;
		if (!movingCard || !targetId || !activeFolderId) return;
		const cardToMove = movingCard;
		const returnFolderId = activeFolderId;
		void (async () => {
			await saveCard({ ...cardToMove, folderId: targetId });
			movingCard = null;
			mustGetEl<HTMLDialogElement>("move-dialog").close();
			await deps.onDataMutated();
			await renderProjectOverview(returnFolderId);
		})();
	});
	mustGetEl<HTMLButtonElement>("move-cancel-btn").addEventListener("click", () => {
		movingCard = null;
		mustGetEl<HTMLDialogElement>("move-dialog").close();
	});

	mustGetEl<HTMLButtonElement>("io-import-btn").addEventListener("click", () => {
		if (!activeFolderId) return;
		const folderId = activeFolderId;
		const lines = mustGetEl<HTMLTextAreaElement>("io-text-area").value.split(/\r?\n/);
		void (async () => {
			const existingCards = await getAllCards(false);
			const seen = new Set(
				existingCards.map((card) => `${normalizeAnswer(card.term)}||${normalizeAnswer(card.def)}`),
			);
			let added = 0;
			let skipped = 0;
			for (const line of lines) {
				if (!line.trim()) continue;
				const sep = ["\t", ";", " | ", " = "].find((token) => line.includes(token));
				if (!sep) continue;
				const parts = line.split(sep).map((part) => part.trim());
				const [term, def, note] = parts;
				if (!term || !def) continue;
				const dedupeKey = `${normalizeAnswer(term)}||${normalizeAnswer(def)}`;
				if (seen.has(dedupeKey)) {
					skipped++;
					continue;
				}
				seen.add(dedupeKey);
				await saveCard({
					id: createId("card"),
					folderId,
					term,
					def,
					...(note ? { note } : {}),
					status: "offen",
					statusRev: "offen",
					updatedAt: Date.now(),
					isDeleted: false,
				});
				added++;
			}
			mustGetEl<HTMLTextAreaElement>("io-text-area").value = "";
			const msg = mustGetEl<HTMLElement>("io-status-msg");
			msg.textContent = `${added} Karten importiert${skipped ? `, ${skipped} übersprungen` : ""}.`;
			msg.classList.remove("hidden");
			await deps.onDataMutated();
			await renderProjectOverview(folderId);
		})();
	});

	mustGetEl<HTMLButtonElement>("io-export-btn").addEventListener("click", () => {
		if (!activeFolderId) return;
		const folderId = activeFolderId;
		void (async () => {
			const [folders, cards] = await Promise.all([getAllFolders(false), getAllCards(false)]);
			const branch = collectBranchCards(folderId, folders, cards);
			const clean = (val: string) => val.replace(/[;\t\r\n]+/g, ",");
			mustGetEl<HTMLTextAreaElement>("io-text-area").value = branch
				.map(
					(card) =>
						`${clean(card.term)};${clean(card.def)}${card.note ? `;${clean(card.note)}` : ""}`,
				)
				.join("\n");
		})();
	});

	mustGetEl<HTMLButtonElement>("io-copy-btn").addEventListener("click", () => {
		const text = mustGetEl<HTMLTextAreaElement>("io-text-area").value;
		void navigator.clipboard.writeText(text);
		const msg = mustGetEl<HTMLElement>("io-status-msg");
		msg.textContent = "Text kopiert.";
		msg.classList.remove("hidden");
	});
}
