import "./styles.css";
import { getAllFolders, getLocalSettings, importBackupJson, saveLocalSettings } from "./core/db.ts";
import {
	checkSyncNeeded,
	getCurrentUser,
	initAuthListener,
	performManualSync,
	signInWithGoogle,
	signOutUser,
} from "./core/sync.ts";
import type { ExamSource, LocalSettings, MainTab, ViewName } from "./core/types.ts";
import { initExam, renderExamSetup, rerenderActiveExamSetup } from "./exam/exam.ts";
import {
	initMainMenu,
	openFolderDialog,
	refreshAuthStatusInSettings,
	renderMainMenu,
	setMainMenuTab,
	setSyncButtonState,
} from "./main-menu/main-menu.ts";
import {
	getActiveProjectFolderId,
	initProjectOverview,
	renderProjectOverview,
} from "./project-overview/project-overview.ts";
import { mustGetEl } from "./ui.ts";

let currentView: ViewName = "main-menu";
let settings: LocalSettings = {
	langFront: "de-DE",
	langBack: "en-GB",
	theme: "auto",
	direction: "fwd",
	shuffle: false,
};

function applyTheme(theme: LocalSettings["theme"]): void {
	document.documentElement.setAttribute("data-theme", theme);
}

function showView(viewName: ViewName): void {
	currentView = viewName;
	mustGetEl<HTMLElement>("view-main-menu").classList.toggle("hidden", viewName !== "main-menu");
	mustGetEl<HTMLElement>("view-project-overview").classList.toggle(
		"hidden",
		viewName !== "project-overview",
	);
	mustGetEl<HTMLElement>("view-exam").classList.toggle("hidden", viewName !== "exam");
}

async function refreshSyncIndicator(): Promise<void> {
	const needed = await checkSyncNeeded();
	setSyncButtonState(needed ? "dirty" : "synced");
}

async function openMainMenu(tab?: MainTab): Promise<void> {
	if (tab) setMainMenuTab(tab);
	showView("main-menu");
	await renderMainMenu();
}

async function openProjectOverview(folderId: string): Promise<void> {
	showView("project-overview");
	await renderProjectOverview(folderId);
}

async function openExam(source: ExamSource): Promise<void> {
	showView("exam");
	await renderExamSetup(source);
}

async function updateSettings(next: LocalSettings): Promise<void> {
	settings = next;
	await saveLocalSettings(next);
	applyTheme(next.theme);
	if (currentView === "main-menu") await renderMainMenu();
	else if (currentView === "project-overview") {
		const activeId = getActiveProjectFolderId();
		if (activeId) await renderProjectOverview(activeId);
	} else if (currentView === "exam") {
		await rerenderActiveExamSetup();
	}
}

async function runManualSync(): Promise<void> {
	setSyncButtonState("syncing");
	const ok = await performManualSync();
	if (!ok) {
		await refreshSyncIndicator();
		return;
	}
	setSyncButtonState("success");
	await renderMainMenu();
}

async function seedLocalDevState(): Promise<void> {
	if (!import.meta.env.DEV || import.meta.env.MODE !== "development") return;
	if ((await getAllFolders(false)).length > 0) return;
	const response = await fetch("/local-dev-state.json", { cache: "no-store" });
	if (!response.ok) return;
	await importBackupJson(await response.text());
}

async function boot(): Promise<void> {
	await seedLocalDevState();
	settings = await getLocalSettings();
	applyTheme(settings.theme);

	initMainMenu(
		{
			getSettings: () => settings,
			onUpdateSettings: updateSettings,
			onOpenFolder: openProjectOverview,
			onStartBoxExam: (box, rootFolderId, folderIds) =>
				openExam({ kind: "box", box, rootFolderId, folderIds }),
			onDataMutated: refreshSyncIndicator,
			onManualSync: runManualSync,
			onSignIn: async () => {
				await signInWithGoogle();
				refreshAuthStatusInSettings();
				await refreshSyncIndicator();
			},
			onSignOut: async () => {
				await signOutUser();
				refreshAuthStatusInSettings();
				await refreshSyncIndicator();
			},
			getUserLabel: () => {
				const user = getCurrentUser();
				return user ? (user.email ?? user.displayName ?? user.uid) : null;
			},
		},
		async () => {
			const activeId = getActiveProjectFolderId();
			if (currentView === "project-overview" && activeId) await renderProjectOverview(activeId);
			else await renderMainMenu();
		},
	);

	initProjectOverview({
		getSettings: () => settings,
		onBackToMainMenu: () => openMainMenu(),
		onOpenFolder: openProjectOverview,
		onOpenSubfolderDialog: (parentId) => openFolderDialog(parentId),
		onOpenRenameFolderDialog: (folder) => openFolderDialog(folder.parentId, folder),
		onStartExam: (folderId) => openExam({ kind: "folder", folderId }),
		onDataMutated: refreshSyncIndicator,
	});

	initExam({
		getSettings: () => settings,
		onUpdateSettings: updateSettings,
		onExitToFolder: openProjectOverview,
		onExitToBoxes: () => openMainMenu("boxes"),
		onDataMutated: refreshSyncIndicator,
	});

	initAuthListener(() => {
		refreshAuthStatusInSettings();
		void refreshSyncIndicator();
	});

	await openMainMenu();
	await refreshSyncIndicator();
}

void boot();
