export type CardStatus = "offen" | "richtig" | "mittel" | "falsch";

export type CardBox = 1 | 2 | 3 | 4;

export type StudyDirection = "fwd" | "rev" | "cloze";

export type ThemeMode = "auto" | "light" | "dark";

export type ViewName = "main-menu" | "project-overview" | "exam";

export type MainTab = "folders" | "boxes";

export type ExamSource =
	| { kind: "folder"; folderId: string }
	| { kind: "box"; box: CardBox; rootFolderId: string; folderIds: string[] };

export type SyncButtonState = "synced" | "dirty" | "syncing" | "success";

export interface Card {
	id: string;
	folderId: string;
	term: string;
	def: string;
	note?: string;
	imgWebp?: string;
	status: CardStatus;
	statusRev: CardStatus;
	statusCloze?: CardStatus;
	box?: CardBox;
	boxRev?: CardBox;
	boxCloze?: CardBox;
	clozeBlanks?: number[];
	clozeDistractors?: string[];
	star?: boolean;
	lenient?: string[];
	lenientRev?: string[];
	updatedAt: number;
	isDeleted: boolean;
}

export interface Folder {
	id: string;
	name: string;
	parentId: string | null;
	color?: string;
	archived?: boolean;
	updatedAt: number;
	isDeleted: boolean;
}

export interface SyncMeta {
	lastUpdatedAt: number;
}

export interface ConflictLog {
	id: string;
	entityType: "card" | "folder";
	entityId: string;
	overwrittenData: Card | Folder;
	occurredAt: number;
}

export interface DirtyEntry {
	key: string;
	entityType: "card" | "folder";
	entityId: string;
}

export interface LocalSettings {
	langFront: string;
	langBack: string;
	theme: ThemeMode;
	direction: StudyDirection;
	shuffle: boolean;
}
