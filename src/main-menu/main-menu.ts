import { getApiKey, normalizeAnswer, setApiKey } from "../core/ai.ts";
import {
	collectBranchFolderIds,
	createId,
	exportBackupJson,
	getAllCards,
	getAllFolders,
	getConflictLogs,
	importBackupJson,
	restoreFromConflictLog,
	saveFolder,
	saveLocalSettings,
	softDeleteFolderTree,
} from "../core/db.ts";
import type {
	Card,
	CardBox,
	Folder,
	LocalSettings,
	MainTab,
	SyncButtonState,
	ThemeMode,
} from "../core/types.ts";
import {
	LANGS,
	bindDirectionToggleButtons,
	el,
	icon,
	mustGetEl,
	syncDirectionToggleButtons,
} from "../ui.ts";
import { initBoxesOverview, renderBoxesOverview } from "./boxes.ts";

interface MainMenuDeps {
	getSettings: () => LocalSettings;
	onUpdateSettings: (next: LocalSettings) => Promise<void>;
	onOpenFolder: (folderId: string) => Promise<void>;
	onStartBoxExam: (box: CardBox, rootFolderId: string, folderIds: string[]) => Promise<void>;
	onDataMutated: () => Promise<void>;
	onManualSync: () => Promise<void>;
	onSignIn: () => Promise<void>;
	onSignOut: () => Promise<void>;
	getUserLabel: () => string | null;
}

let deps: MainMenuDeps;
let activeTab: MainTab = "folders";
let folderDialogParentId: string | null = null;
let editingFolder: Folder | null = null;
let syncResetTimer: number | null = null;

function buildFolderPath(folder: Folder, folderMap: Map<string, Folder>): string {
	const parts: string[] = [folder.name];
	let current: Folder | undefined = folder;
	let guard = 0;
	while (current?.parentId && guard++ < 20) {
		current = folderMap.get(current.parentId);
		if (!current) break;
		parts.unshift(current.name);
	}
	return parts.join(" › ");
}

function collectBranchCounts(
	rootId: string,
	folders: Folder[],
	cards: Card[],
): { subfolderCount: number; cardCount: number } {
	const childIds = collectBranchFolderIds(rootId, folders);
	const cardCount = cards.filter((card) => childIds.has(card.folderId)).length;
	return { subfolderCount: childIds.size - 1, cardCount };
}

function renderSearchResults(folders: Folder[], cards: Card[]): void {
	const searchInput = mustGetEl<HTMLInputElement>("main-search-input");
	const resultsBox = mustGetEl<HTMLElement>("main-search-results");
	const folderList = mustGetEl<HTMLElement>("main-folder-list");

	const query = normalizeAnswer(searchInput.value);
	if (!query) {
		resultsBox.classList.add("hidden");
		folderList.classList.remove("hidden");
		resultsBox.replaceChildren();
		return;
	}

	const folderMap = new Map(folders.map((folder) => [folder.id, folder]));
	const hits = cards.filter((card) =>
		[card.term, card.def, card.note ?? ""].some((text) => normalizeAnswer(text).includes(query)),
	);

	const rows: HTMLElement[] = [];
	for (const card of hits.slice(0, 50)) {
		const folder = folderMap.get(card.folderId);
		const openBtn = el(
			"button",
			{ type: "button", className: "row-open-btn" },
			el(
				"div",
				{ className: "row-text-col" },
				el("div", { className: "row-title", text: card.term }),
				el("div", { className: "row-sub", text: card.def }),
				el("div", {
					className: "row-note",
					text: folder ? buildFolderPath(folder, folderMap) : "",
				}),
			),
			el("span", { className: "row-chevron" }, icon("chevron")),
		);
		openBtn.addEventListener("click", () => {
			if (folder) void deps.onOpenFolder(folder.id);
		});
		rows.push(el("div", { className: "list-row" }, openBtn));
	}

	resultsBox.replaceChildren(
		el("p", { className: "section-heading", text: `${hits.length} Treffer` }),
		el("div", { className: "inset-group" }, ...rows),
	);
	resultsBox.classList.remove("hidden");
	folderList.classList.add("hidden");
}

