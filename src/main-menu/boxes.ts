import { hasClozeConfig } from "../core/cloze.ts";
import { collectBranchFolderIds } from "../core/db.ts";
import type { Card, CardBox, Folder, StudyDirection } from "../core/types.ts";
import { el, getCardBoxForDirection, icon, mustGetEl } from "../ui.ts";

let selectedBox: CardBox = 1;
let selectedRootFolderId: string | null = null;
const selectedSubfolderIds = new Set<string>();
const expandedFolderIds = new Set<string>();
let requestRender: () => Promise<void> = async () => {};

function buildChildrenMap(folders: Folder[]): Map<string | null, Folder[]> {
	const map = new Map<string | null, Folder[]>();
	for (const folder of folders) {
		const list = map.get(folder.parentId) ?? [];
		list.push(folder);
		map.set(folder.parentId, list);
	}
	return map;
}

function renderSubtreeNode(
	folder: Folder,
	depth: number,
	childrenMap: Map<string | null, Folder[]>,
	folders: Folder[],
	activeCards: Card[],
	direction: StudyDirection,
	rows: HTMLElement[],
): void {
	const children = childrenMap.get(folder.id) ?? [];
	const hasChildren = children.length > 0;
	const isExpanded = expandedFolderIds.has(folder.id);
	const branchIds = collectBranchFolderIds(folder.id, folders);
	let selectedCount = 0;
	for (const id of branchIds) {
		if (selectedSubfolderIds.has(id)) selectedCount++;
	}
	const checkState =
		selectedCount === 0
			? "unchecked"
			: selectedCount === branchIds.size
				? "checked"
				: "indeterminate";
	const checkText = checkState === "checked" ? "✓" : checkState === "indeterminate" ? "–" : "";
	const branchBoxCount = activeCards.filter(
		(card) =>
			branchIds.has(card.folderId) && getCardBoxForDirection(card, direction) === selectedBox,
	).length;

	let leadEl: HTMLElement;
	if (hasChildren) {
		const expandBtn = el(
			"button",
			{
				type: "button",
				className: "tree-expand-btn",
				ariaLabel: "Unterordner ein- oder ausklappen",
			},
			icon("chevron"),
		);
		expandBtn.setAttribute("aria-expanded", String(isExpanded));
		expandBtn.addEventListener("click", () => {
			if (expandedFolderIds.has(folder.id)) expandedFolderIds.delete(folder.id);
			else expandedFolderIds.add(folder.id);
			void requestRender();
		});
		leadEl = expandBtn;
	} else {
		leadEl = el("span", { className: "tree-expand-spacer" });
		leadEl.setAttribute("aria-hidden", "true");
	}

	const selectBtn = el(
		"button",
		{ type: "button", className: "tree-select-btn" },
		el("span", { className: "tree-check", text: checkText, dataset: { state: checkState } }),
		el("span", { className: "tree-label", text: folder.name }),
		el("span", { className: "count-badge", text: String(branchBoxCount) }),
	);
	selectBtn.addEventListener("click", () => {
		if (checkState === "checked") {
			for (const id of branchIds) selectedSubfolderIds.delete(id);
		} else {
			for (const id of branchIds) selectedSubfolderIds.add(id);
		}
		void requestRender();
	});

	const row = el("div", { className: "list-row tree-row" }, leadEl, selectBtn);
	row.style.setProperty("--depth", String(depth));
	rows.push(row);

	if (hasChildren && isExpanded) {
		for (const child of children) {
			renderSubtreeNode(child, depth + 1, childrenMap, folders, activeCards, direction, rows);
		}
	}
}