function renderRootFolderRow(folder: Folder, folders: Folder[], cards: Card[]): HTMLElement {
	const counts = collectBranchCounts(folder.id, folders, cards);
	const subParts = [`${counts.cardCount} Karten`];
	if (counts.subfolderCount > 0) subParts.push(`${counts.subfolderCount} Unterordner`);

	const openBtn = el(
		"button",
		{ type: "button", className: "row-open-btn" },
		el("div", { className: "badge-letter", text: folder.name.charAt(0).toUpperCase() }),
		el(
			"div",
			{ className: "row-text-col" },
			el("div", { className: "row-title", text: folder.name }),
			el("div", { className: "row-sub", text: subParts.join(" · ") }),
		),
		el("span", { className: "row-chevron" }, icon("chevron")),
	);
	openBtn.addEventListener("click", () => {
		void deps.onOpenFolder(folder.id);
	});

	const deleteBtn = el(
		"button",
		{
			type: "button",
			className: "row-action-btn danger-action",
			title: "Hauptordner löschen",
			ariaLabel: `Hauptordner ${folder.name} löschen`,
		},
		icon("trash"),
	);
	deleteBtn.addEventListener("click", () => {
		if (!confirm(`Hauptordner "${folder.name}" wirklich löschen? (inkl. Unterordner und Karten)`)) {
			return;
		}
		void (async () => {
			await softDeleteFolderTree(folder.id);
			await deps.onDataMutated();
			await renderMainMenu();
		})();
	});

	return el(
		"div",
		{ className: "list-row" },
		openBtn,
		el("div", { className: "row-actions" }, deleteBtn),
	);
}

export function setMainMenuTab(tab: MainTab): void {
	activeTab = tab;
	const toggle = mustGetEl<HTMLElement>("main-tab-toggle");
	for (const btn of toggle.querySelectorAll<HTMLButtonElement>(".seg-btn[data-tab]")) {
		btn.classList.toggle("active", btn.dataset.tab === tab);
	}
	mustGetEl<HTMLElement>("main-folders-panel").classList.toggle("hidden", tab !== "folders");
	mustGetEl<HTMLElement>("main-boxes-panel").classList.toggle("hidden", tab !== "boxes");
}

export async function renderMainMenu(): Promise<void> {
	const [folders, cards] = await Promise.all([getAllFolders(false), getAllCards(false)]);
	const settings = deps.getSettings();
	setMainMenuTab(activeTab);
	syncDirectionToggleButtons("main-direction-toggle", settings.direction);

	const rootFolders = folders.filter((folder) => folder.parentId === null);
	const activeFolders = rootFolders.filter((folder) => !folder.archived);
	const archivedFolders = rootFolders.filter((folder) => Boolean(folder.archived));

	mustGetEl<HTMLElement>("main-empty-banner").classList.toggle("hidden", rootFolders.length > 0);
	mustGetEl<HTMLElement>("main-search-wrap").classList.toggle("hidden", cards.length === 0);

	mustGetEl<HTMLElement>("main-folder-list").replaceChildren(
		...activeFolders.map((folder) => renderRootFolderRow(folder, folders, cards)),
	);
	mustGetEl<HTMLElement>("main-archive-list").replaceChildren(
		...archivedFolders.map((folder) => renderRootFolderRow(folder, folders, cards)),
	);
	mustGetEl<HTMLElement>("main-archive-count").textContent = String(archivedFolders.length);
	mustGetEl<HTMLElement>("main-archive-section").classList.toggle(
		"hidden",
		archivedFolders.length === 0,
	);

	renderSearchResults(folders, cards);
	renderBoxesOverview(folders, cards, settings.direction);
}

export function setSyncButtonState(state: SyncButtonState): void {
	if (syncResetTimer !== null) {
		clearTimeout(syncResetTimer);
		syncResetTimer = null;
	}
	const button = mustGetEl<HTMLButtonElement>("sync-btn");
	button.dataset.state = state;
	if (state === "synced") {
		button.textContent = "Synchronisiert";
		button.disabled = true;
	} else if (state === "dirty") {
		button.textContent = "Sync nötig";
		button.disabled = false;
	} else if (state === "syncing") {
		button.textContent = "Synchronisiert …";
		button.disabled = true;
	} else {
		button.textContent = "Gespeichert ✓";
		button.disabled = true;
		syncResetTimer = setTimeout(() => {
			setSyncButtonState("synced");
		}, 1500) as unknown as number;
	}
}

export function openFolderDialog(
	parentId: string | null,
	folderToEdit: Folder | null = null,
): void {
	folderDialogParentId = folderToEdit ? folderToEdit.parentId : parentId;
	editingFolder = folderToEdit;
	const dialog = mustGetEl<HTMLDialogElement>("folder-dialog");
	const title = mustGetEl<HTMLElement>("folder-dialog-title");
	const saveBtn = mustGetEl<HTMLButtonElement>("folder-save-btn");
	const input = mustGetEl<HTMLInputElement>("folder-name-input");
	title.textContent = folderToEdit
		? "Ordner umbenennen"
		: parentId
			? "Neuen Unterordner anlegen"
			: "Neuen Hauptordner anlegen";
	saveBtn.textContent = folderToEdit ? "Speichern" : "Erstellen";
	input.value = folderToEdit ? folderToEdit.name : "";
	dialog.showModal();
	input.focus();
	if (folderToEdit) input.select();
}

async function openBackupDialog(): Promise<void> {
	const dialog = mustGetEl<HTMLDialogElement>("backup-dialog");
	const exportArea = mustGetEl<HTMLTextAreaElement>("backup-export-text");
	const importArea = mustGetEl<HTMLTextAreaElement>("backup-import-text");
	const statusMsg = mustGetEl<HTMLElement>("backup-status-msg");
	exportArea.value = await exportBackupJson();
	importArea.value = "";
	statusMsg.classList.add("hidden");
	dialog.showModal();
}

function populateLangSelect(selectId: string, selected: string): void {
	const select = mustGetEl<HTMLSelectElement>(selectId);
	const options = LANGS.map(([code, label]) => el("option", { value: code, text: label }));
	select.replaceChildren(...options);
	select.value = selected;
}

async function renderConflictLogList(): Promise<void> {
	const container = mustGetEl<HTMLElement>("conflict-log-list");
	const logs = await getConflictLogs();
	if (logs.length === 0) {
		container.replaceChildren(
			el("p", { className: "muted-text conflict-empty", text: "Keine Konflikte gespeichert." }),
		);
		return;
	}
	const items = logs.map((entry) => {
		const summaryText =
			entry.entityType === "folder"
				? `Ordner: ${(entry.overwrittenData as Folder).name}`
				: `Karte: ${(entry.overwrittenData as Card).term} – ${(entry.overwrittenData as Card).def}`;
		const timeText = new Date(entry.occurredAt).toLocaleString("de-DE");
		const restoreBtn = el("button", {
			type: "button",
			className: "btn-tinted btn-compact",
			text: "Wiederherstellen",
		});
		restoreBtn.addEventListener("click", () => {
			void (async () => {
				await restoreFromConflictLog(entry.id);
				await deps.onDataMutated();
				await renderMainMenu();
				await renderConflictLogList();
			})();
		});
		return el(
			"div",
			{ className: "conflict-item" },
			el(
				"div",
				{},
				el("div", { className: "row-title", text: summaryText }),
				el("div", { className: "row-sub", text: timeText }),
			),
			restoreBtn,
		);
	});
	container.replaceChildren(...items);
}

export function refreshAuthStatusInSettings(): void {
	const statusEl = mustGetEl<HTMLElement>("settings-auth-status");
	const authBtn = mustGetEl<HTMLButtonElement>("settings-auth-btn");
	const userLabel = deps.getUserLabel();
	if (userLabel) {
		statusEl.textContent = userLabel;
		authBtn.textContent = "Abmelden";
	} else {
		statusEl.textContent = "Nicht angemeldet";
		authBtn.textContent = "Mit Google anmelden";
	}
}

async function openSettingsDialog(): Promise<void> {
	const settings = deps.getSettings();
	populateLangSelect("set-lang-front", settings.langFront);
	populateLangSelect("set-lang-back", settings.langBack);
	mustGetEl<HTMLSelectElement>("set-theme").value = settings.theme;
	mustGetEl<HTMLInputElement>("set-deepseek-api-key").value = getApiKey("DEEPSEEK_API_KEY");
	mustGetEl<HTMLInputElement>("set-deepseek-base-url").value = getApiKey(
		"DEEPSEEK_BASE_URL",
		"https://api.deepseek.com",
	);
	mustGetEl<HTMLInputElement>("set-deepseek-model").value = getApiKey("DEEPSEEK_MODEL");
	mustGetEl<HTMLInputElement>("set-jev-api-key").value = getApiKey("JEV_API_KEY");
	refreshAuthStatusInSettings();
	await renderConflictLogList();
	mustGetEl<HTMLDialogElement>("settings-dialog").showModal();
}