export function renderBoxesOverview(
	folders: Folder[],
	cards: Card[],
	direction: StudyDirection,
): void {
	const rootFolders = folders.filter((folder) => folder.parentId === null && !folder.archived);
	if (selectedRootFolderId && !rootFolders.some((folder) => folder.id === selectedRootFolderId)) {
		selectedRootFolderId = null;
		selectedSubfolderIds.clear();
		expandedFolderIds.clear();
	}

	const rootBranches = new Map<string, Set<string>>();
	const activeFolderIds = new Set<string>();
	for (const root of rootFolders) {
		const branchIds = collectBranchFolderIds(root.id, folders);
		rootBranches.set(root.id, branchIds);
		for (const id of branchIds) activeFolderIds.add(id);
	}

	const selectedBranchIds = selectedRootFolderId
		? (rootBranches.get(selectedRootFolderId) ?? new Set<string>([selectedRootFolderId]))
		: new Set<string>();
	for (const id of [...selectedSubfolderIds]) {
		if (!selectedBranchIds.has(id)) selectedSubfolderIds.delete(id);
	}
	for (const id of [...expandedFolderIds]) {
		if (!selectedBranchIds.has(id)) expandedFolderIds.delete(id);
	}

	const activeCards = cards.filter(
		(card) => activeFolderIds.has(card.folderId) && (direction !== "cloze" || hasClozeConfig(card)),
	);
	const boxCounts: Record<CardBox, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
	for (const card of activeCards) {
		boxCounts[getCardBoxForDirection(card, direction)]++;
	}

	const levelGrid = mustGetEl<HTMLElement>("boxes-level-grid");
	for (const btn of levelGrid.querySelectorAll<HTMLButtonElement>(".box-card[data-box]")) {
		const box = Number(btn.dataset.box) as CardBox;
		btn.classList.toggle("active", box === selectedBox);
		const badge = btn.querySelector<HTMLElement>("[data-box-count]");
		if (badge) badge.textContent = String(boxCounts[box]);
	}

	const rows = rootFolders.map((folder) => {
		const branchIds = rootBranches.get(folder.id) ?? new Set<string>([folder.id]);
		const branchBoxCount = activeCards.filter(
			(card) =>
				branchIds.has(card.folderId) && getCardBoxForDirection(card, direction) === selectedBox,
		).length;
		const checkSpan = el("span", { className: "filter-check", text: "✓" });
		checkSpan.setAttribute("aria-hidden", "true");
		const optionBtn = el(
			"button",
			{
				type: "button",
				className: folder.id === selectedRootFolderId ? "filter-option active" : "filter-option",
			},
			el("span", { text: folder.name }),
			el(
				"span",
				{ className: "filter-meta" },
				el("span", { className: "count-badge", text: String(branchBoxCount) }),
				checkSpan,
			),
		);
		optionBtn.addEventListener("click", () => {
			if (folder.id !== selectedRootFolderId) {
				selectedRootFolderId = folder.id;
				selectedSubfolderIds.clear();
				for (const id of branchIds) selectedSubfolderIds.add(id);
				expandedFolderIds.clear();
				expandedFolderIds.add(folder.id);
			}
			void requestRender();
		});
		return optionBtn;
	});

	mustGetEl<HTMLElement>("boxes-empty-text").classList.toggle("hidden", rootFolders.length > 0);
	mustGetEl<HTMLElement>("boxes-folder-list").replaceChildren(...rows);

	const selectedFolder = rootFolders.find((folder) => folder.id === selectedRootFolderId);
	const subfolderSection = mustGetEl<HTMLElement>("boxes-subfolder-section");
	const subfolderTree = mustGetEl<HTMLElement>("boxes-subfolder-tree");
	const showSubfolders = Boolean(selectedFolder && selectedBranchIds.size > 1);
	subfolderSection.classList.toggle("hidden", !showSubfolders);
	if (showSubfolders && selectedFolder) {
		const treeRows: HTMLElement[] = [];
		const childrenMap = buildChildrenMap(folders);
		renderSubtreeNode(selectedFolder, 0, childrenMap, folders, activeCards, direction, treeRows);
		subfolderTree.replaceChildren(...treeRows);
	} else {
		subfolderTree.replaceChildren();
	}

	const summaryEl = mustGetEl<HTMLElement>("boxes-selection-summary");
	const startBtn = mustGetEl<HTMLButtonElement>("boxes-start-exam-btn");

	if (rootFolders.length === 0) {
		summaryEl.textContent = "";
		startBtn.disabled = true;
	} else if (!selectedFolder) {
		summaryEl.textContent = "Wähle einen Hauptordner aus.";
		startBtn.disabled = true;
	} else {
		const matchingCount = activeCards.filter(
			(card) =>
				selectedSubfolderIds.has(card.folderId) &&
				getCardBoxForDirection(card, direction) === selectedBox,
		).length;
		summaryEl.textContent = `Fach ${selectedBox}: ${matchingCount} Karten in ${selectedFolder.name} ausgewählt.`;
		startBtn.disabled = matchingCount === 0 || selectedSubfolderIds.size === 0;
	}
}

export function initBoxesOverview(
	onStartBoxExam: (box: CardBox, rootFolderId: string, folderIds: string[]) => Promise<void>,
	onReRender: () => Promise<void>,
): void {
	requestRender = onReRender;

	const levelGrid = mustGetEl<HTMLElement>("boxes-level-grid");
	for (const btn of levelGrid.querySelectorAll<HTMLButtonElement>(".box-card[data-box]")) {
		btn.addEventListener("click", () => {
			selectedBox = Number(btn.dataset.box) as CardBox;
			void requestRender();
		});
	}

	mustGetEl<HTMLButtonElement>("boxes-start-exam-btn").addEventListener("click", () => {
		if (!selectedRootFolderId || selectedSubfolderIds.size === 0) return;
		void onStartBoxExam(selectedBox, selectedRootFolderId, [...selectedSubfolderIds]);
	});
}