export function initMainMenu(nextDeps: MainMenuDeps, onFolderSaved: () => Promise<void>): void {
	deps = nextDeps;

	mustGetEl<HTMLButtonElement>("sync-btn").addEventListener("click", () => {
		void deps.onManualSync();
	});
	mustGetEl<HTMLButtonElement>("open-settings-btn").addEventListener("click", () => {
		void openSettingsDialog();
	});
	mustGetEl<HTMLButtonElement>("open-backup-btn").addEventListener("click", () => {
		void openBackupDialog();
	});
	mustGetEl<HTMLButtonElement>("new-root-folder-btn").addEventListener("click", () => {
		openFolderDialog(null);
	});

	for (const btn of mustGetEl<HTMLElement>("main-tab-toggle").querySelectorAll<HTMLButtonElement>(
		".seg-btn[data-tab]",
	)) {
		btn.addEventListener("click", () => {
			setMainMenuTab(btn.dataset.tab as MainTab);
			void renderMainMenu();
		});
	}

	initBoxesOverview(nextDeps.onStartBoxExam, renderMainMenu);

	bindDirectionToggleButtons("main-direction-toggle", (dir) => {
		void deps.onUpdateSettings({ ...deps.getSettings(), direction: dir });
	});

	mustGetEl<HTMLInputElement>("main-search-input").addEventListener("input", () => {
		void (async () => {
			const [folders, cards] = await Promise.all([getAllFolders(false), getAllCards(false)]);
			renderSearchResults(folders, cards);
		})();
	});

	mustGetEl<HTMLFormElement>("folder-form").addEventListener("submit", (event) => {
		event.preventDefault();
		const name = mustGetEl<HTMLInputElement>("folder-name-input").value.trim();
		if (!name) return;
		const folderBeingEdited = editingFolder;
		const parentId = folderDialogParentId;
		editingFolder = null;
		void (async () => {
			if (folderBeingEdited) {
				await saveFolder({ ...folderBeingEdited, name });
			} else {
				await saveFolder({
					id: createId("folder"),
					name,
					parentId,
					updatedAt: Date.now(),
					isDeleted: false,
				});
			}
			mustGetEl<HTMLDialogElement>("folder-dialog").close();
			await deps.onDataMutated();
			await onFolderSaved();
		})();
	});
	mustGetEl<HTMLButtonElement>("folder-cancel-btn").addEventListener("click", () => {
		editingFolder = null;
		mustGetEl<HTMLDialogElement>("folder-dialog").close();
	});

	mustGetEl<HTMLButtonElement>("backup-download-btn").addEventListener("click", () => {
		void (async () => {
			const json = await exportBackupJson();
			const blob = new Blob([json], { type: "application/json" });
			const anchor = document.createElement("a");
			anchor.href = URL.createObjectURL(blob);
			anchor.download = `kartei-backup-${new Date().toISOString().slice(0, 10)}.json`;
			document.body.append(anchor);
			anchor.click();
			anchor.remove();
			setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
		})();
	});

	mustGetEl<HTMLInputElement>("backup-file-input").addEventListener("change", (event) => {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		void (async () => {
			const text = await file.text();
			mustGetEl<HTMLTextAreaElement>("backup-import-text").value = text;
			input.value = "";
		})();
	});

	mustGetEl<HTMLButtonElement>("backup-copy-btn").addEventListener("click", () => {
		const text = mustGetEl<HTMLTextAreaElement>("backup-export-text").value;
		void navigator.clipboard.writeText(text);
		const statusMsg = mustGetEl<HTMLElement>("backup-status-msg");
		statusMsg.textContent = "Backup in die Zwischenablage kopiert.";
		statusMsg.classList.remove("hidden");
	});

	mustGetEl<HTMLButtonElement>("backup-restore-btn").addEventListener("click", () => {
		const raw = mustGetEl<HTMLTextAreaElement>("backup-import-text").value.trim();
		if (!raw) return;
		void (async () => {
			const count = await importBackupJson(raw);
			const statusMsg = mustGetEl<HTMLElement>("backup-status-msg");
			statusMsg.textContent = `${count.folders} Ordner und ${count.cards} Karten importiert (Sync bereit).`;
			statusMsg.classList.remove("hidden");
			mustGetEl<HTMLTextAreaElement>("backup-export-text").value = await exportBackupJson();
			await deps.onDataMutated();
			await renderMainMenu();
		})();
	});

	mustGetEl<HTMLButtonElement>("settings-auth-btn").addEventListener("click", () => {
		if (deps.getUserLabel()) void deps.onSignOut();
		else void deps.onSignIn();
	});

	mustGetEl<HTMLFormElement>("settings-form").addEventListener("submit", (event) => {
		event.preventDefault();
		const next: LocalSettings = {
			...deps.getSettings(),
			langFront: mustGetEl<HTMLSelectElement>("set-lang-front").value,
			langBack: mustGetEl<HTMLSelectElement>("set-lang-back").value,
			theme: mustGetEl<HTMLSelectElement>("set-theme").value as ThemeMode,
		};
		setApiKey("DEEPSEEK_API_KEY", mustGetEl<HTMLInputElement>("set-deepseek-api-key").value);
		setApiKey("DEEPSEEK_BASE_URL", mustGetEl<HTMLInputElement>("set-deepseek-base-url").value);
		setApiKey("DEEPSEEK_MODEL", mustGetEl<HTMLInputElement>("set-deepseek-model").value);
		setApiKey("JEV_API_KEY", mustGetEl<HTMLInputElement>("set-jev-api-key").value);
		void (async () => {
			await saveLocalSettings(next);
			await deps.onUpdateSettings(next);
			mustGetEl<HTMLDialogElement>("settings-dialog").close();
		})();
	});
	mustGetEl<HTMLButtonElement>("settings-cancel-btn").addEventListener("click", () => {
		mustGetEl<HTMLDialogElement>("settings-dialog").close();
	});
}
